/**
 * engine.js — works out what happens when chemicals are combined.
 *
 * WHY THIS FILE EXISTS
 * This is the part of the app that answers one question: "the student has put
 * these substances together — what happens?" It is deliberately the dumbest
 * possible answer to that question. It does not know any chemistry of its own.
 * It only looks things up in reactions.json. If there is no entry, it says so
 * honestly instead of guessing.
 *
 * That rule comes from CLAUDE.md section 6 and it is the most important rule in
 * the project: a confidently wrong result is worse than no result, because this
 * app is used to teach.
 *
 * THREE POSSIBLE ANSWERS, NEVER BLURRED TOGETHER
 *   1. "reaction"     — a rule matched, so run it and report what is observed.
 *   2. "no_reaction"  — a rule exists that says these two genuinely do nothing.
 *                       That is real chemistry and worth teaching.
 *   3. "unknown"      — we have no rule at all. Say so plainly and write the
 *                       combination down so it can be added later.
 *
 * WHAT THIS FILE MUST NEVER DO
 *   - No DOM. No document, no window, no HTML. This folder is pure logic.
 *   - No writing files. If an unknown combination needs saving to disk, this
 *     file just hands it to whoever asked; the Electron main process does the
 *     actual saving. That keeps the engine testable and portable.
 *   - No calculating pH or temperature from scratch. Those numbers are curated
 *     by a human and read straight out of the data files (section 6.6).
 *
 * A NOTE ON "SPECIES" VS "AMOUNTS"
 * This engine works with a plain list of what is present, e.g. ["hcl_1m",
 * "zn_metal"], and answers "what happens". Since stage 2.2 the caller may
 * also pass the moles of each (options.moles, from container.js): then a
 * rule with `coefficients` uses up only its limiting reagent, the excess
 * stays for the cascade, and each step says how much was used and made
 * (amounts.js does the arithmetic). The container still holds the amounts;
 * this file never decides WHAT reacts from them.
 */

import { GONE_MOL, reactionAmounts, scaledTempDelta } from './amounts.js';
import { amountsSummary, describeAmounts } from './amounts-notebook.js';
import { isIndicator } from './indicators.js';
import chemicalData from '../data/chemicals.json' with { type: 'json' };
import reactionData from '../data/reactions.json' with { type: 'json' };
import flameTestData from '../data/flame-tests.json' with { type: 'json' };

/** The three outcomes from CLAUDE.md section 6.2. Never add a fourth. */
export const OUTCOME = {
  REACTION: 'reaction',
  NO_REACTION: 'no_reaction',
  UNKNOWN: 'unknown',
};

/**
 * Exact wording required by CLAUDE.md section 6.2. These are shown to students,
 * so do not reword them without the project owner agreeing.
 */
export const MESSAGES = {
  NO_REACTION: 'No observable change.',
  UNKNOWN: "This combination isn't available in this version of the lab yet.",
};

/** Ordinary room temperature in degrees Celsius, used when nobody says otherwise. */
export const ROOM_TEMPERATURE_C = 25;

/** Safety limit on cascading reactions, from CLAUDE.md section 7. */
export const DEFAULT_MAX_CASCADE = 10;

/**
 * How the notebook introduces the solid a reaction leaves, chosen by a
 * rule's curated effects.solidKind (see describeEffects). A missing kind
 * means a precipitate. The validator rejects any kind not listed here.
 */
export const SOLID_KIND_OPENINGS = {
  precipitate: 'A precipitate formed', // a solid forming out of a solution
  deposit: 'A deposit formed', // metal laid down on a surface: displacement, a cathode, a silver mirror
  coating: 'A coating formed', // a layer growing on a metal: rust, tarnish, a bloom of oxide
  liquid: 'A liquid formed', // a molten metal, or mercury condensing
  smoke: 'A solid formed in the air', // fine solid particles as smoke: ammonium chloride, soot
  solid: 'Left in the vessel', // everything else: residues after heating, polymers, ceramics, slags
};

/**
 * Stops anything handing out the loaded data from accidentally editing it.
 * The data files are the source of truth and should be read-only at runtime.
 */
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

/**
 * Puts a list of substance ids into one canonical form: duplicates removed and
 * sorted alphabetically.
 *
 * This is what makes matching order-independent (CLAUDE.md section 7). Dropping
 * acid into base and dropping base into acid are the same mixture, so both must
 * end up looking identical before we go looking for a rule.
 */
export function normaliseSpecies(ids = []) {
  return [...new Set(ids.filter((id) => typeof id === 'string' && id.length > 0))].sort();
}

