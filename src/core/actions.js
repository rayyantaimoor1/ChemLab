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
 */

import { engine as defaultEngine, OUTCOME } from './engine.js';
import { indicatorReading, describeIndicatorChange } from './indicators.js';
import { MOUTH, SEALED_VESSEL_HAZARD, portionMol, mouthOf, gasWords } from './gas-transfer.js';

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
    const result = engine.react(speciesIds, {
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
    const addResult = container.add(chemicalId, amountMl);

    let sentence = `Added ${addResult.added} ${addResult.unit} of ${chemicalName(chemicalId)} to ${container.name}.`;
    if (addResult.overflowed) {
      sentence += ` ${addResult.spilled} ${addResult.unit} overflowed the vessel.`;
    }

    const engineResult = checkForReaction(container, indicatorBefore);
    sentence += ` ${engineResult.message}`;

    return {
      action: 'addChemical',
      containerId,
      chemicalId,
      amountMl,
      ...addResult,
      engineResult,
      notebookText: sentence,
      notebookEntry: emitNotebookEntry('addChemical', containerId, sentence),
    };
  }

  /* ------------------------------------------------------------------ *
   * pour(fromId, toId, amountMl)
   * ------------------------------------------------------------------ */

  function pour(fromId, toId, amountMl) {
    const from = findContainer(fromId, 'pour');
    const to = findContainer(toId, 'pour');

    const indicatorBefore = readIndicator(to);
    const pourResult = from.pourInto(to, amountMl);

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
    const engineResult = checkForReaction(to, indicatorBefore);
    sentence += ` ${engineResult.message}`;

    return {
      action: 'pour',
      fromId,
      toId,
      amountMl,
      ...pourResult,
      engineResult,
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
    const fullSentence = `${sentence} ${engineResult.message}`;

    return {
      action: 'setHeat',
      containerId,
      level,
      heating: container.isHeating(),
      engineResult,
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

    const reacted = engineResult.outcome === OUTCOME.REACTION;
    const sentence = `${container.name} reached ${Math.round(tempC)} °C. ${engineResult.message}`;

    return {
      action: 'warmTo',
      containerId,
      tempC,
      engineResult,
      notebookText: reacted ? sentence : null,
      notebookEntry: reacted ? emitNotebookEntry('warmTo', containerId, sentence) : null,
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
    const sentence = on
      ? `A stopper was put in the ${container.name}.`
      : `The ${container.name} was opened: nothing closes its mouth now.`;
    return {
      action: 'fitStopper',
      containerId,
      on,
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

  return { addChemical, pour, setHeat, setPower, warmTo, stir, dipTool, fitStopper, fitDeliveryTube, passGas, setCollection };
}

export default createActions;
