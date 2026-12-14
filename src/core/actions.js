/**
 * actions.js — the four things a student can do to a vessel on the bench:
 * add a chemical, pour, turn the heat up or down, and stir.
 *
 * WHY THIS FILE EXISTS
 * UI.md section 1 defines a fixed contract: the UI is only allowed to dispatch
 * a handful of named actions with fixed argument lists. It is never allowed to
 * work out chemistry itself. This file is the other end of that contract — it
 * takes a dispatched action, updates the right container (container.js), and
 * asks the engine (engine.js) whether anything should now happen.
 *
 * Every action follows the same three moves:
 *   1. change the container  (container.js)
 *   2. ask the engine what happens now  (engine.js)
 *   3. apply whatever the engine found, and write a plain-English sentence
 *      describing what just happened (CLAUDE.md section 7: every action
 *      produces a notebook entry, automatically)
 *
 * NO DOM AND NO FILES. This folder is pure logic. Unknown combinations are
 * already tracked in memory by the engine; this file does not write anything
 * to disk itself, the same way engine.js and container.js do not.
 *
 * NAMES AND ARGUMENTS ARE FIXED BY UI.md SECTION 1. Do not rename these or
 * change their argument order — the UI calls them exactly like this:
 *
 *   addChemical(containerId, chemicalId, amountMl)
 *   pour(fromId, toId, amountMl)
 *   setHeat(containerId, level, how) // -1 (ice bath) to 3; how = what is under it
 *   stir(containerId)
 *
 * setPower(containerId, on) is the one addition to that list, for
 * electrolysis. See the comment above it for why an electric current could
 * not be squeezed into the existing conditions.
 *
 * Stage 2.3 adds the gas actions (owner approved 2026-12-14,
 * docs/STAGE_2_3_DESIGN.md):
 *
 *   fitStopper(containerId, on)        // close the mouth, or open it again
 *   fitDeliveryTube(fromId, toId)      // a stopper with a tube into another vessel
 *   passGas(containerId, seconds)      // the app's clock: let a portion of gas go
 *   setCollection(jarId, method)       // a gas jar over water, upwards or downwards
 *
 * Stage 2.4 adds the separations (owner approved 2026-12-14,
 * docs/STAGE_2_4_DESIGN.md). Each only moves what is already there:
 *
 *   filter(fromId, intoId, { through }) // through filter paper: filtrate below, residue on the paper
 *   boil(containerId, seconds)          // the app's clock: an open vessel at its boiling point
 *   fitCondenser(fromId, toId)          // what boils off is collected in the receiver
 *   runOff(funnelId, intoId, ml)        // a separating funnel's tap: the lower layer first
 */

import { engine as defaultEngine, OUTCOME } from './engine.js';
import { instrumentFor, scaleReading, checkRecorded, readingSentence, endPointState } from './precision.js';
import { indicatorReading, describeIndicatorChange } from './indicators.js';
import { MOUTH, SEALED_VESSEL_HAZARD, portionMol, mouthOf, gasWords } from './gas-transfer.js';
import { traceMlFor, traceFor } from './contamination.js';
import { hazardForAdding, hazardForHeating } from './technique.js';
import {
  BOIL_ML_PER_S, DAMP_ML, CLEAN_MOL, MIXED_DISTILLATE, DISTILLED_WATER_ID,
  whatBoils, boilOffPlan, crystalPlan, layersIn,
} from './separation.js';

// engine.js's sentence for a reaction with nothing to see (describeEffects).
const NO_VISIBLE_CHANGE = 'There was no visible change, but a reaction did take place.';

/**
 * Builds the action set for one bench.
 *
 * @param {object}   options
 * @param {Function} options.getContainer   (containerId) => container instance
 *   from container.js, or a falsy value if that id does not exist. Dispatch
 *   functions take plain ids, not container objects, so something has to look
 *   them up — this is that lookup, owned by whoever is running the bench.
 * @param {object}   [options.engine]       an engine from engine.js. Defaults
 *   to the app's real engine over the real data files.
 * @param {Function} [options.onNotebookEntry] called with { text, containerId,
 *   action, timestamp } after every action. This is how notebook.js will plug
 *   in once it exists, without this file needing to know its internals.
 * @param {object}   [options.tools]        a tool set from tools.js. Without
 *   it dipTool has nothing to dip and will say so rather than fail quietly.
 */