/** A single string that stands for one set of substances, e.g. "hcl_1m+naoh_1m". */
export function speciesKey(ids = []) {
  return normaliseSpecies(ids).join('+');
}

/**
 * Checks whether a rule's stated conditions are satisfied right now.
 *
 * CLAUDE.md section 7: "Conditions gate reactions. A rule requiring heat must
 * not fire at room temperature." Returns null when the rule is free to run, or
 * a short reason string when something is holding it back.
 */
function blockingCondition(reaction, state, nameOf = (id) => id) {
  const conditions = reaction.conditions;
  if (!conditions) return null;

  const { requiresHeat, minTempC, maxTempC, catalyst, requiresElectricity } = conditions;

  // A minimum temperature is checked first because it is the more specific test.
  if (typeof minTempC === 'number' && state.tempC < minTempC) {
    return `needs to reach about ${minTempC} °C`;
  }

  // Some reactions are stopped by heat rather than started by it. Diazotisation
  // is the standard example: above about 5 °C the product falls apart faster
  // than it forms, so the ice bath is not a refinement of the method, it IS the
  // method. Modelling that as anything else would teach a student the ice is
  // optional. Checked right after minTempC because the two together describe a
  // temperature WINDOW, and a rule is allowed to carry both.
  if (typeof maxTempC === 'number' && state.tempC > maxTempC) {
    return `needs to be kept below about ${maxTempC} °C`;
  }

  // "Requires heat" with no specific temperature means the student has to
  // actually be heating the container.
  if (requiresHeat === true && typeof minTempC !== 'number' && !state.heating) {
    return 'needs to be heated';
  }

  // Electrolysis. Checked AFTER the temperature tests on purpose: molten
  // sodium chloride needs both, and a student who has not melted it yet
  // should be told to melt it first rather than to switch the power on.
  //
  // This is deliberately NOT modelled as a catalyst. A catalyst speeds up a
  // reaction that would happen anyway; an electric current DRIVES a reaction
  // that otherwise will not go at all. Calling electricity a catalyst would
  // teach a student something plainly wrong, which is what CLAUDE.md
  // section 6 exists to stop.
  if (requiresElectricity === true && !state.electrified) {
    return 'needs an electric current passed through it';
  }

  if (catalyst) {
    const catalystPresent =
      state.species.includes(catalyst) || state.catalysts.includes(catalyst);
    // Naming the catalyst turns a dead end into a next step: "needs a
    // catalyst" leaves a student with nowhere to go, while naming it tells
    // them exactly what to reach for off the shelf. Worded to sit inside
    // resolve()'s "This mixture ___ before anything happens." sentence
    // without reading like a list bolted onto the end of it.
    if (!catalystPresent) return `needs ${nameOf(catalyst)} present as a catalyst`;
  }

  return null;
}

/**
 * Turns the curated "effects" block into one plain-English sentence for the lab
 * notebook (CLAUDE.md section 7: every action produces a notebook entry in plain
 * English).
 *
 * Everything here is read straight from the data file. The engine is only
 * arranging curated facts into a sentence, never inventing an observation.
 *
 * `tempDeltaC`, when given, is the rule's curated temperature change scaled
 * to how much actually reacted (stage 2.2, amounts.js), so the notebook
 * says what the thermometer shows. A change too small to see on a
 * thermometer (under 0.5 °C) is not reported as an observation.
 */
