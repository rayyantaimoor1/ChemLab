/**
 * container.js — what is inside a beaker, test tube or flask right now.
 *
 * WHY THIS FILE EXISTS
 * A vessel in this app is not "a beaker with blue liquid in it". It is a list of
 * substances, each with an amount, plus three properties of the vessel itself:
 * how full it is, how hot it is, and how acidic it is. That is what CLAUDE.md
 * section 7 requires, and it is what makes real behaviour possible — you cannot
 * work out that acid is left over after the zinc has dissolved if all you stored
 * was "the liquid is colourless".
 *
 * HOW IT SPLITS FROM THE ENGINE
 * This file never decides what reacts with what. It holds state and knows how to
 * change itself when it is told a reaction happened. engine.js decides. Keeping
 * the two apart means the engine can be tested with made-up chemicals, and this
 * file can be tested with no chemistry at all.
 *
 * THE PH RULE IS THE IMPORTANT ONE
 * CLAUDE.md section 6.6 says pH is curated, never computed. So this file will
 * NOT average two pH values together or work out what dilution does. A pH is
 * only ever shown when it came from a human-checked source:
 *
 *   - one solution in the vessel      -> that chemical's pH from chemicals.json
 *   - a reaction just happened        -> that rule's curated resultPH
 *   - anything else (a mixture)       -> null, meaning "we do not know"
 *
 * null is a real, honest answer here. A pH meter that reads "no value" is far
 * better than one that confidently reads 6.42 because the code averaged two
 * numbers that cannot be averaged.
 *
 * The one exception is decision 2 of stage 2.2 (owner approved 2026-11-22):
 * when a reaction leaves a curated strong acid or strong base in excess, its
 * pH is worked out from the moles left (amounts.js). That is the definition
 * of pH applied to curated numbers, not an average, and its source says so.
 *
 * AMOUNTS (stage 2.2)
 * Each substance carries its moles as well as its mL or grams. For a pure
 * liquid or a weighed solid the moles follow from the measurement itself;
 * for a solution or a gas they are kept alongside. null moles means "not
 * known", which counts as plenty - see amounts.js.
 *
 * NO DOM AND NO FILES. This folder is pure logic.
 */

import { ROOM_TEMPERATURE_C } from './engine.js';
import { GONE_MOL, amountForMoles, molesFollowAmount, molesFor, strongExcessPH } from './amounts.js';
import { isIndicator } from './indicators.js';

/** How an amount is measured. Liquids are counted in millilitres, solids in grams. */
export const UNIT = {
  ML: 'mL',
  GRAM: 'g',
};

/** States from chemicals.json that behave as a liquid and so take up volume. */
const LIQUID_STATES = new Set(['aqueous', 'liquid']);

/** Where a pH reading came from, so the app can be honest about it. */
export const PH_SOURCE = {
  CHEMICAL: 'chemical',
  REACTION: 'reaction',
  // Worked out from a strong acid or base left in excess (amounts.js).
  CALCULATED: 'calculated',
  NONE: null,
};

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

/**
 * Makes a vessel.
 *
 * @param {object}   [options]
 * @param {string}   [options.id]          something to refer to it by
 * @param {string}   [options.name]        what to call it on screen, e.g. "Beaker"
 * @param {string}   [options.type]        'beaker' | 'test_tube' | 'conical_flask' ...
 * @param {number}   [options.capacityMl]  how much liquid it can hold before it spills
 * @param {number}   [options.tempC]       starting temperature
 * @param {Function} [options.getChemical] looks up a chemical record by id. Pass
 *   the engine's getChemical here. Without it the vessel still works, it just
 *   cannot tell solids from liquids or report a pH.
 */
// How a gas jar collects gas (stage 2.3.3, chemguide's three ways).
export const COLLECTION = Object.freeze({ OVER_WATER: 'overWater', UPWARDS: 'upwards', DOWNWARDS: 'downwards' });