export function createActions({
  getContainer,
  engine = defaultEngine,
  onNotebookEntry = null,
  tools = null,
} = {}) {
  if (typeof getContainer !== 'function') {
    throw new TypeError('createActions() needs a getContainer(id) function');
  }

  function findContainer(containerId, callerName) {
    const container = getContainer(containerId);
    if (!container) {
      throw new Error(`${callerName}: no container found with id '${containerId}'`);
    }
    return container;
  }

  /* ------------------------------------------------------------------ *
   * Contamination (stage 2.6.1): what an emptied vessel still holds.
   *
   * A trace waits beside the vessel's contents rather than in them, until
   * something decides what it does:
   *   - a water trace (rinsed with water) dilutes the first solution put
   *     in, which keeps its moles in a larger volume;
   *   - a trace of the very reagent added simply joins it;
   *   - any other trace joins the vessel only when a real reaction rule
   *     uses it, and then the notebook says the vessel was not rinsed.
   * A trace no rule uses stays where it is. It is never mixed in to make a
   * "not available yet": the lab says nothing about a few drops it knows
   * nothing about, rather than guessing (CLAUDE.md section 6).
   * ------------------------------------------------------------------ */

  // containerId -> { kind: 'unrinsed' | 'reagent' | 'water', entries, ml, rinsedWith }
  const traces = new Map();
  // Held tubes whose mouth points at the person beside the student (2.6.2).
  const pointedAtSomeone = new Set();

  const isSolutionId = (id) => {
    const chemical = engine.getChemical(id);
    return chemical?.state === 'aqueous' && id !== DISTILLED_WATER_ID;
  };

  // A chemical's name in the middle of a sentence.
  const midName = (id) => {
    const name = chemicalName(id);
    return name.charAt(0).toLowerCase() + name.slice(1);
  };

  function namesOf(ids) {
    const names = [...new Set(ids)].map((id) => midName(id));
    return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }

  /** What a pending trace does now that something has gone in. Returns a sentence or ''. */
  function applyTrace(containerId, container, addedIds) {
    const trace = traces.get(containerId);
    if (!trace || addedIds.length === 0) return '';
    const vessel = container.name.toLowerCase();

    if (trace.kind === 'water') {
      if (addedIds.includes(DISTILLED_WATER_ID)) {
        traces.delete(containerId);
        return '';
      }
      const solution = addedIds.find((id) => isSolutionId(id) && container.has(id));
      if (!solution || typeof container.dilute !== 'function') return '';
      container.dilute(solution, trace.ml);
      traces.delete(containerId);
      // In a beaker or flask a drop of water changes nothing that matters,
      // and rinsing with water is the right thing to do. In a burette or
      // measuring cylinder it changes what is measured, so it is said.
      const measures = ['runOut', 'contents'].includes(instrumentFor(container.snapshot().type)?.scale);
      return measures
        ? `The water left from rinsing the ${vessel} with water (about ${trace.ml} mL) dilutes the ${midName(solution)} a little: rinse a ${vessel} with the solution it will hold.`
        : '';
    }

    const ids = trace.entries.map((e) => e.id);
    const mergeAll = () => {
      for (const { id, amount, unit, mol } of trace.entries) container.add(id, amount, unit, mol);
      traces.delete(containerId);
    };

    // The reagent that was there before, or the one rinsed with, going in again.
    if (ids.every((id) => addedIds.includes(id))) {
      mergeAll();
      return '';
    }

    // Only a real reaction rule that uses the trace brings it in.
    const present = container.getSpeciesIds();
    const combined = [...new Set([...present, ...ids])];
    const look = engine.resolve(combined, {
      log: false,
      tempC: container.getTemperatureC(),
      heating: container.isHeating(),
      electrified: container.isElectrified(),
    });
    const reaction = look?.reaction;
    const usesTrace = reaction && reaction.noReaction !== true
      && reaction.reactants.some((id) => ids.includes(id) && !present.includes(id));
    if (!usesTrace) return '';
    mergeAll();
    return trace.kind === 'reagent'
      ? `The ${vessel} had been rinsed with ${midName(trace.rinsedWith)}, and the trace of it left on the glass reacted with what was added.`
      : `The ${vessel} had not been rinsed, and the trace of ${namesOf(ids)} left on the glass reacted with what was added.`;
  }

  /**
   * emptyVessel(containerId, { rinse }): tips a vessel out (stage 2.6.1).
   *   rinse null     emptied but not rinsed: a trace of what it held stays
   *   rinse 'water'  rinsed with distilled water: a little water stays
   *   rinse <id>     rinsed with that solution: a little of it stays
   * Whoever owns the bench may then rebuild the vessel; the trace is kept
   * here by id and waits for what goes in next.
   */
  function emptyVessel(containerId, { rinse = null } = {}) {
    const container = findContainer(containerId, 'emptyVessel');
    const vessel = container.name.toLowerCase();
    const ml = traceMlFor(container.snapshot().type);
    const held = container.getContents();
    container.empty();
    traces.delete(containerId);

    let sentence;
    if (rinse === null) {
      const entries = traceFor(held, ml);
      if (entries.length > 0) {
        traces.set(containerId, { kind: 'unrinsed', entries, ml });
        sentence = `The ${vessel} was emptied but not rinsed: about ${ml} mL of ${namesOf(entries.map((e) => e.id))} still clings to the glass.`;
      } else {
        sentence = `The ${vessel} was emptied.`;
      }
    } else if (rinse === 'water' || rinse === DISTILLED_WATER_ID) {
      traces.set(containerId, { kind: 'water', ml });
      sentence = `The ${vessel} was emptied and rinsed with distilled water: a few drops of water (about ${ml} mL) are left on the glass.`;
    } else {
      const chemical = engine.getChemical(rinse);
      if (!chemical || !['aqueous', 'liquid'].includes(chemical.state)) {
        throw new Error(`emptyVessel: '${rinse}' is not a liquid a vessel can be rinsed with`);
      }
      traces.set(containerId, { kind: 'reagent', rinsedWith: rinse, ml, entries: [{ id: rinse, amount: ml, unit: 'mL', mol: undefined }] });
      sentence = `The ${vessel} was emptied and rinsed with ${midName(rinse)}: only a little ${midName(rinse)} is left on the glass.`;
    }
    return {
      action: 'emptyVessel',
      containerId,
      rinse,
      notebookText: sentence,
      notebookEntry: emitNotebookEntry('emptyVessel', containerId, sentence),
    };
  }

  /** The trace waiting in a vessel, or null (for the bench and tests). */
  const traceIn = (containerId) => traces.get(containerId) || null;

  /** A vessel put away, or the whole bench reset: its trace and where it points go with it. */
  function forgetVessel(containerId = null) {
    if (containerId === null) {
      traces.clear();
      pointedAtSomeone.clear();
    } else {
      traces.delete(containerId);
      pointedAtSomeone.delete(containerId);
    }
  }

  /* ------------------------------------------------------------------ *
   * Technique hazards (stage 2.6.2). Checks that only look: see
   * technique.js. Each adds one sentence to the notebook, and the hazard
   * goes back to the bench as `hazard`, as the sealed-vessel one does.
   * ------------------------------------------------------------------ */

  /** True when a held tube's mouth points at the person beside the student. */
  const pointsAtSomeone = (containerId) => pointedAtSomeone.has(containerId);

  const unsafeSentence = (hazard) => (hazard ? ` Unsafe: ${hazard.title.charAt(0).toLowerCase()}${hazard.title.slice(1)}.` : '');

  const isClosed = (container) =>
    typeof container.isStoppered === 'function' && container.isStoppered()
    && !container.getTubeTo() && !(typeof container.getCondenserTo === 'function' && container.getCondenserTo());

  function heatingHazard(containerId, container) {
    return hazardForHeating({
      level: container.getHeatLevel(),
      type: container.snapshot().type,
      closed: isClosed(container),
      pointedAtSomeone: pointedAtSomeone.has(containerId),
    });
  }

  /** pointMouth(containerId, towardsSomeone): where a held tube's mouth points. */
  function pointMouth(containerId, towardsSomeone) {
    const container = findContainer(containerId, 'pointMouth');
    if (towardsSomeone) pointedAtSomeone.add(containerId);
    else pointedAtSomeone.delete(containerId);
    const hazard = heatingHazard(containerId, container);
    const sentence = (towardsSomeone
      ? `The mouth of the ${container.name.toLowerCase()} now points towards the person beside you.`
      : `The mouth of the ${container.name.toLowerCase()} now points away from everyone.`) + unsafeSentence(hazard);
    return {
      action: 'pointMouth',
      containerId,
      towardsSomeone,
      hazard,
      notebookText: sentence,
      notebookEntry: emitNotebookEntry('pointMouth', containerId, sentence),
    };
  }

  /**
   * Runs the container's current contents past the engine and applies whatever
   * it decides, including any cascade (CLAUDE.md section 7).
   *
   * This is the one and only place a reaction is ever triggered from, so every
   * action goes through here rather than each reimplementing the same three
   * steps.
   */
  function checkForReaction(container, indicatorBefore = null, bubbledIn = []) {
    const speciesIds = container.getSpeciesIds();
    let result = engine.react(speciesIds, {
      // Gases arriving down a delivery tube just now (stage 2.3), for rules
      // that are about a gas bubbled through a liquid.
      bubbledIn,
      tempC: container.getTemperatureC(),
      heating: container.isHeating(),
      electrified: container.isElectrified(),
      // How much of each is present (stage 2.2), so only the limiting
      // reagent runs out. Containers made without the amount methods - test
      // doubles - simply work the old way.
      moles: typeof container.getMolesById === 'function' ? container.getMolesById() : undefined,
      volumeMl: container.getVolumeMl(),
    });

    // engine.react() only works out what WOULD happen; applying it to the real
    // vessel is this file's job, one cascade step at a time so container.js's
    // own bookkeeping (temperature, pH, volume) stays in step with the engine.
    for (const step of result.steps) {
      container.applyReaction(step.reaction, step.amounts || null);
    }

    // Nothing new reacted, but the vessel is a finished reaction plus its own
    // excess: acid run in past the end point. Its pH may still follow from a
    // strong excess (stage 2.2, decision 2).
    if (result.steps.length === 0 && result.finalStep?.settled && typeof container.recheckExcessPH === 'function') {
      container.recheckExcessPH();
    }

    // More dissolved than the water can hold at this temperature comes out
    // as crystals; crystals in a solution that can hold more dissolve
    // (stage 2.4, curated solubility). Said after what reacted.
    const crystals = settleCrystals(container);
    if (crystals) {
      result = result.outcome === OUTCOME.NO_REACTION
        ? { ...result, message: crystals, crystals }
        : { ...result, message: `${result.message} ${crystals}`, crystals };
    }

    // An indicator in the vessel shows the new pH as a colour (stage 2.2.5,
    // indicators.js). Said after what reacted, so the sentence reads in
    // the order a student sees it: the acid runs in, then the pink goes.
    const indicatorText = describeIndicatorChange(indicatorBefore, readIndicator(container));
    if (!indicatorText) return result;
    // The colour IS the visible change, so the words that say there was
    // none go: "No observable change" when nothing reacted, and "no
    // visible change, but a reaction did take place" when the acid
    // neutralised some alkali. Either would contradict the next sentence.
    if (result.outcome === OUTCOME.NO_REACTION) return { ...result, message: indicatorText };
    const seen = result.message.replace(NO_VISIBLE_CHANGE, '').replace(/\s{2,}/g, ' ').trim();
    return { ...result, message: `${seen} ${indicatorText}` };
  }

  /** What an indicator in the vessel shows now, or null if there is none. */
  function readIndicator(container) {
    return typeof container.snapshot === 'function' ? indicatorReading(container.snapshot(), engine.getChemical) : null;
  }

  function emitNotebookEntry(action, containerId, text) {
    const entry = { text, containerId, action, timestamp: Date.now() };
    if (typeof onNotebookEntry === 'function') onNotebookEntry(entry);
    return entry;
  }

  function chemicalName(chemicalId) {
    const chemical = engine.getChemical(chemicalId);
    return chemical ? chemical.name : chemicalId;
  }

  /* ------------------------------------------------------------------ *
   * addChemical(containerId, chemicalId, amountMl)
   * ------------------------------------------------------------------ */

  function addChemical(containerId, chemicalId, amountMl) {
    const container = findContainer(containerId, 'addChemical');

    if (!engine.getChemical(chemicalId)) {
      throw new Error(`addChemical: '${chemicalId}' is not a known chemical`);
    }

    // UI.md names this parameter amountMl for every reagent, solids included -
    // it is the number on the shelf's dispense control, not a unit promise.
    // container.add() still stores solids in grams; it works out the right
    // unit from the chemical's own state, not from this parameter's name.
    const indicatorBefore = readIndicator(container);
    const before = container.getContents();
    const addResult = container.add(chemicalId, amountMl);
    const hazard = hazardForAdding({
      addedIds: [chemicalId],
      before,
      addedGrams: addResult.unit === 'g' ? { [chemicalId]: addResult.added } : {},
      spilled: addResult.spilled,
    });

    let sentence = `Added ${addResult.added} ${addResult.unit} of ${chemicalName(chemicalId)} to ${container.name}.`;
    if (addResult.overflowed) {
      sentence += ` ${addResult.spilled} ${addResult.unit} overflowed the vessel.`;
    }

    const traceSentence = applyTrace(containerId, container, [chemicalId]);
    const engineResult = checkForReaction(container, indicatorBefore);
    sentence += ` ${engineResult.message}`;
    if (traceSentence) sentence += ` ${traceSentence}`;
    sentence += unsafeSentence(hazard);

    return {
      action: 'addChemical',
      containerId,
      chemicalId,
      amountMl,
      ...addResult,
      engineResult,
      hazard,
      notebookText: sentence,
      notebookEntry: emitNotebookEntry('addChemical', containerId, sentence),
    };
  }

  /* ------------------------------------------------------------------ *
   * pour(fromId, toId, amountMl)
   * ------------------------------------------------------------------ */

  /* ------------------------------------------------------------------ *
   * readScale(containerId, text, { eye, seen })   stage 2.5
   *
   * The student has read a burette or measuring cylinder and typed what
   * they saw. Checked against the true reading and the instrument's
   * curated precision; reading changes nothing in the vessel (section 7).
   * `seen` is what the close look's scale showed from where the eye was,
   * so a misreading can be put down to parallax when that is what it is.
   * ------------------------------------------------------------------ */

  // A burette that has run into a vessel since it was last read: what ran
  // out and where it went, so a reading can say where the titration stands.
  const lastRunInto = new Map();

  /** The one solution in a run-out vessel (a burette), with its molarity. */
  function runOutTitrant(container) {
    const snapshot = container.snapshot();
    if (instrumentFor(snapshot.type)?.scale !== 'runOut') return null;
    const solutions = snapshot.contents.filter((c) => c.unit === 'mL' && typeof c.mol === 'number' && c.amount > 0);
    if (solutions.length !== 1) return null;
    return { id: solutions[0].id, molarity: solutions[0].mol / (solutions[0].amount / 1000) };
  }

  function readScale(containerId, text, { eye = 'level', seen = null } = {}) {
    const container = findContainer(containerId, 'readScale');
    const snapshot = container.snapshot();
    const instrument = instrumentFor(snapshot.type);
    if (!instrument || instrument.scale === 'colour') {
      const sentence = `The ${container.name} has no scale to read: it is not a measuring instrument.`;
      return { action: 'readScale', containerId, reading: null, notebookText: sentence, notebookEntry: emitNotebookEntry('readScale', containerId, sentence) };
    }
    const trueValue = scaleReading(instrument, snapshot.capacityMl, snapshot.volumeMl);
    const reading = checkRecorded(text, instrument, trueValue);
    const sentence = readingSentence(reading, instrument, { vesselName: container.name, eye, seen });

    // Where the titration stands - kept for the guided runner, never
    // written here (it would give the true titre away).
    let endPoint = null;
    const run = lastRunInto.get(containerId);
    if (run) {
      lastRunInto.delete(containerId);
      const flask = getContainer(run.toId);
      if (flask && flask.snapshot().speciesIds.some((id) => engine.getChemical(id)?.indicator)) {
        endPoint = endPointState(run.titrant, flask.snapshot().contents, engine.getChemical);
      }
    }
    return {
      action: 'readScale',
      containerId,
      eye,
      reading: { ...reading, unit: instrument.unit, readTo: instrument.readTo },
      endPoint,
      notebookText: sentence,
      notebookEntry: emitNotebookEntry('readScale', containerId, sentence),
    };
  }

  function pour(fromId, toId, amountMl) {
    const from = findContainer(fromId, 'pour');
    const to = findContainer(toId, 'pour');

    const indicatorBefore = readIndicator(to);
    const titrant = runOutTitrant(from);
    const before = to.getContents();
    const pouredIds = from.getContents().filter((c) => c.unit === 'mL' && c.amount > 0).map((c) => c.id);
    const pourResult = from.pourInto(to, amountMl);
    const hazard = pourResult.poured > 0
      ? hazardForAdding({ addedIds: pouredIds, before, spilled: pourResult.spilled })
      : null;
    if (titrant && pourResult.poured > 0) lastRunInto.set(fromId, { toId, titrant });

    let sentence =
      pourResult.poured > 0
        ? `Poured ${pourResult.poured} mL from ${from.name} into ${to.name}.`
        : `Tried to pour from ${from.name} into ${to.name}, but ${from.name} was empty.`;
    if (pourResult.spilled > 0) {
      sentence += ` ${pourResult.spilled} mL overflowed ${to.name}.`;
    }

    // Only the vessel that just received something new can have a fresh
    // reaction start. The source vessel lost volume, not a different mixture -
    // whatever was or was not reacting in it is unchanged.
    const traceSentence = pourResult.poured > 0 ? applyTrace(toId, to, pouredIds) : '';
    const engineResult = checkForReaction(to, indicatorBefore);
    sentence += ` ${engineResult.message}`;
    if (traceSentence) sentence += ` ${traceSentence}`;
    sentence += unsafeSentence(hazard);

    return {
      action: 'pour',
      fromId,
      toId,
      amountMl,
      ...pourResult,
      engineResult,
      hazard,
      notebookText: sentence,
      notebookEntry: emitNotebookEntry('pour', toId, sentence),
    };
  }

  /* ------------------------------------------------------------------ *
   * setHeat(containerId, level, how)   level -1 (ice bath) to 3
   * ------------------------------------------------------------------ */

  // Plain words for the four knob positions. This labelling is not specified
  // anywhere in CLAUDE.md or UI.md - it is only for the notebook sentence, so
  // it is safe to change in one place if the project owner wants different
  // wording (or a different number of positions).
  const HEAT_LEVEL_WORDS = ['off', 'low', 'medium', 'high'];

  // A burner's knob, or a bath the vessel stands in. Level -1 is always an
  // ice bath, so it is named as one even when nothing says what is under the
  // vessel - it used to come out as "set to undefined heat".
  function heatSentence(name, level, { heater, atC, out } = {}) {
    const bath = heater || (level === -1 ? 'ice bath' : null);
    if (bath) {
      if (out) return `${name} was taken out of the ${bath}.`;
      return typeof atC === 'number'
        ? `${name} is now in the ${bath}, at ${atC} °C.`
        : `${name} is now in the ${bath}.`;
    }
    return level === 0
      ? `The burner under ${name} was turned off.`
      : `The burner under ${name} was set to ${HEAT_LEVEL_WORDS[level]} heat.`;
  }

  /**
   * @param {object} [how]  What is under the vessel, for the notebook
   *   sentence only - it changes nothing about the chemistry (BUILD_UI.md
   *   UI.4.5, owner approved 2026-11-20). Left out, it is a burner.
   *   heater  'ice bath' or 'water bath'
   *   atC     the bath's temperature, said when given
   *   out     true when the vessel has been taken out of it
   */
  function setHeat(containerId, level, how = {}) {
    const container = findContainer(containerId, 'setHeat');
    const indicatorBefore = readIndicator(container);

    container.setHeatLevel(level);

    const sentence = heatSentence(container.name, level, how);

    // Turning the burner on or off can unlock (or, at level 0, no longer
    // satisfy) a rule that requires heat, so the contents need rechecking -
    // see CLAUDE.md section 7, "conditions gate reactions".
    const engineResult = checkForReaction(container, indicatorBefore);
    const hazard = heatingHazard(containerId, container);
    const fullSentence = `${sentence} ${engineResult.message}${unsafeSentence(hazard)}`;

    return {
      action: 'setHeat',
      containerId,
      level,
      heating: container.isHeating(),
      engineResult,
      hazard,
      notebookText: fullSentence,
      notebookEntry: emitNotebookEntry('setHeat', containerId, fullSentence),
    };
  }

  /* ------------------------------------------------------------------ *
   * warmTo(containerId, tempC)
   *
   * Puts the vessel at a temperature and re-checks it. This is what makes
   * the burner actually DO something: setHeat only records the knob
   * position, and container.js says in as many words that turning "the
   * burner is on" into a temperature rise over time belongs outside it.
   * Whoever owns the clock (app.js's burner tick) calls this.
   *
   * The one place in this file that does NOT always write a notebook line.
   * A burner ticking a couple of degrees at a time would bury the log in
   * hundreds of "the beaker is now 34 °C" entries and drown the entries
   * that matter. So the temperature is recorded silently and only a real
   * reaction gets written down - which is the moment worth recording
   * anyway, and is still automatic, as CLAUDE.md section 7 requires.
   * ------------------------------------------------------------------ */

  function warmTo(containerId, tempC) {
    const container = findContainer(containerId, 'warmTo');
    if (typeof tempC !== 'number' || Number.isNaN(tempC)) {
      throw new TypeError(`warmTo() needs a temperature in °C, got ${tempC}`);
    }

    const indicatorBefore = readIndicator(container);
    container.setTemperatureC(tempC);

    // Reaching a temperature can unlock a rule gated on it - that is the
    // whole point of raising it, so the contents have to be rechecked.
    const engineResult = checkForReaction(container, indicatorBefore);

    // A solution cooling past what it can hold grows crystals; warmed, they
    // dissolve again (stage 2.4) - news worth a line, like a reaction.
    const reacted = engineResult.outcome === OUTCOME.REACTION || Boolean(engineResult.crystals);
    const sentence = reacted ? `${container.name} reached ${Math.round(tempC)} °C. ${engineResult.message}` : null;

    return {
      action: 'warmTo',
      containerId,
      tempC,
      engineResult,
      notebookText: sentence,
      notebookEntry: sentence ? emitNotebookEntry('warmTo', containerId, sentence) : null,
    };
  }

  /* ------------------------------------------------------------------ *
   * setPower(containerId, on)
   *
   * Dips a pair of electrodes into the vessel and switches the supply on
   * or off. Not one of UI.md section 1's original dispatch names - that
   * list predates electrolysis being modelled at all - but it follows the
   * same shape as setHeat, because it is the same kind of thing: a switch
   * position that gates which rules are allowed to fire.
   * ------------------------------------------------------------------ */

  function setPower(containerId, on) {
    const container = findContainer(containerId, 'setPower');
    const indicatorBefore = readIndicator(container);

    container.setElectrified(Boolean(on));

    const sentence = on
      ? `Electrodes were placed in ${container.name} and the current switched on.`
      : `The current through ${container.name} was switched off.`;

    // Switching the supply on can unlock an electrolysis rule, and switching
    // it off can stop one being satisfied - the same reason setHeat rechecks.
    const engineResult = checkForReaction(container, indicatorBefore);
    const fullSentence = `${sentence} ${engineResult.message}`;

    return {
      action: 'setPower',
      containerId,
      on: Boolean(on),
      electrified: container.isElectrified(),
      engineResult,
      notebookText: fullSentence,
      notebookEntry: emitNotebookEntry('setPower', containerId, fullSentence),
    };
  }

  /* ------------------------------------------------------------------ *
   * stir(containerId)
   * ------------------------------------------------------------------ */

  function stir(containerId) {
    const container = findContainer(containerId, 'stir');
    const indicatorBefore = readIndicator(container);

    // Stirring does not add, remove, heat or cool anything - the contents were
    // already treated as evenly mixed the moment they went in (container.js
    // holds one flat list of species, not separate unmixed layers). What
    // stirring is really for here is forcing a fresh look at the vessel: if
    // the heat was turned up or a catalyst dropped in without anything being
    // added afterwards, nothing has re-checked the contents since. Stirring is
    // the deliberate "check again now" moment, the way it is at a real bench.
    const engineResult = checkForReaction(container, indicatorBefore);
    const sentence = `The contents of ${container.name} were stirred. ${engineResult.message}`;

    return {
      action: 'stir',
      containerId,
      engineResult,
      notebookText: sentence,
      notebookEntry: emitNotebookEntry('stir', containerId, sentence),
    };
  }

  /* ------------------------------------------------------------------ *
   * dipTool(toolId, containerId)
   * ------------------------------------------------------------------ */

  function dipTool(toolId, containerId) {
    const container = findContainer(containerId, 'dipTool');
    if (!tools) {
      throw new Error('dipTool: createActions() was not given a tools set');
    }

    // Deliberately NOT followed by an engine check. CLAUDE.md section 7:
    // "Tools read state, never modify it." Dipping pH paper cannot start a
    // reaction, so unlike the four actions above this one only reads. It is
    // handed the container's frozen snapshot, so tools.js could not change
    // anything even if it tried.
    const reading = tools.dip(toolId, container.snapshot());

    return {
      action: 'dipTool',
      toolId,
      containerId,
      reading,
      notebookText: reading.text,
      notebookEntry: emitNotebookEntry('dipTool', containerId, reading.text),
    };
  }

  /* ------------------------------------------------------------------ *
   * The gas actions (stage 2.3)
   * ------------------------------------------------------------------ */

  // What passGas has already told the notebook, so a gas flowing for a
  // minute is written up once, not a hundred times - the same reason the
  // burner's clock does not log every degree.
  const flowing = new Set(); // `${fromId}|${gasId}` that has started to flow
  const lastOutcomeByReceiver = new Map(); // receiver id -> what last happened there
  const warnedSealed = new Set(); // vessel ids already warned about pressure

  /** How a jar set up this way is described in the notebook. */
  const COLLECTION_WORDS = {
    overWater: 'over water',
    upwards: 'upside down (upward delivery)',
    downwards: 'upright (downward delivery)',
  };

  /**
   * Whether a gas collects in a jar set up this way. Curated on the gas
   * (collectedBy, notCollectedBy, from chemguide) and never worked out from
   * a density or a solubility: with no record, the lab says so and collects
   * nothing rather than guess.
   */
  function collectionVerdict(gas, method) {
    if (Array.isArray(gas?.collectedBy) && gas.collectedBy.includes(method)) return { ok: true };
    const reason = gas?.notCollectedBy?.[method];
    if (reason) return { ok: false, reason };
    const name = gas?.name ? gas.name.charAt(0).toLowerCase() + gas.name.slice(1) : 'this gas';
    return { ok: false, reason: `the lab has no record of collecting ${name} this way, so it does not claim that it works` };
  }

  /** setCollection(jarId, method): over water, upside down (upwards) or upright (downwards). */
  function setCollection(jarId, method) {
    const jar = findContainer(jarId, 'setCollection');
    jar.setCollection(method);
    for (const key of [...flowing]) flowing.delete(key); // say again what happens with the new set-up
    const sentence = `The ${jar.name} was set up ${COLLECTION_WORDS[method]}.`;
    return { action: 'setCollection', containerId: jarId, method, notebookText: sentence, notebookEntry: emitNotebookEntry('setCollection', jarId, sentence) };
  }

  function forgetMouth(containerId) {
    warnedSealed.delete(containerId);
    for (const key of [...flowing]) if (key.startsWith(`${containerId}|`)) flowing.delete(key);
  }

  /** fitStopper(containerId, on): close the vessel's mouth, or open it (and take any tube out). */
  function fitStopper(containerId, on) {
    const container = findContainer(containerId, 'fitStopper');
    if (typeof on !== 'boolean') throw new TypeError(`fitStopper() needs true or false, got ${on}`);
    container.setMouth({ stopper: on });
    forgetMouth(containerId);
    const hazard = on ? heatingHazard(containerId, container) : null;
    const sentence = (on
      ? `A stopper was put in the ${container.name}.`
      : `The ${container.name} was opened: nothing closes its mouth now.`) + unsafeSentence(hazard);
    return {
      action: 'fitStopper',
      containerId,
      on,
      hazard,
      notebookText: sentence,
      notebookEntry: emitNotebookEntry('fitStopper', containerId, sentence),
    };
  }

  /** fitDeliveryTube(fromId, toId): a stopper with a delivery tube from one vessel into another. */
  function fitDeliveryTube(fromId, toId) {
    const from = findContainer(fromId, 'fitDeliveryTube');
    const to = findContainer(toId, 'fitDeliveryTube');
    from.setMouth({ tube: toId });
    forgetMouth(fromId);
    const sentence = `A stopper and delivery tube were fitted to the ${from.name}, leading into the ${to.name}.`;
    return {
      action: 'fitDeliveryTube',
      fromId,
      toId,
      notebookText: sentence,
      notebookEntry: emitNotebookEntry('fitDeliveryTube', fromId, sentence),
    };
  }

  /**
   * passGas(containerId, seconds): the app's clock lets a portion of each
   * gas on the move leave the vessel - into the air from an open mouth,
   * down a delivery tube into another vessel, or nowhere from behind a
   * stopper, which raises the pressure hazard. What the gas does where it
   * arrives comes only from reactions.json, through checkForReaction.
   *
   * Returns notebookText null when nothing new happened.
   */
  function passGas(containerId, seconds) {
    const from = findContainer(containerId, 'passGas');
    const gases = from.getFreeGases();
    const mouth = mouthOf(from);
    const quiet = { action: 'passGas', containerId, mouth, moved: [], engineResult: null, hazard: null, notebookText: null, notebookEntry: null };
    if (gases.length === 0) return quiet;

    const names = gases.map((gas) => gasWords(engine.getChemical(gas.id), gas.id));

    if (mouth === MOUTH.SEALED) {
      if (warnedSealed.has(containerId)) return quiet;
      warnedSealed.add(containerId);
      const sentence = `Gas is building up in the stoppered ${from.name}: the ${names.join(' and ')} has no way out, and the pressure is rising.`;
      return {
        ...quiet,
        hazard: SEALED_VESSEL_HAZARD,
        notebookText: sentence,
        notebookEntry: emitNotebookEntry('passGas', containerId, sentence),
      };
    }

    const to = mouth === MOUTH.TUBE ? getContainer(from.getTubeTo()) : null;
    const jar = to && typeof to.getCollection === 'function' && to.getCollection() !== null ? to : null;
    const indicatorBefore = to && !jar ? readIndicator(to) : null;
    const news = [];
    const moved = [];

    gases.forEach((gas, index) => {
      const left = from.releaseGas(gas.id, portionMol(gas.rate, seconds));
      if (!(left > 0)) return;
      const key = `${containerId}|${gas.id}`;
      const name = names[index].charAt(0).toUpperCase() + names[index].slice(1);
      const first = !flowing.has(key);
      flowing.add(key);

      if (jar) {
        // A gas jar: does this gas collect the way the jar is set up?
        const collect = collectionVerdict(engine.getChemical(gas.id), jar.getCollection());
        if (collect.ok) jar.receiveGas(gas.id, left, gas.rate, { collected: true });
        moved.push({ id: gas.id, mol: left, to: collect.ok ? jar.id : null });
        if (first) {
          news.push(collect.ok
            ? `${name} began to collect in the ${jar.name}, ${COLLECTION_WORDS[jar.getCollection()]}.`
            : `${name} did not collect in the ${jar.name} set up ${COLLECTION_WORDS[jar.getCollection()]}: ${collect.reason}.`);
        }
        return;
      }

      if (to) to.receiveGas(gas.id, left, gas.rate);
      moved.push({ id: gas.id, mol: left, to: to ? to.id : null });
      if (first) {
        news.push(to
          ? `${name} began to bubble through the delivery tube into the ${to.name}.`
          : `${name} escaped from the ${from.name} into the air.`);
      }
    });

    // What the gas does where it arrives: reactions.json only.
    let engineResult = null;
    if (to && !jar && moved.length > 0) {
      engineResult = checkForReaction(to, indicatorBefore, moved.map((gas) => gas.id));
      const outcome = `${engineResult.outcome}:${(engineResult.steps || []).map((step) => step.reaction.id).join(',')}`;
      if (lastOutcomeByReceiver.get(to.id) !== outcome) {
        lastOutcomeByReceiver.set(to.id, outcome);
        if (engineResult.message) news.push(`In the ${to.name}: ${engineResult.message}`);
      }
    }

    // A gas through a tube that has all gone: say so once.
    if (to) {
      const still = new Set(from.getFreeGases().map((gas) => gas.id));
      gases.forEach((gas, index) => {
        const key = `${containerId}|${gas.id}`;
        if (!still.has(gas.id) && flowing.has(key)) {
          flowing.delete(key);
          news.push(`No more ${names[index]} came through from the ${from.name}.`);
          if (jar && jar.has(gas.id)) news.push(`The ${jar.name} holds ${(jar.getMolesOf(gas.id) * 1000).toPrecision(3)} mmol of ${names[index]}, ready to test.`);
        }
      });
    }

    // The engine ran in the receiving vessel, not this one.
    const reactedIn = engineResult ? to.id : undefined;
    if (news.length === 0) return { ...quiet, moved, engineResult, reactedIn };
    const sentence = news.join(' ');
    return {
      ...quiet,
      moved,
      engineResult,
      reactedIn,
      notebookText: sentence,
      notebookEntry: emitNotebookEntry('passGas', to ? to.id : containerId, sentence),
    };
  }

  /* ------------------------------------------------------------------ *
   * Separations (stage 2.4, owner approved 2026-12-14,
   * docs/STAGE_2_4_DESIGN.md). Each only MOVES what is already in a
   * vessel - by curated state, boiling point, solubility and layers, all
   * worked out in separation.js - and never runs a reaction where it
   * moves things from. What arrives in another vessel is checked there,
   * as a pour is.
   * ------------------------------------------------------------------ */

  const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);
  const nameInSentence = (id) => lower(chemicalName(id));
  const listWords = (words) => (words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

  // What the notebook has already been told, so a tick of the clock only
  // speaks when something new happens.
  const crystalsSaid = new Set();
  const boilingSaid = new Set();
  const unknownBoilSaid = new Set();

  /**
   * Settles crystals in a vessel at its temperature: what the solution can
   * no longer hold comes out, and crystals dissolve again when it can.
   * @returns {string|null} the sentence for the notebook, when something new showed
   */
  function settleCrystals(container) {
    if (typeof container.crystallise !== 'function') return null;
    const plan = crystalPlan(container.getContents(), engine.getChemical, container.getTemperatureC());
    const news = [];
    for (const { solutionId, solidId, mol } of plan) {
      container.crystallise(solutionId, solidId, mol);
      const key = `${container.id}|${solidId}`;
      // "sodium chloride (solid)" is "sodium chloride" here, and "copper(II)
      // sulfate crystals" are already crystals.
      const solid = nameInSentence(solidId).replace(/\s*\(solid\)$/, '');
      const crystals = /crystals?$/.test(solid) ? solid : `crystals of ${solid}`;
      if (mol > 0 && !crystalsSaid.has(key)) {
        crystalsSaid.add(key);
        news.push(`Not all of the ${nameInSentence(solutionId)} can stay dissolved at ${Math.round(container.getTemperatureC())} °C: ${crystals} formed.`);
      } else if (mol < 0 && !container.has(solidId)) {
        news.push(crystalsSaid.has(key)
          ? `The ${crystals} dissolved again.`
          : `The ${solid} dissolved in the ${nameInSentence(solutionId)}.`);
        crystalsSaid.delete(key);
      }
    }
    return news.length > 0 ? news.join(' ') : null;
  }

  /** fitCondenser(fromId, toId): a condenser from a flask's mouth into a receiver. */
  function fitCondenser(fromId, toId) {
    const from = findContainer(fromId, 'fitCondenser');
    const to = findContainer(toId, 'fitCondenser');
    from.setMouth({ condenser: toId });
    forgetMouth(fromId);
    boilingSaid.delete(fromId);
    const sentence = `A condenser was fitted to the ${from.name}, leading into the ${to.name}.`;
    return { action: 'fitCondenser', fromId, toId, notebookText: sentence, notebookEntry: emitNotebookEntry('fitCondenser', fromId, sentence) };
  }

  /**
   * boil(containerId, seconds): the app's clock, for a vessel at its
   * boiling point. A portion of what boils leaves - into the air, or down
   * a condenser into the receiver - and what was dissolved stays behind,
   * coming out as crystals as the water goes.
   *
   * Returns notebookText null when nothing new happened.
   */
  function boil(containerId, seconds) {
    const vessel = findContainer(containerId, 'boil');
    const quiet = { action: 'boil', containerId, boiledMl: 0, boils: null, notebookText: null, notebookEntry: null };
    const level = Math.max(0, Math.min(3, vessel.getHeatLevel()));
    const condenserTo = typeof vessel.getCondenserTo === 'function' ? vessel.getCondenserTo() : null;
    // A stopper with no way out keeps its vapour in (the pressure is
    // stage 2.3's warning, for a gas); nothing boils away.
    if (level <= 0 || (vessel.isStoppered() && !condenserTo)) return quiet;

    const contents = vessel.getContents();
    const plan = whatBoils(contents, engine.getChemical, engine.getAllReactions());
    if (plan.unknown) {
      if (vessel.getTemperatureC() < 99 || unknownBoilSaid.has(containerId)) return quiet;
      unknownBoilSaid.add(containerId);
      const why = plan.reason === 'amount'
        ? `how much is dissolved in the ${nameInSentence(plan.unknown)} is not known`
        : plan.reason === 'mixture'
          ? `what these liquids do as they boil together is not available in this version of the lab yet`
          : `what boils off the ${nameInSentence(plan.unknown)}, and what it leaves behind, is not available in this version of the lab yet`;
      const sentence = `The ${vessel.name} is boiling, but ${why}, so its level is kept as it is.`;
      return { ...quiet, notebookText: sentence, notebookEntry: emitNotebookEntry('boil', containerId, sentence) };
    }
    if (!plan.boils || vessel.getTemperatureC() < plan.boilingPointC - 0.5) return quiet;

    const receiver = condenserTo ? getContainer(condenserTo) : null;
    let boiled = 0;
    for (const { id, ml } of boilOffPlan(contents, engine.getChemical, plan.boils, BOIL_ML_PER_S[level] * seconds)) {
      boiled += vessel.boilOff(id, ml);
    }
    boiled = Math.round(boiled * 1e6) / 1e6;
    if (boiled <= 0) return quiet;

    const news = [];
    const liquid = plan.ofWater ? 'water' : nameInSentence(plan.boils);
    let engineResult = null;
    if (receiver) {
      receiver.add(plan.boils, boiled);
      engineResult = checkForReaction(receiver);
    }
    const sayKey = `${containerId}|${plan.boils}|${receiver ? receiver.id : 'air'}`;
    if (!boilingSaid.has(sayKey)) {
      boilingSaid.add(sayKey);
      if (receiver) {
        news.push(`The ${vessel.name} is distilling: ${liquid} boils off at ${Math.round(plan.boilingPointC)} °C, condenses, and drips into the ${receiver.name}.`);
        if (plan.mixed) news.push(MIXED_DISTILLATE.sentence);
      } else {
        news.push(`The ${liquid} is boiling away from the ${vessel.name}.`);
      }
    }

    const crystals = settleCrystals(vessel);
    if (crystals) news.push(crystals);

    // Boiled dry: say what is left, once.
    if (vessel.getVolumeMl() <= 1e-6) {
      const left = vessel.getContents().map((item) => nameInSentence(item.id));
      news.push(left.length > 0
        ? `The ${vessel.name} has boiled dry. Left in it: ${listWords(left)}.`
        : `The ${vessel.name} has boiled dry, and nothing is left in it.`);
    } else if (plan.mixed && !vessel.has(plan.boils)) {
      news.push(`All the ${liquid} has boiled off the ${vessel.name}; what is left boils at a higher temperature.`);
    }

    if (news.length === 0) return { ...quiet, boiledMl: boiled, boils: plan.boils, engineResult };
    const sentence = news.join(' ');
    return {
      ...quiet, boiledMl: boiled, boils: plan.boils, engineResult,
      reactedIn: receiver ? receiver.id : undefined,
      notebookText: sentence,
      notebookEntry: emitNotebookEntry('boil', containerId, sentence),
    };
  }

  /**
   * filter(fromId, intoId, { through }): a mixture is swirled and poured
   * through filter paper. The liquid runs into the vessel below as the
   * filtrate; every solid stays on the paper as the residue, damp with a
   * little of the filtrate until it is washed.
   *
   * `through` names the funnel (a vessel of its own, which keeps the
   * residue). Without it, `fromId` IS the funnel - washing is water added
   * to the funnel and filtered again.
   */
  function filter(fromId, intoId, { through = null } = {}) {
    const from = findContainer(fromId, 'filter');
    const into = findContainer(intoId, 'filter');
    const funnelId = through ?? fromId;
    const funnel = through ? findContainer(through, 'filter') : from;
    if (funnel === into) throw new Error('filter() cannot run a funnel into itself');
    if (through && from !== funnel) from.tipAllInto(funnel);
    const solids = funnel.getContents().filter((item) => engine.getChemical(item.id)?.state === 'solid');
    const keep = solids.length > 0 ? Math.min(DAMP_ML, funnel.getVolumeMl()) : 0;
    const indicatorBefore = readIndicator(into);
    const passed = funnel.drainLiquids(into, keep);
    const engineResult = passed > 0 ? checkForReaction(into, indicatorBefore) : null;

    let sentence;
    if (passed <= 0) {
      sentence = `Nothing ran through the filter paper in the ${funnel.name}: there is no liquid in it.`;
    } else {
      const what = through && from !== funnel
        ? `The mixture in the ${from.name} was poured through filter paper in the ${funnel.name}`
        : `The liquid in the ${funnel.name} ran through the filter paper`;
      sentence = `${what} into the ${into.name}: ${Math.round(passed * 100) / 100} mL of filtrate ran through.`;
      if (solids.length === 0) {
        sentence += ' There was no solid in it, so nothing was left on the paper.';
      } else {
        const residue = listWords(solids.map((item) => nameInSentence(item.id)));
        const dissolved = funnel.getContents().filter((item) => engine.getChemical(item.id)?.state === 'aqueous'
          && !(typeof item.mol === 'number' && item.mol < CLEAN_MOL));
        sentence += dissolved.length > 0
          ? ` Left on the filter paper: ${residue}, still damp with the filtrate (it holds ${listWords(dissolved.map((item) => nameInSentence(item.id)))}). Washing it with distilled water takes that away.`
          : ` Left on the filter paper: ${residue}, washed clean - only water is left on it.`;
      }
      if (engineResult && engineResult.outcome === OUTCOME.REACTION) sentence += ` In the ${into.name}: ${engineResult.message}`;
    }
    return {
      action: 'filter', fromId, funnelId, intoId, containerId: funnelId, filtrateMl: passed,
      engineResult, reactedIn: engineResult ? intoId : undefined,
      notebookText: sentence, notebookEntry: emitNotebookEntry('filter', funnelId, sentence),
    };
  }

  /**
   * runOff(funnelId, intoId, ml): opens a separating funnel's tap and lets
   * `ml` out of the bottom - the denser layer first, by curated `layers`
   * and `density`. Running off too much takes some of the layer above.
   */
  function runOff(funnelId, intoId, ml) {
    const funnel = findContainer(funnelId, 'runOff');
    const into = findContainer(intoId, 'runOff');
    if (typeof ml !== 'number' || !(ml > 0)) throw new RangeError(`runOff() needs a positive number of mL, got ${ml}`);
    const { layers, unknown } = layersIn(funnel.getSpeciesIds(), engine.getChemical, engine.getAllReactions());
    let sentence;
    const moved = [];
    if (!layers) {
      sentence = unknown
        ? `Running off these layers is not available in this version of the lab yet: something has moved from one layer into the other, and the lab cannot yet say where it goes.`
        : `The liquid in the ${funnel.name} is all one layer, so there is nothing for a separating funnel to part. Pour it instead.`;
    } else {
      let left = ml;
      for (const id of layers) {
        if (left <= 0) break;
        const item = funnel.getContents().find((c) => c.id === id);
        if (!item || !(item.amount > 0)) continue;
        const take = Math.min(left, item.amount);
        const molShare = typeof item.mol === 'number' ? (item.mol * take) / item.amount : undefined;
        into.add(id, take, 'mL', molShare);
        funnel.remove(id, take);
        moved.push({ id, ml: Math.round(take * 1000) / 1000 });
        left -= take;
      }
      const words = moved.map((m, k) => (k === 0
        ? `${m.ml} mL of the lower layer (${nameInSentence(m.id)})`
        : `then ${m.ml} mL of the ${nameInSentence(m.id)} above it - the boundary had gone through the tap`));
      sentence = moved.length > 0
        ? `${words.join(', ')} ran out of the ${funnel.name} into the ${into.name}.`.replace(/^./, (c) => c.toUpperCase())
        : `Nothing ran out of the ${funnel.name}: it is empty.`;
    }
    const engineResult = moved.length > 0 ? checkForReaction(into) : null;
    if (engineResult && engineResult.outcome === OUTCOME.REACTION) sentence += ` In the ${into.name}: ${engineResult.message}`;
    return {
      action: 'runOff', funnelId, intoId, containerId: funnelId, moved, engineResult,
      reactedIn: engineResult ? intoId : undefined,
      notebookText: sentence, notebookEntry: emitNotebookEntry('runOff', funnelId, sentence),
    };
  }

  /*
   * What this file remembers between actions, as plain data, and putting
   * it back (stage 2.6.4: Free Lab's undo). Without it an undone pour
   * would leave a burette believing it had run into the flask, or a gas
   * believing it had already started to flow.
   */
  const memories = {
    traces, pointedAtSomeone, lastRunInto, flowing, lastOutcomeByReceiver,
    warnedSealed, crystalsSaid, boilingSaid, unknownBoilSaid,
  };

  function saveState() {
    const saved = {};
    for (const [name, memory] of Object.entries(memories)) {
      saved[name] = structuredClone(memory instanceof Map ? [...memory.entries()] : [...memory]);
    }
    return saved;
  }

  function loadState(saved) {
    for (const [name, memory] of Object.entries(memories)) {
      memory.clear();
      for (const item of structuredClone(saved[name] || [])) {
        if (memory instanceof Map) memory.set(item[0], item[1]);
        else memory.add(item);
      }
    }
  }

  return {
    saveState, loadState,
    addChemical, pour, setHeat, setPower, warmTo, stir, dipTool,
    fitStopper, fitDeliveryTube, passGas, setCollection,
    fitCondenser, boil, filter, runOff, readScale,
    emptyVessel, traceIn, forgetVessel, pointMouth, pointsAtSomeone,
  };
}

export default createActions;