function describeEffects(reaction, colourNameOf = () => null, tempDeltaC = undefined) {
  const effects = reaction.effects || {};
  const delta = typeof tempDeltaC === 'number'
    ? (Math.abs(tempDeltaC) < 0.5 ? 0 : Math.round(tempDeltaC))
    : effects.tempDeltaC;
  const observations = [];

  // A colour change is an observation like any other, and for some reactions it
  // is the ONLY one - the silver mirror aside, a blood-red thiocyanate, a
  // blue-black starch test and a violet biuret test change nothing else at all.
  // Without this the notebook told a student "there was no visible change"
  // about the sharpest colour change in school chemistry.
  //
  // The name is never invented. It is read off whichever curated chemical
  // record carries that exact colour, because UI.md section 5 requires a colour
  // to travel with its name, and section 6 of CLAUDE.md forbids guessing one.
  // If no record names it, we simply say nothing about colour.
  //
  // "Colourless" is deliberately skipped. It is true of most neutralisations
  // and adds nothing to a notebook line; a reaction that leaves the beaker
  // colourless and does nothing else still falls through to the honest
  // "no visible change" sentence at the bottom of this function.
  // Said once, not twice. Most precipitate descriptions already name their own
  // colour ("brick red copper(I) oxide"), and a notebook line reading "The
  // mixture turned brick red. A precipitate formed: brick red copper(I) oxide."
  // is worse than either sentence alone.
  const colourName = effects.colorToHex ? colourNameOf(reaction) : null;
  const alreadySaid =
    colourName && typeof effects.precipitate === 'string'
      ? effects.precipitate.toLowerCase().includes(colourName.toLowerCase())
      : false;

  if (colourName && colourName.toLowerCase() !== 'colourless' && !alreadySaid) {
    observations.push(`The mixture turned ${colourName}.`);
  }

  // A colour DISAPPEARING is an observation too, and for some tests it is the
  // whole result: orange bromine water going colourless with an alkene, the
  // blue fading as zinc takes the copper out of copper sulfate, the iodine
  // vanishing at a titration's end point. "Colourless" is skipped above
  // because it says nothing on its own, so without this the notebook wrote
  // these up without their key observation.
  //
  // Curated, never inferred, for the same reason as `dissolves` below. The
  // engine could notice a coloured reactant going in and a colourless result
  // coming out, and it would be wrong: bleach with acid fits that pattern and
  // its lesson is the chlorine, not a fading colour. Whether a colour going
  // is worth writing down is a judgement about the chemistry, so it lives in
  // reactions.json.
  if (effects.colourFades) {
    observations.push(`The colour faded: ${effects.colourFades}.`);
  }

  // `precipitate` describes whatever solid (or, for a molten metal, liquid)
  // appears, and the UI draws every one of them the same way. But in the
  // notebook "precipitate" is a technical word with one meaning - a solid
  // forming out of a solution - and calling molten sodium, a copper plate or
  // the residue left after heating a "precipitate" teaches the wrong term.
  // So the curated `solidKind` chooses the opening words. It is never
  // inferred: whether copper on a zinc strip is a deposit or a precipitate is
  // a judgement about the chemistry, so it lives in reactions.json. With no
  // solidKind the solid is a precipitate, as most of them are.
  if (effects.precipitate) {
    const opening = SOLID_KIND_OPENINGS[effects.solidKind] || SOLID_KIND_OPENINGS.precipitate;
    observations.push(`${opening}: ${effects.precipitate}.`);
  }

  // The opposite of a precipitate, and just as much an observation. A solid
  // going into solution is the whole result of several reactions here - hot
  // water separating lead chloride from silver chloride, ammonia telling zinc
  // hydroxide from aluminium's, hypo clearing a film - and without this the
  // notebook called them "no visible change" while the beaker went clear.
  //
  // Curated, never inferred. It would be easy to work out that a solid
  // reactant left no solid product and announce a dissolution, and it would be
  // wrong: sulfur burning in oxygen fits that description exactly, and so does
  // sodium skidding about on water. Whether the disappearance of a solid is
  // the thing worth writing down is a judgement about the chemistry, so it
  // lives in reactions.json like every other observation.
  if (effects.dissolves) {
    observations.push(`The solid dissolved: ${effects.dissolves}.`);
  }

  if (effects.gas) {
    observations.push(
      effects.bubbles
        ? `Bubbles of ${effects.gas} gas were given off.`
        : `${effects.gas.charAt(0).toUpperCase()}${effects.gas.slice(1)} gas was given off.`
    );
  } else if (effects.bubbles) {
    observations.push('Bubbles were given off.');
  }

  if (effects.smoke) observations.push('A cloud of smoke or vapour appeared.');

  if (typeof delta === 'number' && delta !== 0) {
    observations.push(
      delta > 0
        ? `The mixture warmed by about ${delta} °C.`
        : `The mixture cooled by about ${Math.abs(delta)} °C.`
    );
  }

  if (observations.length === 0) {
    observations.push('There was no visible change, but a reaction did take place.');
  }

  return `${reaction.equation ? `${reaction.equation}. ` : ''}${observations.join(' ')}`;
}

/**
 * Builds an engine.
 *
 * Pass your own data in to test it against made-up chemicals; leave the
 * arguments out and it uses the real data files.
 *
 * @param {object}   [options]
 * @param {Array}    [options.chemicals]   chemical records
 * @param {Array}    [options.reactions]   reaction rules
 * @param {number}   [options.maxCascade]  hard cap on chained reactions
 * @param {Function} [options.onUnknownCombination] called when a combination has
 *   no rule at all. This is how the unknown-pair log from CLAUDE.md section 6.3
 *   gets written without this file touching the filesystem itself.
 */