export function createContainer({
  id = 'container',
  name = 'Beaker',
  type = 'beaker',
  capacityMl = 250,
  tempC = ROOM_TEMPERATURE_C,
  getChemical = null,
  // A gas jar collects the gas a delivery tube brings, set up one of three
  // ways; anything else leaves this null.
  gasJar = false,
} = {}) {
  /** @type {Map<string, {amount: number|null, unit: string, mol: number|null}>} */
  const contents = new Map();

  let temperature = tempC;
  let pH = null;
  let pHSource = PH_SOURCE.NONE;
  // What is under the vessel. -1 = standing in an ice bath, 0 = nothing,
  // 1-3 = how high the burner is turned up. One value rather than two,
  // because a flask cannot be in ice and over a flame at the same time and
  // a single setting makes that impossible to express by accident.
  //
  // This file only tracks the setting; it does not change the temperature by
  // itself. Something outside this file (the UI tick loop) is what turns "the
  // burner is on" into an actual temperature rise over time, the same way a
  // real burner does not heat a beaker instantly - and the same way ice takes
  // a few minutes to bring a flask down.
  let heatLevel = 0;
  // Whether a pair of electrodes is dipped in and the power supply is on.
  // Like heatLevel this file only records the switch position - it does not
  // decide what electrolysis produces. engine.js does that, from
  // reactions.json, exactly as it does for every other reaction.
  let electrified = false;
  // The vessel's mouth (stage 2.3): open, closed with a stopper, or
  // closed with a stopper that carries a delivery tube to another vessel.
  // This file only records it; actions.js decides where a gas goes.
  let stoppered = false;
  let tubeTo = null;
  // A condenser from this vessel's mouth into a receiver (stage 2.4): what
  // boils off is cooled back to a liquid there instead of going into the air.
  let condenserTo = null;
  // Gases on the move: given off by a reaction here, or bubbled in through
  // a delivery tube, and free to leave by the mouth. A gas the student put
  // in on purpose - oxygen from the shelf, say - is not on the move and
  // stays. Each remembers how fast its reaction gives it off (gasRate).
  const freeGases = new Map();
  let collection = gasJar ? COLLECTION.OVER_WATER : null;

  const lookup = (speciesId) => (typeof getChemical === 'function' ? getChemical(speciesId) : null);

  /** True when this substance takes up room in the vessel as a liquid. */
  function isLiquid(speciesId) {
    const chemical = lookup(speciesId);
    // Anything we have no record for is assumed to be dissolved in the mixture,
    // which is what reaction products usually are.
    if (!chemical) return true;
    return LIQUID_STATES.has(chemical.state);
  }

  /** True for a gas: it sits above the liquid, not in it. */
  function isGas(speciesId) {
    return lookup(speciesId)?.state === 'gas';
  }

  function defaultUnitFor(speciesId) {
    return isLiquid(speciesId) ? UNIT.ML : UNIT.GRAM;
  }

  /**
   * Moles of one substance present, or null for "not known" (plenty).
   * A pure liquid's or weighed solid's moles follow from its measurement;
   * anything else keeps its own count.
   */
  function molOf(speciesId) {
    const entry = contents.get(speciesId);
    if (!entry) return 0;
    const chemical = lookup(speciesId);
    if (molesFollowAmount(chemical)) return molesFor(chemical, entry.amount, entry.unit);
    return typeof entry.mol === 'number' ? entry.mol : null;
  }

  /** Adds two counts of moles; "not known" plus anything stays "not known". */
  const addMol = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a + b : null);

  /**
   * Takes some moles of a substance away, the way a reaction uses it up.
   * A solution loses the same share of its millilitres, so what is left is
   * still that solution at its labelled strength; a pure liquid or a
   * weighed solid loses the volume or mass those moles take up.
   */
  function useUp(speciesId, mol) {
    const entry = contents.get(speciesId);
    if (!entry) return;
    const before = molOf(speciesId);
    if (typeof before !== 'number') return;
    const after = before - mol;
    if (after < GONE_MOL) {
      contents.delete(speciesId);
      freeGases.delete(speciesId);
      return;
    }
    const chemical = lookup(speciesId);
    if (molesFollowAmount(chemical)) {
      entry.amount = amountForMoles(chemical, after, entry.unit);
    } else {
      if (typeof entry.amount === 'number' && before > 0) entry.amount = (entry.amount * after) / before;
      entry.mol = after;
    }
  }

  /** Total liquid in the vessel, in millilitres. Solids do not count. */
  function getVolumeMl() {
    let total = 0;
    for (const [speciesId, entry] of contents) {
      if (entry.unit === UNIT.ML && typeof entry.amount === 'number' && isLiquid(speciesId)) {
        total += entry.amount;
      }
    }
    return Math.round(total * 1000) / 1000;
  }

  /**
   * Works out the pH, following the curated-only rule described at the top.
   *
   * Only substances that actually carry a pH are considered, so dropping a piece
   * of zinc into acid leaves the acid's pH showing rather than wiping it out.
   */
  function recalculatePH() {
    const withPH = [];

    for (const speciesId of contents.keys()) {
      const chemical = lookup(speciesId);
      if (chemical && typeof chemical.pH === 'number') withPH.push(chemical.pH);
    }

    if (withPH.length === 1) {
      pH = withPH[0];
      pHSource = PH_SOURCE.CHEMICAL;
      return;
    }

    // Nothing with a pH, or a mixture we have no curated value for. Say so.
    pH = null;
    pHSource = PH_SOURCE.NONE;
  }

  const api = {
    id,
    name,
    type,
    capacityMl,

    /* ---------------------------------------------------------------- *
     * Reading the state. Tools use these and must never change anything
     * (CLAUDE.md section 7).
     * ---------------------------------------------------------------- */

    /** The ids of everything present, sorted — this is what engine.js wants. */
    getSpeciesIds() {
      return [...contents.keys()].sort();
    },

    /** Everything present, with amounts. */
    getContents() {
      return [...contents.entries()]
        .map(([speciesId, entry]) => ({ id: speciesId, amount: entry.amount, unit: entry.unit, mol: molOf(speciesId) }))
        .sort((a, b) => a.id.localeCompare(b.id));
    },

    /** Moles of everything present, by id; null means "not known" (plenty). */
    getMolesById() {
      return Object.fromEntries([...contents.keys()].map((speciesId) => [speciesId, molOf(speciesId)]));
    },

    /** Moles of one substance: 0 if absent, null if not known. */
    getMolesOf: (speciesId) => molOf(speciesId),

    /** How much of one substance is present, or 0 if none. */
    getAmountOf(speciesId) {
      const entry = contents.get(speciesId);
      return entry && typeof entry.amount === 'number' ? entry.amount : 0;
    },

    has: (speciesId) => contents.has(speciesId),
    isEmpty: () => contents.size === 0,

    getVolumeMl,
    getFreeSpaceMl: () => Math.max(0, capacityMl - getVolumeMl()),
    getTemperatureC: () => temperature,

    /** The burner position under this vessel, 0 to 3. */
    getHeatLevel: () => heatLevel,

    /** True whenever the burner is on at all (level 1, 2, or 3). */
    isHeating: () => heatLevel > 0,

    /** True when electrodes are in the vessel and the current is flowing. */
    isElectrified: () => electrified,

    /** The pH, or null when we genuinely do not have a curated value. */
    getPH: () => pH,

    /** Where that pH came from: 'chemical', 'reaction', or null. */
    getPHSource: () => pHSource,

    /**
     * A frozen copy of everything, for measuring tools and for the UI to render.
     * Frozen so that a tool cannot change the vessel by accident, which section 7
     * forbids.
     */
    snapshot() {
      return deepFreeze({
        id,
        name,
        type,
        capacityMl,
        contents: api.getContents(),
        speciesIds: api.getSpeciesIds(),
        volumeMl: getVolumeMl(),
        temperatureC: temperature,
        heatLevel,
        electrified,
        pH,
        pHSource,
        stoppered,
        tubeTo,
        condenserTo,
        collection,
        freeGases: [...freeGases.keys()].filter((gasId) => contents.has(gasId)).sort(),
      });
    },

    /* ---------------------------------------------------------------- *
     * The mouth, and gases on the move (stage 2.3)
     * ---------------------------------------------------------------- */

    /** How this gas jar is collecting - overWater, upwards, downwards - or null if it is not a jar. */
    getCollection: () => collection,

    /** Sets a gas jar up over water, upside down (upwards), or upright (downwards). */
    setCollection(method) {
      if (collection === null) throw new Error(`${name} is not a gas jar`);
      if (!Object.values(COLLECTION).includes(method)) {
        throw new RangeError(`setCollection() needs one of ${Object.values(COLLECTION).join(', ')}, got ${method}`);
      }
      collection = method;
    },

    /** True when a stopper closes the mouth (with or without a tube). */
    isStoppered: () => stoppered,

    /** The id of the vessel a delivery tube from this mouth leads to, or null. */
    getTubeTo: () => tubeTo,

    /** The id of the receiver a condenser from this mouth leads to, or null. */
    getCondenserTo: () => condenserTo,

    /**
     * Sets the mouth: open, stoppered, or stoppered with a delivery tube
     * leading to another vessel. A tube needs a stopper to hold it.
     */
    setMouth({ stopper = false, tube = null, condenser = null } = {}) {
      for (const [what, to] of [['tube', tube], ['condenser', condenser]]) {
        if (to !== null && (typeof to !== 'string' || to.length === 0)) {
          throw new TypeError(`setMouth() needs the id of the vessel the ${what} leads to`);
        }
        if (to === id) throw new Error(`a ${what} cannot lead back into the same vessel`);
      }
      if (tube !== null && condenser !== null) throw new Error('a mouth takes a delivery tube or a condenser, not both');
      tubeTo = tube;
      condenserTo = condenser;
      stoppered = Boolean(stopper) || tube !== null;
    },

    /* ---------------------------------------------------------------- *
     * Separations (stage 2.4): each only moves or changes the form of
     * what is already here. separation.js and actions.js decide what to
     * move; these just do it, keeping every mole.
     * ---------------------------------------------------------------- */

    /**
     * Boils some millilitres of a liquid away. A pure liquid loses that
     * volume and the moles in it; a solution loses WATER - its millilitres
     * fall and its dissolved moles stay, so it gets more concentrated.
     * @returns {number} the millilitres that left
     */
    boilOff(speciesId, ml) {
      const entry = contents.get(speciesId);
      if (!entry || entry.unit !== UNIT.ML || typeof entry.amount !== 'number' || !(ml > 0)) return 0;
      const leaving = Math.min(ml, entry.amount);
      const left = Math.round((entry.amount - leaving) * 1e6) / 1e6;
      const chemical = lookup(speciesId);
      if (molesFollowAmount(chemical) || chemical?.state !== 'aqueous') {
        if (left <= 1e-6) contents.delete(speciesId);
        else entry.amount = left;
      } else {
        // Never delete a solution here: what was dissolved in it is still
        // there, and settling it as crystals is the caller's job.
        entry.amount = left;
      }
      return leaving;
    },

    /**
     * Some of a dissolved substance comes out of solution as its solid
     * (crystals), or - mol negative - the solid dissolves back into it.
     * The solution keeps its millilitres of water. A solution with nothing
     * left dissolved in it is just its water again.
     */
    crystallise(solutionId, solidId, mol) {
      const solution = contents.get(solutionId);
      if (!solution || typeof solution.mol !== 'number' || mol === 0) return;
      const solid = lookup(solidId);
      const gramsPerMol = solid?.molarMass;
      if (typeof gramsPerMol !== 'number') throw new Error(`crystallise(): ${solidId} has no molar mass`);
      const held = solid && contents.get(solidId);
      const solidMol = held ? molOf(solidId) : 0;
      const moving = mol > 0 ? Math.min(mol, solution.mol) : -Math.min(-mol, solidMol ?? 0);
      if (moving === 0) return;
      solution.mol -= moving;
      const grams = Math.round((solidMol + moving) * gramsPerMol * 1e6) / 1e6;
      if (grams <= 1e-6) contents.delete(solidId);
      else contents.set(solidId, { amount: grams, unit: UNIT.GRAM, mol: null });
      if (solution.mol < GONE_MOL) {
        contents.delete(solutionId);
        if (solution.amount > 1e-6 && lookup('water')) {
          const water = contents.get('water');
          const amount = (water && typeof water.amount === 'number' ? water.amount : 0) + solution.amount;
          contents.set('water', { amount: Math.round(amount * 1e6) / 1e6, unit: UNIT.ML, mol: null });
        }
      }
      recalculatePH();
    },

    /**
     * Filtration: every liquid and solution goes through into `target`,
     * except `keepMl`, which stays soaked in the paper with what is left
     * on it - each liquid keeping its share, as a real damp filter cake
     * does. Solids never move.
     * @returns {number} the millilitres that went through
     */
    /**
     * Tips the whole mixture into `target`, solid and all, the way a
     * suspension is swirled and poured onto filter paper. (An ordinary
     * pour leaves a settled solid behind; see pourInto.) Gases above the
     * liquid stay. Every mole travels with its substance.
     */
    tipAllInto(target) {
      if (!target || typeof target.add !== 'function' || target === api) throw new TypeError('tipAllInto() needs another container');
      for (const { id: speciesId, amount, unit, mol } of api.getContents()) {
        if (isGas(speciesId) || typeof amount !== 'number') continue;
        const chemical = lookup(speciesId);
        target.add(speciesId, amount, unit, molesFollowAmount(chemical) ? undefined : (mol ?? undefined));
        contents.delete(speciesId);
      }
      recalculatePH();
    },

    drainLiquids(target, keepMl = 0) {
      if (!target || typeof target.add !== 'function' || target === api) throw new TypeError('drainLiquids() needs another container');
      const total = getVolumeMl();
      if (total <= 0) return 0;
      const passing = Math.max(0, total - keepMl);
      if (passing <= 0) return 0;
      api.pourInto(target, passing);
      return passing;
    },

    /**
     * The gases on the move, with their moles (null = not known, plenty)
     * and the pace their reaction gives them off at.
     */
    getFreeGases() {
      return [...freeGases.entries()]
        .filter(([gasId]) => contents.has(gasId))
        .map(([gasId, { rate }]) => ({ id: gasId, mol: molOf(gasId), rate }))
        .sort((a, b) => a.id.localeCompare(b.id));
    },

    /**
     * Lets some moles of a gas out of the vessel. A gas whose amount is not
     * known is plenty: the portion leaves and the plenty stays. The liquid's
     * pH is not touched - a gas leaving from above it does not change it.
     * @returns {number} the moles that left
     */
    releaseGas(gasId, mol) {
      if (!contents.has(gasId) || typeof mol !== 'number' || mol <= 0) return 0;
      const present = molOf(gasId);
      if (typeof present !== 'number') return mol;
      const leaving = Math.min(mol, present);
      useUp(gasId, leaving);
      return leaving;
    },

    /**
     * Takes in a gas bubbled through a delivery tube. It is on the move
     * here too: what does not react leaves by this vessel's own mouth.
     * `mol` null means the gas came from a supply of unknown amount.
     */
    receiveGas(gasId, mol, rate = null, { collected = false } = {}) {
      if (!isGas(gasId)) throw new TypeError(`receiveGas() needs a gas, got '${gasId}'`);
      const existing = contents.get(gasId);
      if (typeof mol !== 'number') {
        contents.set(gasId, { amount: null, unit: UNIT.GRAM, mol: null });
      } else if (existing && molOf(gasId) === null) {
        // Plenty plus some is still plenty.
      } else {
        const total = (existing ? molOf(gasId) : 0) + mol;
        contents.set(gasId, { amount: amountForMoles(lookup(gasId), total, UNIT.GRAM), unit: UNIT.GRAM, mol: total });
      }
      // Gas collected in a jar stays there until it is tested or the jar
      // is emptied; gas bubbled into a liquid is still on the move.
      if (collected) freeGases.delete(gasId);
      else freeGases.set(gasId, { rate });
    },

    /* ---------------------------------------------------------------- *
     * Changing the state
     * ---------------------------------------------------------------- */

    /**
     * Puts a substance in.
     *
     * Returns a small report rather than throwing, because overflowing a beaker
     * is a normal thing for a student to do and the app should be able to say so.
     *
     * `mol` is for moving a substance whose moles are already known - pouring
     * from another vessel. Left out, the moles are worked out from the
     * chemical's curated fields (amounts.js), or null if they cannot be.
     *
     * @returns {{added: number, spilled: number, overflowed: boolean, unit: string}}
     */
    add(speciesId, amount = 0, unit = null, mol = undefined) {
      if (typeof speciesId !== 'string' || speciesId.length === 0) {
        throw new TypeError('add() needs the id of a substance');
      }
      if (typeof amount !== 'number' || Number.isNaN(amount) || amount < 0) {
        throw new TypeError(`add() needs a positive amount, got ${amount}`);
      }

      const useUnit = unit || defaultUnitFor(speciesId);
      let added = amount;
      let spilled = 0;

      // Only liquids can overflow; a solid dropped in simply sits there.
      if (useUnit === UNIT.ML) {
        const room = Math.max(0, capacityMl - getVolumeMl());
        if (amount > room) {
          added = room;
          spilled = Math.round((amount - room) * 1000) / 1000;
        }
      }

      // The moles that actually went in: a spill takes its share with it.
      let addedMol;
      if (mol === undefined) addedMol = molesFor(lookup(speciesId), added, useUnit);
      else addedMol = typeof mol === 'number' && amount > 0 ? (mol * added) / amount : null;

      const existing = contents.get(speciesId);
      if (existing && existing.unit === useUnit && typeof existing.amount === 'number') {
        existing.amount = Math.round((existing.amount + added) * 1000) / 1000;
        existing.mol = addMol(existing.mol, addedMol);
      } else if (existing && existing.amount === null) {
        // It was present in an unmeasured way; now we have a number for it.
        // How many moles were already there is still not known.
        contents.set(speciesId, { amount: added, unit: useUnit, mol: null });
      } else {
        contents.set(speciesId, { amount: added, unit: useUnit, mol: addedMol });
      }

      // A few drops of indicator change nothing about the pH (indicators.js);
      // working it out afresh would only lose a pH a reaction set.
      // Nor does a gas sitting above the liquid (stage 2.3).
      if (!isIndicator(lookup(speciesId)) && !isGas(speciesId)) recalculatePH();
      return { added, spilled, overflowed: spilled > 0, unit: useUnit };
    },

    /**
     * Takes some of a substance out. Leaving out the amount removes all of it.
     * @returns {number} how much was actually removed
     */
    remove(speciesId, amount = null) {
      const entry = contents.get(speciesId);
      if (!entry) return 0;

      if (amount === null || entry.amount === null || amount >= entry.amount) {
        const removed = entry.amount ?? 0;
        contents.delete(speciesId);
        freeGases.delete(speciesId);
        recalculatePH();
        return removed;
      }

      const before = entry.amount;
      entry.amount = Math.round((entry.amount - amount) * 1000) / 1000;
      // The moles go in the same proportion as the amount.
      if (typeof entry.mol === 'number') entry.mol = (entry.mol * entry.amount) / before;
      if (entry.amount <= 0) contents.delete(speciesId);
      recalculatePH();
      return amount;
    },

    /**
     * Water clinging to the glass joins a solution poured in (stage 2.6.1):
     * the solution's volume grows and its moles stay the same, so it is a
     * little weaker. Dilute solutions in water are taken to add their
     * volumes, as school calculations do.
     * @returns {number} the mL added, or 0 when there is no such solution
     */
    dilute(speciesId, ml) {
      const entry = contents.get(speciesId);
      if (!entry || entry.unit !== UNIT.ML || typeof entry.amount !== 'number' || !(ml > 0)) return 0;
      entry.amount = Math.round((entry.amount + ml) * 1000) / 1000;
      return ml;
    },

    /**
     * Everything this vessel remembers, as plain data, and putting it back
     * (stage 2.6.4: Free Lab's undo). Nothing is worked out on the way:
     * loadState puts back exactly what saveState took.
     */
    saveState() {
      return structuredClone({
        contents: [...contents.entries()],
        freeGases: [...freeGases.entries()],
        temperature, pH, pHSource, heatLevel, electrified, stoppered, tubeTo, condenserTo, collection,
      });
    },

    loadState(state) {
      const copy = structuredClone(state);
      contents.clear();
      for (const [id, entry] of copy.contents) contents.set(id, entry);
      freeGases.clear();
      for (const [id, entry] of copy.freeGases) freeGases.set(id, entry);
      ({ temperature, pH, pHSource, heatLevel, electrified, stoppered, tubeTo, condenserTo, collection } = copy);
    },

    /** Tips everything out. Temperature stays as it is — the glass is still warm. */
    empty() {
      contents.clear();
      freeGases.clear();
      pH = null;
      pHSource = PH_SOURCE.NONE;
    },

    setTemperatureC(value) {
      if (typeof value !== 'number' || Number.isNaN(value)) {
        throw new TypeError(`setTemperatureC() needs a number, got ${value}`);
      }
      temperature = value;
    },

    /**
     * Sets what is under this vessel: -1 for an ice bath, 0 for nothing,
     * 1 to 3 for the burner turned progressively higher.
     */
    setHeatLevel(level) {
      if (!Number.isInteger(level) || level < -1 || level > 3) {
        throw new RangeError(`setHeatLevel() needs a whole number from -1 to 3, got ${level}`);
      }
      heatLevel = level;
    },

    /** Switches the electrolysis power supply for this vessel on or off. */
    setElectrified(on) {
      if (typeof on !== 'boolean') {
        throw new TypeError(`setElectrified() needs true or false, got ${on}`);
      }
      electrified = on;
    },

    /** Warms or cools the vessel by a set amount. */
    changeTemperatureC(delta) {
      if (typeof delta !== 'number' || Number.isNaN(delta)) {
        throw new TypeError(`changeTemperatureC() needs a number, got ${delta}`);
      }
      temperature = Math.round((temperature + delta) * 100) / 100;
    },

    /**
     * Pours liquid from this vessel into another one.
     *
     * Everything dissolved in the liquid goes across in the same proportion, so
     * pouring half a beaker of salt water moves half the salt too. Solids stay
     * behind, the way a zinc granule stays in the flask when you decant.
     *
     * @returns {{poured: number, spilled: number}}
     */
    pourInto(target, volumeMl = null) {
      if (!target || typeof target.add !== 'function') {
        throw new TypeError('pourInto() needs another container');
      }
      if (target === api) throw new Error('a container cannot be poured into itself');

      const available = getVolumeMl();
      if (available <= 0) return { poured: 0, spilled: 0 };

      const requested = volumeMl === null ? available : Math.min(volumeMl, available);
      if (requested <= 0) return { poured: 0, spilled: 0 };

      const fraction = requested / available;
      let spilled = 0;

      for (const { id: speciesId, amount, unit, mol } of api.getContents()) {
        if (unit !== UNIT.ML || !isLiquid(speciesId) || typeof amount !== 'number') continue;

        const share = Math.round(amount * fraction * 1000) / 1000;
        if (share <= 0) continue;

        // The moles travel with the liquid, so salt made by a reaction is
        // still counted in the vessel it is poured into.
        const molShare = typeof mol === 'number' ? (mol * share) / amount : null;
        const result = target.add(speciesId, share, UNIT.ML, molShare);
        spilled += result.spilled;
        api.remove(speciesId, share);
      }

      // Temperature is NOT carried across: the receiving vessel keeps its own,
      // even when it was empty, so hot liquid poured into a cold empty beaker
      // reads room temperature. Known gap (2026-11-17 review) - mixing
      // temperatures needs amounts, which arrive in BUILD_PHASE_2.md stage 2.2.
      recalculatePH();
      return { poured: Math.round(requested * 1000) / 1000, spilled };
    },

    /**
     * Updates the vessel to reflect a reaction that engine.js has already worked
     * out. This file does not decide that a reaction happened; it is told.
     *
     * Reactants are used up and products appear. The liquid volume is carried
     * across unchanged rather than recalculated, because working out the volume
     * of the products from first principles would be inventing chemistry.
     *
     * Temperature and pH come straight from the rule's curated effects.
     *
     * AMOUNTS (stage 2.2). When engine.js worked out how far the reaction
     * went (`amounts`, from amounts.js), only that much is used up: the
     * limiting reagent goes, the excess stays, and the products are counted.
     * Without `amounts` - a rule with no coefficients, or nothing of known
     * amount - every reactant is used up, exactly as before stage 2.2.
     *
     * @param {object} reaction a rule from reactions.json
     * @param {object|null} [amounts] the step's amounts from engine.react():
     *   { consumed, made, tempDeltaC }
     */
    /**
     * The pH of a finished reaction's mixture that more of a reagent was
     * just added to - acid run in past a titration's end point, say. The
     * engine found no new reaction ("settled"), so nothing set the pH; if a
     * curated strong acid or base is now in excess, its pH follows from its
     * moles exactly as it does when a reaction leaves it (option b+).
     */
    recheckExcessPH() {
      const excessPH = strongExcessPH(api.getContents(), getVolumeMl(), lookup);
      if (typeof excessPH === 'number') {
        pH = excessPH;
        pHSource = PH_SOURCE.CALCULATED;
      }
    },

    applyReaction(reaction, amounts = null) {
      if (!reaction || !Array.isArray(reaction.reactants)) {
        throw new TypeError('applyReaction() needs a reaction rule');
      }
      if (reaction.noReaction === true) return;

      const volumeBefore = getVolumeMl();

      if (amounts) {
        for (const reactantId of reaction.reactants) {
          const consumed = amounts.consumed?.[reactantId];
          // Not in `consumed` means its amount is not known: plenty, so it stays.
          if (typeof consumed === 'number') useUp(reactantId, consumed);
        }
      } else {
        for (const reactantId of reaction.reactants) contents.delete(reactantId);
      }

      const products = Array.isArray(reaction.products) ? reaction.products : [];
      const liquidProducts = products.filter((productId) => isLiquid(productId));
      const solidProducts = products.filter((productId) => !isLiquid(productId));
      const madeMol = (productId) => (amounts ? amounts.made?.[productId] ?? null : null);

      // A pure liquid made in a counted amount - an ester, bromobenzene,
      // water - takes up the volume its moles do (moles × molar mass ÷
      // density), so its moles stay what the reaction made. Without this it
      // took a share of the freed volume, and an ester came out 30% more
      // than the hydrogen chloride made beside it.
      const pureLiquidMade = (productId) => {
        const made = madeMol(productId);
        return typeof made === 'number' && molesFollowAmount(lookup(productId)) ? made : null;
      };
      let pureLiquidVolume = 0;
      for (const productId of liquidProducts) {
        const made = pureLiquidMade(productId);
        if (made === null) continue;
        const volume = amountForMoles(lookup(productId), made, UNIT.ML);
        const existing = contents.get(productId);
        const amount = existing && typeof existing.amount === 'number' ? existing.amount + volume : volume;
        contents.set(productId, { amount, unit: UNIT.ML, mol: null });
        pureLiquidVolume += volume;
      }
      const sharedProducts = liquidProducts.filter((productId) => pureLiquidMade(productId) === null);

      // The rest of the liquid that was used up reappears as the dissolved
      // products, shared evenly.
      const volumeAfterReactants = getVolumeMl() - pureLiquidVolume;
      const freedVolume = Math.max(0, volumeBefore - volumeAfterReactants - pureLiquidVolume);
      const sharePerProduct =
        sharedProducts.length > 0 ? Math.round((freedVolume / sharedProducts.length) * 1000) / 1000 : 0;

      // Nothing made dissolves to take the freed volume - limewater gives
      // only solid calcium carbonate and water. The solution was a solution
      // IN WATER, and that water is still there: without this the limewater
      // shrank to a smear as carbon dioxide bubbled through (stage 2.3).
      if (sharedProducts.length === 0 && freedVolume > 0 && lookup('water')) {
        const water = contents.get('water');
        const amount = water && typeof water.amount === 'number' ? water.amount + freedVolume : freedVolume;
        contents.set('water', { amount: Math.round(amount * 1000) / 1000, unit: UNIT.ML, mol: null });
      }

      for (const productId of sharedProducts) {
        const existing = contents.get(productId);
        const amount =
          existing && typeof existing.amount === 'number'
            ? Math.round((existing.amount + sharePerProduct) * 1000) / 1000
            : sharePerProduct;
        // A pure liquid's moles follow from its volume (water made by a
        // neutralisation is lost in the water already there); a dissolved
        // product is counted.
        const mol = existing ? addMol(existing.mol, madeMol(productId)) : madeMol(productId);
        contents.set(productId, { amount, unit: UNIT.ML, mol });
      }

      // A precipitate (or gas) whose moles are known is weighed: moles ×
      // molar mass, arithmetic on curated numbers. Without amounts it is
      // recorded as present but not weighed, because guessing a mass would
      // be exactly the kind of invented number section 6 rules out.
      for (const productId of solidProducts) {
        const existing = contents.get(productId);
        const made = madeMol(productId);
        const mol = existing ? addMol(molOf(productId), made) : made;
        const grams = amountForMoles(lookup(productId), mol, UNIT.GRAM);
        contents.set(productId, {
          amount: typeof grams === 'number' && molesFollowAmount(lookup(productId)) ? grams : null,
          unit: UNIT.GRAM,
          mol,
        });
      }

      // A gas the reaction gives off is on the move: it leaves by the mouth,
      // at the pace the rule curates (stage 2.3).
      for (const productId of solidProducts) {
        if (isGas(productId) && contents.has(productId)) {
          freeGases.set(productId, { rate: reaction.effects?.gasRate ?? null });
        }
      }

      const effects = reaction.effects || {};
      const tempDelta = amounts && typeof amounts.tempDeltaC === 'number' ? amounts.tempDeltaC : effects.tempDeltaC;

      if (typeof tempDelta === 'number' && tempDelta !== 0) {
        api.changeTemperatureC(tempDelta);
      }

      // Work out pH from what is now present, then let the rule's curated value
      // override it if it has one. The rule always wins, because a human checked it.
      recalculatePH();
      if (typeof effects.resultPH === 'number') {
        pH = effects.resultPH;
        pHSource = PH_SOURCE.REACTION;
      }

      // ...except when the reaction left a curated strong acid or base in
      // excess, whose pH follows from its moles (decision 2, option b+). The
      // rule's resultPH assumes the reactants ran out together; the excess
      // is the truth when they did not.
      if (amounts) {
        const excessPH = strongExcessPH(api.getContents(), getVolumeMl(), lookup);
        if (typeof excessPH === 'number') {
          pH = excessPH;
          pHSource = PH_SOURCE.CALCULATED;
        }
      }
    },
  };

  return api;
}

export default createContainer;