export function createEngine({
  chemicals = chemicalData,
  reactions = reactionData,
  maxCascade = DEFAULT_MAX_CASCADE,
  onUnknownCombination = null,
} = {}) {
  deepFreeze(chemicals);
  deepFreeze(reactions);

  const chemicalsById = new Map(chemicals.map((chemical) => [chemical.id, chemical]));

  // A reagent of unknown concentration (stage 2.2.5): a titration's
  // sodium hydroxide. Its record lists the concentrations it may be
  // (`unknownConcentrationM`, curated); one is chosen for each run, and the
  // record handed out carries it as `concentrationM`, so the moles in every
  // vessel follow from it. Nothing else about the chemical changes.
  const hiddenConcentration = new Map(); // id -> the merged record
  const chemicalOf = (id) => hiddenConcentration.get(id) || chemicalsById.get(id) || null;

  function setUnknownConcentration(id, concentrationM) {
    const chemical = chemicalsById.get(id);
    const choices = chemical?.unknownConcentrationM;
    if (!Array.isArray(choices) || !choices.includes(concentrationM)) {
      throw new Error(`setUnknownConcentration: ${concentrationM} M is not one of ${id}'s curated concentrations`);
    }
    hiddenConcentration.set(id, deepFreeze({ ...chemical, concentrationM }));
  }
  const reactionsById = new Map(reactions.map((reaction) => [reaction.id, reaction]));

  // Every rule's reactant list, pre-sorted once so we never re-sort during lookup.
  const rules = reactions.map((reaction) => ({
    reaction,
    reactants: normaliseSpecies(reaction.reactants),
  }));

  // Every colour any curated chemical is known by, indexed by its hex value.
  // This is how describeEffects turns a rule's colorToHex into words WITHOUT
  // inventing a name: the name has to already exist in chemicals.json against
  // that exact colour, or the notebook stays silent about colour.
  const colourNamesByHex = new Map();
  for (const chemical of chemicals) {
    if (!chemical.colorHex || !chemical.colorName) continue;
    const hex = chemical.colorHex.toUpperCase();
    if (!colourNamesByHex.has(hex)) colourNamesByHex.set(hex, chemical.colorName);
  }

  /**
   * The name for the colour a rule says the vessel ends up.
   *
   * A rule's own products are asked first, because they are what the vessel
   * actually now holds - the brick red belongs to the copper(I) oxide that was
   * just made. Only if none of them carries that colour do we fall back to any
   * other chemical known by the same hex, which covers the handful of rules
   * whose colour comes from something they consumed rather than produced.
   */
  function colourNameFor(reaction) {
    const hex = reaction.effects?.colorToHex;
    if (!hex) return null;
    const wanted = hex.toUpperCase();

    for (const id of reaction.products || []) {
      const product = chemicalOf(id);
      if (product?.colorHex?.toUpperCase() === wanted && product.colorName) {
        return product.colorName;
      }
    }

    return colourNamesByHex.get(wanted) || null;
  }

  /**
   * The species sets our own rules describe as finished outcomes.
   *
   * When a rule says "Zn + CuSO4 gives ZnSO4 + Cu", the data is asserting
   * that zinc sulfate and copper sitting together IS the end of the story.
   * So if a student stirs the vessel afterwards and we look those two up
   * again, the honest answer is "No observable change" - not "this
   * combination isn't available in this version of the lab yet", which
   * would be telling them our data is missing something it plainly is not.
   *
   * This is not the engine inventing chemistry (section 6.1). The answer
   * comes straight out of reactions.json's own products field; nothing is
   * guessed or approximated. It only ever applies when no rule matched, so
   * a genuine follow-on reaction always still wins - findRule runs first.
   *
   * It also keeps the unknown-combination roadmap (section 6.3) honest.
   * That log is meant to show what students TRIED that we cannot handle;
   * the aftermath of a reaction the app itself produced was never a thing
   * the student tried, and logging it buries the real gaps in noise.
   */
  const settledOutcomes = new Set();
  for (const reaction of reactions) {
    const products = Array.isArray(reaction.products) ? reaction.products : [];
    if (products.length === 0) continue;

    if (products.length > 1) settledOutcomes.add(speciesKey(products));

    // A catalyst is still sitting in the vessel when the reaction finishes -
    // that is the whole point of it. So "the products, plus the catalyst
    // that made them" is just as settled an outcome as the products alone,
    // and has to be recognised as one. Without this, the Contact process
    // ends holding sulfur trioxide and vanadium(V) oxide and the app calls
    // its own finished reaction an unsupported combination.
    const catalyst = reaction.conditions?.catalyst;
    if (catalyst) settledOutcomes.add(speciesKey([...products, catalyst]));
  }

  /*
   * A finished reaction with its own excess (stage 2.2). Once amounts are
   * counted, a reaction can leave some of a reactant behind: acid left over
   * after the marble has gone. A vessel holding a rule's products plus some
   * of that rule's own reactants is the same finished outcome, and stirring
   * it must not be called "not available yet".
   *
   * Only rules with `coefficients` count, because only they can leave an
   * excess. Curating a rule's coefficients therefore also says: what is
   * left of either reactant does nothing further with the products, unless
   * another rule says it does - and any rule that does is found first.
   * Several finished reactions in one vessel (silver and lead both
   * precipitated by excess acid) settle together.
   */
  const excessSettlers = reactions
    .filter((reaction) => !reaction.noReaction && reaction.coefficients && (reaction.products || []).length > 0)
    .map((reaction) => ({
      products: reaction.products,
      allowed: new Set([
        ...reaction.products,
        ...reaction.reactants,
        ...(reaction.conditions?.catalyst ? [reaction.conditions.catalyst] : []),
      ]),
    }));

  function isSettled(species) {
    if (settledOutcomes.has(speciesKey(species))) return true;
    const present = new Set(species);
    const finished = excessSettlers.filter(({ products }) => products.every((id) => present.has(id)));
    if (finished.length === 0) return false;
    return species.every((id) => finished.some(({ allowed }) => allowed.has(id)));
  }

  // Combinations students tried that we have no data for. This is the content
  // roadmap described in CLAUDE.md section 6.3.
  const unknownCombinations = new Map();

  function recordUnknown(species) {
    const key = speciesKey(species);
    const existing = unknownCombinations.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      const entry = { key, species: normaliseSpecies(species), count: 1 };
      unknownCombinations.set(key, entry);
      if (typeof onUnknownCombination === 'function') onUnknownCombination(entry);
    }
  }

  /**
   * Finds the rule that applies to what is currently in the container.
   *
   * A rule matches when everything it needs is present. The container is allowed
   * to hold extra substances that the rule does not mention — that is what makes
   * cascading possible, because after one reaction runs the leftovers are still
   * sitting there alongside the new products.
   *
   * When more than one rule could apply, the one needing the most substances
   * wins, because it is the more specific description of what is in the vessel.
   */
  /** A catalyst's readable name for the "you still need this" message. */
  const catalystName = (id) => chemicalOf(id)?.name || id;

  function findRule(species, state) {
    const present = new Set(species);

    // A rule that only happens once something else has gone (stage 2.3):
    // excess carbon dioxide dissolves the calcium carbonate only after the
    // calcium hydroxide is used up. Curated as conditions.onlyWhenAbsent,
    // never worked out - the lab cannot know which of two reactions goes
    // first unless a source says so.
    const blockedByPresence = (reaction) =>
      (reaction.conditions?.onlyWhenAbsent || []).some((id) => present.has(id));

    // A rule about a gas BUBBLED THROUGH a liquid (stage 2.3): it runs only
    // on gas arriving down a delivery tube. Carbon dioxide made in a flask
    // of marble and acid bubbles away; it does not stay to dissolve the
    // marble, as carbon dioxide bubbled on and on through milky limewater
    // dissolves the calcium carbonate there. Curated, never inferred.
    const bubbledIn = new Set(state?.bubbledIn || []);
    const notBubbled = (reaction) =>
      reaction.conditions?.bubbledThrough === true
      && !reaction.reactants.filter((id) => chemicalOf(id)?.state === 'gas').every((id) => bubbledIn.has(id));

    const candidates = rules
      .filter(({ reactants, reaction }) => reactants.length > 0 && reactants.every((id) => present.has(id)) && !blockedByPresence(reaction) && !notBubbled(reaction))
      .sort(
        (a, b) =>
          b.reactants.length - a.reactants.length ||
          String(a.reaction.id).localeCompare(String(b.reaction.id))
      );

    if (candidates.length === 0) return { rule: null, blocked: null };

    // A rule "accounts for" the vessel when every substance in it is one the
    // rule names - its reactants, or its catalyst, which is meant to sit in
    // the vessel without being used up.
    const accountsForAll = ({ reactants, reaction }) => {
      const accounted = new Set(reactants);
      if (reaction.conditions?.catalyst) accounted.add(reaction.conditions.catalyst);
      return [...present].every((id) => accounted.has(id));
    };

    // Prefer a rule that can actually run.
    //
    // A "nothing happens" rule only settles the matter when it accounts for
    // EVERYTHING in the vessel (Phase 10.3 review). "Sodium chloride and
    // potassium iodide do nothing" says nothing about lead(II) nitrate added
    // to the same beaker. Before this, that rule won - its id sorts first
    // alphabetically - and the lab wrote "No observable change" while yellow
    // lead(II) iodide should have been precipitating: a confidently wrong
    // result, which section 6 ranks worse than none. So a partial "nothing
    // happens" rule is passed over, any real reaction among the substances
    // runs, and if nothing explains the rest it is an honest gap (6.2).
    for (const candidate of candidates) {
      if (candidate.reaction.noReaction === true) {
        if (accountsForAll(candidate)) return { rule: candidate, blocked: null };
        continue;
      }
      if (!blockingCondition(candidate.reaction, state, catalystName)) return { rule: candidate, blocked: null };
    }

    // Every candidate is held back by a condition. We only say WHICH condition
    // if the rule accounts for everything in the vessel.
    //
    // Otherwise we would be answering about the wrong thing. Copper(II)
    // sulfate on its own has an electrolysis rule, so a vessel holding copper
    // sulfate AND phenolphthalein would otherwise be told it "needs an
    // electric current" - which quietly implies we know what phenolphthalein
    // does with copper sulfate. We do not, and section 6.2 says to say so.
    // An unexplained extra substance makes this an honest gap, not a
    // condition that has not been met yet.
    // A rule accounts for its reactants AND its catalyst: the catalyst is
    // named by the rule and is meant to be sitting in the vessel without
    // being consumed, so finding it there is the rule working as intended,
    // not an unexplained extra. Without this, potassium chlorate with its
    // manganese(IV) oxide already added would be called an unknown
    // combination instead of being told it still needs heating.
    const explains = candidates.find(
      (candidate) => candidate.reaction.noReaction !== true && accountsForAll(candidate)
    );
    if (!explains) return { rule: null, blocked: null };

    return {
      rule: null,
      blocked: { rule: explains, reason: blockingCondition(explains.reaction, state, catalystName) },
    };
  }

  /** Normalises the optional bench conditions the caller passes in. */
  function readState(species, options = {}) {
    return {
      species,
      tempC: typeof options.tempC === 'number' ? options.tempC : ROOM_TEMPERATURE_C,
      heating: options.heating === true,
      electrified: options.electrified === true,
      catalysts: Array.isArray(options.catalysts) ? options.catalysts : [],
    };
  }

  /**
   * Works out the single next thing that happens, without chaining.
   *
   * Set `options.log` to false to look ahead without adding anything to the
   * unknown-combination log — used internally while cascading, so that the
   * natural end of a cascade is not mistaken for a gap in our data.
   */
  function resolve(speciesIds, options = {}) {
    const species = normaliseSpecies(speciesIds);
    // An indicator takes no part in any reaction (indicators.js): a few
    // drops change nothing in the flask. It is looked past here and stays
    // in the vessel whatever happens.
    const active = species.filter((id) => !isIndicator(chemicalOf(id)));
    const state = readState(active, options);
    const shouldLog = options.log !== false;

    const base = {
      species,
      reaction: null,
      effects: null,
      blockedBy: null,
    };

    // An empty vessel has nothing to look up.
    if (active.length === 0) {
      return { ...base, outcome: OUTCOME.NO_REACTION, message: MESSAGES.NO_REACTION };
    }

    const { rule, blocked } = findRule(active, { ...state, bubbledIn: options.bubbledIn || [] });

    // A rule exists but a condition is holding it back. We do have data for this
    // mixture, so this is not an "unknown" and must not go in the roadmap log.
    if (!rule && blocked) {
      return {
        ...base,
        outcome: OUTCOME.NO_REACTION,
        message: `${MESSAGES.NO_REACTION} This mixture ${blocked.reason} before anything happens.`,
        reaction: blocked.rule.reaction,
        blockedBy: blocked.reason,
      };
    }

    if (!rule) {
      // One lone substance sitting in a vessel is not a gap in our data, it is
      // just a substance sitting in a vessel. (A rule with a single reactant,
      // such as a decomposition on heating, is still allowed to match above.)
      if (active.length < 2) {
        return { ...base, outcome: OUTCOME.NO_REACTION, message: MESSAGES.NO_REACTION };
      }

      // What is left in the vessel after one of our own reactions finished.
      // We already said what that reaction does; there is nothing missing
      // here to report. See settledOutcomes above.
      if (isSettled(active)) {
        return { ...base, outcome: OUTCOME.NO_REACTION, message: MESSAGES.NO_REACTION, settled: true };
      }

      // Nothing in the data files covers this combination at all.
      if (shouldLog) recordUnknown(active);
      return { ...base, outcome: OUTCOME.UNKNOWN, message: MESSAGES.UNKNOWN };
    }

    // A rule that deliberately says "these two do nothing". Real chemistry.
    if (rule.reaction.noReaction === true) {
      return {
        ...base,
        outcome: OUTCOME.NO_REACTION,
        message: MESSAGES.NO_REACTION,
        reaction: rule.reaction,
      };
    }

    // A real reaction. Remove what was used up, add what was made.
    const products = Array.isArray(rule.reaction.products) ? rule.reaction.products : [];

    // With amounts (stage 2.2): only the limiting reagent runs out, and the
    // excess stays for the cascade to look at again. Without - no
    // coefficients, or nothing of known amount - everything is used up, as
    // it always was.
    const moles = options.moles && typeof options.moles === 'object' ? options.moles : {};
    const molesOf = (id) => (typeof moles[id] === 'number' ? moles[id] : null);
    const amounts = reactionAmounts(rule.reaction, molesOf);

    let leftovers;
    let molesAfter;
    if (amounts) {
      molesAfter = { ...moles };
      leftovers = species.filter((id) => {
        if (!rule.reactants.includes(id)) return true;
        const used = amounts.consumed[id];
        if (typeof used !== 'number') return true; // plenty: never used up
        molesAfter[id] = molesOf(id) - used;
        if (molesAfter[id] < GONE_MOL) {
          delete molesAfter[id];
          return false;
        }
        return true;
      });
      for (const id of products) {
        const made = amounts.made[id];
        const before = molesAfter[id];
        if (before === undefined) molesAfter[id] = made;
        else molesAfter[id] = typeof before === 'number' && typeof made === 'number' ? before + made : null;
      }
    } else {
      leftovers = species.filter((id) => !rule.reactants.includes(id));
      molesAfter = { ...moles };
      for (const id of rule.reactants) delete molesAfter[id];
      for (const id of products) molesAfter[id] = null;
    }

    const tempDeltaC = amounts
      ? scaledTempDelta(rule.reaction, amounts.extent, options.volumeMl, chemicalOf)
      : undefined;

    return {
      outcome: OUTCOME.REACTION,
      // With amounts the notebook reports the scaled warming, so it never
      // disagrees with the thermometer.
      message: describeEffects(rule.reaction, colourNameFor, tempDeltaC),
      reaction: rule.reaction,
      effects: rule.reaction.effects || null,
      species: normaliseSpecies([...leftovers, ...products]),
      blockedBy: null,
      amounts: amounts ? { ...amounts, tempDeltaC } : null,
      moles: molesAfter,
    };
  }

  /**
   * Runs a reaction and then keeps checking whether the new contents can react
   * again, as required by CLAUDE.md section 7.
   *
   * The loop is hard-capped so a badly written pair of rules that feed each
   * other can never hang the app. If the cap is hit, `capReached` comes back
   * true — that is a signal the data files need looking at, not a normal result.
   */
  function react(speciesIds, options = {}) {
    const startingSpecies = normaliseSpecies(speciesIds);
    const cap = Number.isInteger(options.maxCascade) ? options.maxCascade : maxCascade;

    let species = startingSpecies;
    let moles = options.moles && typeof options.moles === 'object' ? options.moles : {};
    let tempC = typeof options.tempC === 'number' ? options.tempC : ROOM_TEMPERATURE_C;
    const steps = [];
    let capReached = false;
    let last = null;

    for (let iteration = 0; ; iteration += 1) {
      if (iteration >= cap) {
        capReached = true;
        break;
      }

      // Only the very first look-up counts towards the unknown-combination log.
      // Later ones are just the cascade running out of things to do.
      const step = resolve(species, { ...options, tempC, moles, log: iteration === 0 });
      last = step;

      if (step.outcome !== OUTCOME.REACTION) break;

      steps.push(step);
      species = step.species;
      // What is left, for the next look-up: an excess can react again.
      moles = step.moles;

      // Apply the curated temperature change so that any follow-on rule with a
      // temperature condition is judged against the new, hotter mixture -
      // scaled to how much reacted, where amounts are known (amounts.js).
      let delta = step.effects && typeof step.effects.tempDeltaC === 'number'
        ? step.effects.tempDeltaC
        : 0;
      if (step.amounts && typeof step.amounts.tempDeltaC === 'number') delta = step.amounts.tempDeltaC;
      tempC += delta;
    }

    // The overall outcome is "a reaction happened" if anything at all happened.
    // Otherwise it is whatever the single look-up concluded.
    const outcome = steps.length > 0 ? OUTCOME.REACTION : last ? last.outcome : OUTCOME.NO_REACTION;
    // What ran out and what was left over (stage 2.2.4), said once for the
    // whole cascade, after what was seen.
    const amounts = amountsSummary(steps, species, moles);
    const amountsSentence = describeAmounts(amounts, chemicalOf);

    const message =
      steps.length > 0
        ? [...steps.map((step) => step.message), amountsSentence].filter(Boolean).join(' ')
        : last
          ? last.message
          : MESSAGES.NO_REACTION;

    return {
      outcome,
      message,
      steps,
      species,
      startingSpecies,
      tempC,
      capReached,
      finalStep: last,
      // { usedUp, leftOver } when any step counted amounts, else null.
      amounts,
    };
  }

  return {
    resolve,
    react,

    /** Look up one chemical record. Returns null rather than throwing. */
    getChemical: chemicalOf,

    /**
     * Chooses the concentration a reagent of unknown concentration has for
     * this run. Only one of its own curated `unknownConcentrationM` values
     * is accepted - anything else would be inventing a reagent.
     */
    setUnknownConcentration,

    /** The concentration chosen for this run, or null before one is. */
    getUnknownConcentration: (id) => hiddenConcentration.get(id)?.concentrationM ?? null,

    /**
     * Picks a concentration for every reagent of unknown concentration, at
     * random from its curated list. Called when the app opens and again
     * when a guided run starts. `random` is for tests.
     */
    pickUnknownConcentrations(random = Math.random) {
      const picked = {};
      for (const chemical of chemicals) {
        const choices = chemical.unknownConcentrationM;
        if (!Array.isArray(choices) || choices.length === 0) continue;
        const choice = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))];
        setUnknownConcentration(chemical.id, choice);
        picked[chemical.id] = choice;
      }
      return picked;
    },

    /** Look up one reaction rule by its id. */
    getReaction: (id) => reactionsById.get(id) || null,

    /**
     * What a student SEES when a rule runs, in the notebook's own words
     * (stage 2.9.1, the practical exam's observation choices). The same
     * sentences describeEffects writes, from the same curated effects, with
     * the equation and the temperature left out: a temperature change is
     * measured with a thermometer, not seen. Read-only; null for a rule
     * that does not exist or that says nothing happens.
     */
    observationFor(id) {
      const reaction = reactionsById.get(id);
      if (!reaction || reaction.noReaction) return null;
      return describeEffects({ ...reaction, equation: null }, colourNameFor, 0);
    },

    /**
     * Look up the curated flame colour for one element, for the flame test
     * wire in tools.js. Returns null for anything with no curated entry -
     * most cations give no flame colour at all, and inventing one would be
     * exactly the guessing section 6.1 forbids.
     */
    getFlameTest: (element) => flameTestData[element] || null,

    /** Everything currently loaded, products included. */
    getAllChemicals: () => chemicals,

    /**
     * Only the reagents a student can actually pick up, for the shelf.
     *
     * chemicals.json also holds the substances that reactions PRODUCE - a
     * precipitate, a gas, a salt left in solution. Those need full records so
     * the vessel knows a precipitate is a solid and the tools can read it,
     * but they are not things you take off a bottle rack. They are marked
     * "onShelf": false and filtered out here.
     */
    getShelfChemicals: () => chemicals.filter((chemical) => chemical.onShelf !== false),

    getAllReactions: () => reactions,

    /**
     * The combinations students tried that we have no data for, most-tried
     * first. Whoever owns the filesystem writes this out; see section 6.3.
     */
    getUnknownCombinations: () =>
      [...unknownCombinations.values()].sort((a, b) => b.count - a.count),

    clearUnknownCombinations: () => unknownCombinations.clear(),
  };
}

/** A ready-made engine using the real data files, for the app to import. */
export const engine = createEngine();

export default engine;
