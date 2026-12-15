/**
 * validate-content.mjs — checks every content file against the schemas
 * CLAUDE.md section 5 defines, without needing Electron or the test runner.
 *
 * WHY THIS EXISTS
 * The unit tests (tests/*.test.js) already guard the engine's behaviour, and
 * a few of them touch real content in passing. This script is narrower and
 * faster: it is only about the DATA — does every entry in chemicals.json,
 * reactions.json and experiments.json carry the fields CLAUDE.md requires,
 * and do the ids they reference actually resolve. It is meant to be run by
 * hand after every content batch, the way `npm test` is run after every code
 * change: cheap, immediate, and specific about what it found wrong.
 *
 * THE CHEMISTRY CHECKS (BUILD_PHASE_2.md stage 2.1.2)
 * Beyond "is the field there", it checks the things a machine CAN check:
 *   - every equation balances, atoms and charge (scripts/lib/equation-balance.mjs)
 *   - every colour's hex looks like its name (scripts/lib/colour-check.mjs)
 *   - every hazard word maps to GHS pictograms (src/data/ghs-hazards.json)
 *   - every pH is on the 0–14 scale
 *   - every level tag is matric, fsc or bs
 *
 * ERRORS AND WARNINGS
 * An ERROR is something wrong: an equation that does not balance, a
 * "blue" painted red. The build fails on errors (CI runs this script).
 * A WARNING is something a person should look at but that may be fine:
 * an equation written in words that cannot be counted, a "pale" colour
 * that is darker than most. Warnings are listed but do not fail the build.
 *
 * WHAT IT DELIBERATELY DOES NOT DO
 * It does not judge whether an explanation is scientifically correct, only
 * whether one exists. CLAUDE.md section 6.5 puts that judgement on a human
 * reading against a textbook — no script can do that part.
 *
 * Run it with:  npm run validate
 * Exits 1 if it found any error, 0 otherwise (warnings alone exit 0).
 */

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { checkEquation, equationTerms, plainFormula } from './lib/equation-balance.mjs';
import { checkColourName } from './lib/colour-check.mjs';
import { SOLID_KIND_OPENINGS } from '../src/core/engine.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(SCRIPT_DIR, '..');
const DATA_DIR = path.join(ROOT, 'src', 'data');

/** Reads and parses a JSON file, reporting a clear problem instead of a raw
 *  stack trace if it is missing, empty, or malformed. */
function readJson(filename, { required = true } = {}) {
  const filePath = path.join(DATA_DIR, filename);
  if (!existsSync(filePath)) {
    if (required) problems.push(`${filename}: file does not exist`);
    return null;
  }
  const text = readFileSync(filePath, 'utf8');
  if (text.trim().length === 0) {
    problems.push(`${filename}: file is empty (not valid JSON)`);
    return null;
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    problems.push(`${filename}: does not parse as JSON — ${err.message}`);
    return null;
  }
}

const problems = [];
// Kept separate from `problems` because these are exactly the three things
// the review asked this script to call out by name; everything else is
// broader schema/reference checking bundled in alongside them.
const missingSource = [];
const missingColourName = [];
const missingExplanation = [];

// The 2.1.2 chemistry checks, each kept in its own list so the report can
// say which kind of problem it is. `warnings` never fails the build.
const unbalanced = [];
const colourErrors = [];
const hazardErrors = [];
const pHErrors = [];
const levelErrors = [];
const warnings = [];

const LEVELS = new Set(['matric', 'fsc', 'bs']);

const MIN_SOURCE_LENGTH = 10; // "textbook, ch. 3" is about this long; "x" is not a source

// What a `sources` entry on a reaction may say it confirms - see checkSources.
const SOURCE_COVERS = new Set([
  'products', 'equation', 'conditions', 'colour', 'precipitate', 'gas',
  'temperature', 'pH', 'hazard', 'explanation', 'noReaction', 'gasRate',
]);

// What a viva question's source may say it confirms (stage 2.9.2).
const VIVA_SOURCE_COVERS = new Set(['viva']);

// How fast a gas comes off, for the bench's bubbles (BUILD_UI.md UI.5,
// owner approved 2026-11-20). Curated, never inferred - a formula says
// nothing about whether a metal fizzes or barely bubbles.
const GAS_RATES = new Set(['slow', 'steady', 'vigorous']);
// Rules whose gasRate is null: no rate on record. Listed so they stay in
// sight until a source can be found (batch.md §17).
const nullGasRate = [];

// What a `sources` entry on a CHEMICAL may say it confirms: so far, the
// three appearance fields of BUILD_UI.md stage UI.3.
const CHEMICAL_SOURCE_COVERS = new Set([
  'clarity', 'form', 'texture', 'boilingPoint', 'meltingPoint', 'fumes', 'storage',
  // Stage 2.2's amounts (docs/STAGE_2_2_SCHEMA.md).
  'concentration', 'acidBase',
  // Stage 2.2.5: an indicator's colour bands, and a curated pH.
  'indicator', 'pH',
  // Stage 2.3.3: how a gas is collected in a gas jar.
  'collection',
  // Stage 2.4.1: what a solution leaves when its water goes, and how much
  // of a solid dissolves at each temperature.
  'crystallisesAs', 'solubilityCurve',
]);

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/* ------------------------------------------------------------------ *
 * chemicals.json — CLAUDE.md section 5's chemical schema
 * ------------------------------------------------------------------ */

const chemicals = readJson('chemicals.json') ?? [];
const chemicalsById = new Map();

{
  const REQUIRED_FIELDS = [
    'id', 'name', 'formula', 'state', 'colorHex', 'colorName',
    'solubility', 'conductivity', 'hazards', 'levels', 'structure',
    'description', 'source',
  ];
  const HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;
  const seenIds = new Set();

  for (const chemical of chemicals) {
    const id = chemical.id || '(no id)';

    if (seenIds.has(id)) problems.push(`chemicals.json: duplicate id ${id}`);
    seenIds.add(id);
    chemicalsById.set(id, chemical);

    for (const field of REQUIRED_FIELDS) {
      if (chemical[field] === undefined || chemical[field] === null) {
        problems.push(`${id}: missing required field "${field}"`);
      }
    }

    if (!nonEmptyString(chemical.source)) {
      missingSource.push(id);
    } else if (chemical.source.trim().length < MIN_SOURCE_LENGTH) {
      problems.push(`${id}: source is too short to be a real citation ("${chemical.source}")`);
    }

    if (!nonEmptyString(chemical.colorName)) {
      missingColourName.push(id);
    }

    if (!nonEmptyString(chemical.description)) {
      missingExplanation.push(id);
    }

    if (chemical.colorHex && !HEX_PATTERN.test(chemical.colorHex)) {
      problems.push(`${id}: colorHex "${chemical.colorHex}" is not a 6-digit hex colour`);
    }

    if (typeof chemical.onShelf !== 'boolean') {
      problems.push(`${id}: onShelf must be true or false`);
    }

    if (!Array.isArray(chemical.levels) || chemical.levels.length === 0) {
      problems.push(`${id}: levels must be a non-empty array`);
    }

    if (chemical.structure) {
      const structurePath = path.join(DATA_DIR, chemical.structure);
      if (!existsSync(structurePath)) {
        problems.push(`${id}: structure file missing (${chemical.structure})`);
      }
    }
  }
}

/* ------------------------------------------------------------------ *
 * reactions.json — CLAUDE.md section 5's reaction schema, including the
 * noReaction and electrolysis variants
 * ------------------------------------------------------------------ */

const reactions = readJson('reactions.json') ?? [];

{
  const seenIds = new Set();

  for (const reaction of reactions) {
    const id = reaction.id || '(no id)';

    if (seenIds.has(id)) problems.push(`reactions.json: duplicate id ${id}`);
    seenIds.add(id);

    if (!nonEmptyString(reaction.source)) {
      missingSource.push(id);
    } else if (reaction.source.trim().length < MIN_SOURCE_LENGTH) {
      problems.push(`${id}: source is too short to be a real citation ("${reaction.source}")`);
    }

    if (!nonEmptyString(reaction.explanation)) {
      missingExplanation.push(id);
    }

    if (!Array.isArray(reaction.reactants) || reaction.reactants.length === 0) {
      problems.push(`${id}: reactants must be a non-empty array`);
    }
    if (!Array.isArray(reaction.levels) || reaction.levels.length === 0) {
      problems.push(`${id}: levels must be a non-empty array`);
    }

    for (const reactantId of reaction.reactants || []) {
      if (!chemicalsById.has(reactantId)) problems.push(`${id}: unknown reactant "${reactantId}"`);
    }
    for (const productId of reaction.products || []) {
      if (!chemicalsById.has(productId)) problems.push(`${id}: unknown product "${productId}"`);
    }
    const catalyst = reaction.conditions?.catalyst;
    if (catalyst && !chemicalsById.has(catalyst)) {
      problems.push(`${id}: unknown catalyst "${catalyst}"`);
    }

    // Stage 2.3: a rule held back while something else is still there, and
    // a rule about a gas bubbled through a liquid.
    const absent = reaction.conditions?.onlyWhenAbsent;
    if (absent !== undefined) {
      if (!Array.isArray(absent) || absent.length === 0) {
        problems.push(`${id}: conditions.onlyWhenAbsent must be a list of chemical ids`);
      } else {
        for (const absentId of absent) {
          if (!chemicalsById.has(absentId)) problems.push(`${id}: onlyWhenAbsent names unknown chemical "${absentId}"`);
          if ((reaction.reactants || []).includes(absentId)) problems.push(`${id}: onlyWhenAbsent names one of its own reactants, "${absentId}"`);
        }
      }
    }
    const bubbled = reaction.conditions?.bubbledThrough;
    if (bubbled !== undefined) {
      if (bubbled !== true) problems.push(`${id}: conditions.bubbledThrough is either true or left out`);
      const gasReactants = (reaction.reactants || []).filter((r) => chemicalsById.get(r)?.state === 'gas');
      if (gasReactants.length === 0) problems.push(`${id}: bubbledThrough needs a gas among the reactants`);
    }

    // The two shapes CLAUDE.md section 6.2 draws a hard line between.
    if (reaction.noReaction === true) {
      if (reaction.products) problems.push(`${id}: a noReaction rule should not carry products`);
    } else {
      if (!Array.isArray(reaction.products) || reaction.products.length === 0) {
        problems.push(`${id}: reaction must have products (or be marked noReaction)`);
      }
      if (!nonEmptyString(reaction.equation)) problems.push(`${id}: missing equation`);
      if (!reaction.effects) problems.push(`${id}: missing effects block`);
    }

    // A colour is never shown without its name (UI.md section 5) - the
    // engine reads the name straight off whichever chemical record carries
    // that exact colorHex, so a colorToHex nothing is named by would leave
    // the notebook silently unable to report the very change the rule
    // exists to show.
    const colourHex = reaction.effects?.colorToHex;
    if (colourHex) {
      const named = chemicals.some(
        (chemical) => (chemical.colorHex || '').toUpperCase() === colourHex.toUpperCase() && chemical.colorName
      );
      if (!named) problems.push(`${id}: effects.colorToHex "${colourHex}" is not named by any chemical's colorHex`);
    }

    // solidKind picks the notebook's opening words for the solid a rule
    // leaves ("A deposit formed", "Left in the vessel"). It means nothing
    // without a solid to introduce, and a misspelt kind would quietly fall
    // back to calling the solid a precipitate.
    const solidKind = reaction.effects?.solidKind;
    if (solidKind !== undefined) {
      if (!Object.hasOwn(SOLID_KIND_OPENINGS, solidKind)) {
        problems.push(`${id}: effects.solidKind "${solidKind}" is not one of ${Object.keys(SOLID_KIND_OPENINGS).join(', ')}`);
      }
      if (!reaction.effects.precipitate) {
        problems.push(`${id}: effects.solidKind is set but there is no effects.precipitate for it to describe`);
      }
    }

    // gasRate: slow, steady or vigorous, only where bubbles of a gas are
    // drawn (BUILD_UI.md UI.5.1).
    const gasRate = reaction.effects?.gasRate;
    const bubblesOfGas = reaction.effects?.bubbles === true && nonEmptyString(reaction.effects?.gas);
    if (gasRate !== undefined) {
      // null means no rate is on record - no page that could be opened gives
      // one (owner approved 2026-11-20). The bench draws it at the middle pace.
      if (gasRate === null) {
        if (bubblesOfGas) nullGasRate.push(id);
        else problems.push(`${id}: effects.gasRate is only for rules with bubbles of a gas (effects.bubbles and effects.gas)`);
      } else if (!GAS_RATES.has(gasRate)) {
        problems.push(`${id}: effects.gasRate "${gasRate}" is not one of ${[...GAS_RATES].join(', ')}, or null`);
      } else if (!bubblesOfGas) {
        problems.push(`${id}: effects.gasRate is only for rules with bubbles of a gas (effects.bubbles and effects.gas)`);
      }
    } else if (bubblesOfGas) {
      // Every rule with bubbles of a gas has one since the batches finished
      // (batch.md §17), so a missing one fails the build - null if no
      // source gives a rate.
      problems.push(`${id}: rules with bubbles of a gas need an effects.gasRate (slow, steady, vigorous, or null if no rate is on record)`);
    }

    // colourFades is written into the notebook after "The colour faded:",
    // so it has to be words, and short enough to read as one clause.
    const colourFades = reaction.effects?.colourFades;
    if (colourFades !== undefined && (!nonEmptyString(colourFades) || colourFades.length > 200)) {
      problems.push(`${id}: effects.colourFades must be a short description, up to 200 characters`);
    }

    if (reaction.hazard && !nonEmptyString(reaction.hazard.whatToDoInstead)) {
      problems.push(`${id}: hazard block has no whatToDoInstead`);
    }

    if (reaction.electrodes) {
      for (const side of ['cathode', 'anode']) {
        const electrode = reaction.electrodes[side];
        if (!electrode) {
          problems.push(`${id}: electrodes block is missing "${side}"`);
          continue;
        }
        if (!(reaction.products || []).includes(electrode.product)) {
          problems.push(`${id}: ${side}.product "${electrode.product}" is not one of the rule's own products`);
        }
      }
    }

    if ('sources' in reaction) checkSources(id, reaction.sources);
    if ('layers' in reaction) checkLayers(id, reaction);
  }
}

/* ------------------------------------------------------------------ *
 * `sources` - the second-source audit (BUILD_PHASE_2.md stage 2.1.1).
 *
 * Optional, and kept beside `source` rather than replacing it. Each entry
 * records a reference somebody ACTUALLY consulted to check this rule: what
 * it is, where to find it, when it was checked, and which parts of the rule
 * it confirms. A web page carries its URL; a printed book is entered by a
 * person who held it, with no URL. An entry that cannot say what it covers
 * is not evidence of anything, so `covers` is required and must use the
 * fixed words (SOURCE_COVERS, near the top of this file).
 * ------------------------------------------------------------------ */
function checkSources(id, sources, allowed = SOURCE_COVERS) {
  if (!Array.isArray(sources) || sources.length === 0) {
    problems.push(`${id}: sources must be a non-empty array when present`);
    return;
  }
  sources.forEach((entry, index) => {
    const where = `${id}: sources[${index}]`;
    if (!entry || typeof entry !== 'object') {
      problems.push(`${where} is not an object`);
      return;
    }
    if (!nonEmptyString(entry.ref) || entry.ref.trim().length < MIN_SOURCE_LENGTH) {
      problems.push(`${where}: ref is missing or too short to identify the reference`);
    }
    if ('url' in entry && !/^https:\/\/\S+$/.test(entry.url ?? '')) {
      problems.push(`${where}: url must be an https:// link`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.checked ?? '')) {
      problems.push(`${where}: checked must be the date it was consulted, as YYYY-MM-DD`);
    }
    if (!Array.isArray(entry.covers) || entry.covers.length === 0) {
      problems.push(`${where}: covers must list what this reference confirms`);
    } else {
      for (const word of entry.covers) {
        if (!allowed.has(word)) problems.push(`${where}: "${word}" is not one of ${[...allowed].join(', ')}`);
      }
    }
  });
}

/**
 * `layers` - liquids that do not mix, drawn as separate layers
 * (BUILD_UI.md UI.3.6, CLAUDE.md section 5). Each layer names a liquid
 * the rule involves, and optionally the chemical whose curated colour it
 * shows. Which layer is on top is worked out from the curated densities,
 * so every liquid must have one.
 */
function checkLayers(id, reaction) {
  const layers = reaction.layers;
  if (!Array.isArray(layers) || layers.length < 2) {
    problems.push(`${id}: layers must list at least two liquids`);
    return;
  }
  const involved = new Set([...(reaction.reactants || []), ...(reaction.products || [])]);
  const seen = new Set();
  for (const [index, layer] of layers.entries()) {
    const where = `${id}: layers[${index}]`;
    const liquid = chemicalsById.get(layer?.liquid);
    if (!liquid) { problems.push(`${where}: liquid "${layer?.liquid}" is not a chemical`); continue; }
    if (!involved.has(liquid.id)) problems.push(`${where}: ${liquid.id} is not one of the rule's reactants or products`);
    if (liquid.state !== 'liquid' && liquid.state !== 'aqueous') problems.push(`${where}: ${liquid.id} is not a liquid`);
    if (typeof liquid.density !== 'number') problems.push(`${where}: ${liquid.id} has no density to put it above or below`);
    if (seen.has(liquid.id)) problems.push(`${where}: ${liquid.id} is listed twice`);
    seen.add(liquid.id);
    if ('looksLike' in layer && !chemicalsById.get(layer.looksLike)) {
      problems.push(`${where}: looksLike "${layer.looksLike}" is not a chemical`);
    }
  }
}

/* ------------------------------------------------------------------ *
 * experiments.json — CLAUDE.md section 5's guided-experiment schema
 * ------------------------------------------------------------------ */

const experiments = readJson('experiments.json') ?? [];

{
  const REQUIRED_FIELDS = ['id', 'title', 'level', 'objective', 'apparatus', 'reagents', 'steps', 'expectedResult', 'theory'];
  const seenIds = new Set();

  for (const experiment of experiments) {
    const id = experiment.id || '(no id)';

    if (seenIds.has(id)) problems.push(`experiments.json: duplicate id ${id}`);
    seenIds.add(id);

    for (const field of REQUIRED_FIELDS) {
      if (experiment[field] === undefined || experiment[field] === null) {
        problems.push(`${id}: missing required field "${field}"`);
      }
    }

    if (!nonEmptyString(experiment.source)) {
      missingSource.push(id);
    } else if (experiment.source.trim().length < MIN_SOURCE_LENGTH) {
      problems.push(`${id}: source is too short to be a real citation ("${experiment.source}")`);
    }

    if (!nonEmptyString(experiment.theory)) {
      missingExplanation.push(id);
    }

    for (const reagentId of experiment.reagents || []) {
      if (!chemicalsById.has(reagentId)) problems.push(`${id}: unknown reagent "${reagentId}"`);
    }

    // Viva questions (stage 2.9.2): multiple choice, the answer one of the
    // choices, an explanation always, and a web source that covers it.
    // notebookChecked says whether someone has checked it against the
    // printed practical notebook, which Claude cannot open.
    if ('viva' in experiment) {
      if (!Array.isArray(experiment.viva) || experiment.viva.length === 0) {
        problems.push(`${id}: viva must be a non-empty list when present`);
      } else {
        experiment.viva.forEach((q, index) => {
          const where = `${id} viva ${index + 1}`;
          if (!nonEmptyString(q.question)) problems.push(`${where}: missing question`);
          if (!Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 5
            || !q.choices.every(nonEmptyString) || new Set(q.choices).size !== q.choices.length) {
            problems.push(`${where}: choices must be 2 to 5 different pieces of text`);
          } else if (!q.choices.includes(q.answer)) {
            problems.push(`${where}: the answer must be one of the choices`);
          }
          if (!nonEmptyString(q.explanation)) problems.push(`${where}: missing explanation`);
          if (typeof q.notebookChecked !== 'boolean') problems.push(`${where}: notebookChecked must be true or false`);
          checkSources(where, q.sources, VIVA_SOURCE_COVERS);
          if (!(q.sources || []).some((s) => (s.covers || []).includes('viva'))) {
            problems.push(`${where}: needs a source that covers viva`);
          }
        });
      }
    }

    const declaredReagents = new Set(experiment.reagents || []);
    let previousN = 0;
    for (const step of experiment.steps || []) {
      if (step.n !== previousN + 1) {
        problems.push(`${id}: step numbering out of order at step n=${step.n} (expected ${previousN + 1})`);
      }
      previousN = step.n;

      for (const field of ['instruction', 'hint', 'onWrongAction', 'requiredAction']) {
        if (!step[field]) problems.push(`${id} step ${step.n}: missing "${field}"`);
      }

      const required = step.requiredAction || {};
      if (!required.type) problems.push(`${id} step ${step.n}: requiredAction has no type`);
      if (required.chemicalId) {
        if (!chemicalsById.has(required.chemicalId)) {
          problems.push(`${id} step ${step.n}: unknown chemical "${required.chemicalId}"`);
        } else if (!declaredReagents.has(required.chemicalId)) {
          problems.push(`${id} step ${step.n}: uses "${required.chemicalId}" but it is not declared in reagents`);
        }
      }

      // The exam's curated truth for an observation step (stage 2.9.1).
      if (step.observe) {
        const keys = Object.keys(step.observe);
        if (required.type !== 'recordObservation') problems.push(`${id} step ${step.n}: "observe" belongs only on a recordObservation step`);
        if (keys.length !== 1 || !['reaction', 'chemical'].includes(keys[0])) {
          problems.push(`${id} step ${step.n}: "observe" names one reaction or one chemical`);
        } else if (step.observe.reaction && !reactions.some((r) => r.id === step.observe.reaction)) {
          problems.push(`${id} step ${step.n}: observe names unknown reaction "${step.observe.reaction}"`);
        } else if (step.observe.chemical && !chemicalsById.get(step.observe.chemical)?.colorName) {
          problems.push(`${id} step ${step.n}: observe names "${step.observe.chemical}", which has no curated colour`);
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ *
 * molecules3d.json — every chemical needs a viewer entry (Phase 6)
 * ------------------------------------------------------------------ */

const molecules3d = readJson('molecules3d.json') ?? {};

for (const chemical of chemicals) {
  if (!molecules3d[chemical.id]) {
    problems.push(`${chemical.id}: no molecules3d.json entry`);
  }
}

/* ------------------------------------------------------------------ *
 * category — the shelf's "kind" filter reads this
 *
 * A shelf drawer label, not a claim about chemistry, but it still has
 * to be curated: the filter shows nothing useful if entries drift into
 * spellings it does not offer.
 * ------------------------------------------------------------------ */

const CATEGORIES = new Set([
  'acid', 'base', 'salt', 'oxide', 'element', 'organic', 'complex', 'reagent', 'material', 'other',
]);

for (const chemical of chemicals) {
  if (!CATEGORIES.has(chemical.category)) {
    problems.push(
      `${chemical.id}: category ${JSON.stringify(chemical.category)} is not one the shelf filter offers`
    );
  }
}

/* ------------------------------------------------------------------ *
 * clarity, form, texture — what a substance LOOKS like (BUILD_UI.md UI.3)
 *
 * The bench draws a milky liquid, a ribbon or a gelatinous floc from
 * these words, so they are curated like everything else: fixed words
 * only, and only on the kind of substance they describe. Every chemical
 * of the right kind must carry one: the UI.3 batches filled them all
 * (batch.md section 15), so a chemical added later must come with its
 * appearance words too.
 * ------------------------------------------------------------------ */

const APPEARANCE = {
  // Solutions and liquids: can you see through it?
  clarity: {
    words: new Set(['clear', 'cloudy', 'milky', 'opaque']),
    appliesTo: (c) => c.state === 'aqueous' || c.state === 'liquid',
    who: 'solutions and liquids',
  },
  // Solids on the shelf: how the solid is supplied.
  form: {
    words: new Set(['ribbon', 'granules', 'powder', 'chips', 'crystals', 'pellets', 'lump', 'wire', 'filings', 'turnings', 'foil', 'cloth']),
    appliesTo: (c) => c.state === 'solid' && c.onShelf === true,
    who: 'solids on the shelf',
  },
  // Solids a reaction makes: what the new solid looks like.
  texture: {
    words: new Set(['fine', 'crystalline', 'gelatinous', 'curdy', 'metallic', 'flaky', 'lumpy', 'fibrous']),
    appliesTo: (c) => c.state === 'solid' && madeByAReaction.has(c.id),
    who: 'solids a reaction makes',
  },
};
const madeByAReaction = new Set(reactions.flatMap((r) => r.products || []));

for (const [field, rule] of Object.entries(APPEARANCE)) {
  for (const chemical of chemicals) {
    const applies = rule.appliesTo(chemical);
    if (field in chemical) {
      if (!applies) problems.push(`${chemical.id}: ${field} is only for ${rule.who}`);
      else if (!rule.words.has(chemical[field])) {
        problems.push(`${chemical.id}: ${field} ${JSON.stringify(chemical[field])} is not one of ${[...rule.words].join(', ')}`);
      }
    } else if (applies) {
      problems.push(`${chemical.id}: ${rule.who} must have a ${field} (one of ${[...rule.words].join(', ')})`);
    }
  }
}

for (const chemical of chemicals) {
  if ('sources' in chemical) checkSources(chemical.id, chemical.sources, CHEMICAL_SOURCE_COVERS);
}

/* ------------------------------------------------------------------ *
 * boilingPointC, meltingPointC — when a liquid boils and a solid melts
 * (BUILD_UI.md UI.4). Curated in batches with sources (batch.md §16).
 * A boiling point belongs to every liquid and solution; a melting point
 * only to the solids the app actually melts. Every liquid must carry one;
 * null means no boiling point at normal pressure is on record (it is only
 * known under vacuum), and the bench then never draws it boiling.
 * ------------------------------------------------------------------ */
{
  for (const chemical of chemicals) {
    const isLiquid = chemical.state === 'aqueous' || chemical.state === 'liquid';
    if ('boilingPointC' in chemical) {
      const value = chemical.boilingPointC;
      if (!isLiquid) problems.push(`${chemical.id}: boilingPointC is only for liquids and solutions`);
      else if (value !== null && (typeof value !== 'number' || value < -60 || value > 400)) {
        problems.push(`${chemical.id}: boilingPointC must be a number of °C between -60 and 400, or null`);
      }
    } else if (isLiquid) {
      problems.push(`${chemical.id}: solutions and liquids must have a boilingPointC (null if none is on record)`);
    }
    if ('meltingPointC' in chemical) {
      if (chemical.state !== 'solid') problems.push(`${chemical.id}: meltingPointC is only for solids`);
      else if (typeof chemical.meltingPointC !== 'number' || chemical.meltingPointC < -50 || chemical.meltingPointC > 3500) {
        problems.push(`${chemical.id}: meltingPointC must be a number of °C between -50 and 3500`);
      }
    }
  }
}

/* ------------------------------------------------------------------ *
 * fumes — a liquid or solid that fumes in moist air (BUILD_UI.md UI.5.3,
 * owner approved 2026-11-20). "mist" is the white fog where its vapour
 * meets the water in the air; "vapour" is its own coloured vapour, drawn
 * in its own curated colour. Curated with a source, never read off a
 * description. No field means the bench draws nothing at the mouth.
 * ------------------------------------------------------------------ */
{
  const FUMES = new Set(['mist', 'vapour']);
  for (const chemical of chemicals) {
    if (!('fumes' in chemical)) continue;
    if (!FUMES.has(chemical.fumes)) {
      problems.push(`${chemical.id}: fumes "${chemical.fumes}" is not one of ${[...FUMES].join(', ')}`);
    } else if (chemical.state === 'gas') {
      problems.push(`${chemical.id}: fumes is for liquids and solids, not gases`);
    } else if (chemical.fumes === 'vapour' && (!chemical.colorName || chemical.colorName === 'colourless')) {
      problems.push(`${chemical.id}: a fumes "vapour" is drawn in the chemical's own colour, so it cannot be colourless`);
    }
    if (!(chemical.sources || []).some((s) => (s.covers || []).includes('fumes'))) {
      problems.push(`${chemical.id}: fumes needs a source that covers it`);
    }
  }
}

/* ------------------------------------------------------------------ *
 * storage — "amber" for a reagent kept from light, which the shelf draws
 * in an amber bottle (BUILD_UI.md UI.8.2, owner approved 2026-11-21).
 * Curated with a source; no field means clear glass.
 * ------------------------------------------------------------------ */
{
  for (const chemical of chemicals) {
    if (!('storage' in chemical)) continue;
    if (chemical.storage !== 'amber') {
      problems.push(`${chemical.id}: storage "${chemical.storage}" must be "amber" (or left out for clear glass)`);
    } else if (chemical.state === 'gas') {
      problems.push(`${chemical.id}: a gas comes in a cylinder, not an amber bottle`);
    }
    if (!(chemical.sources || []).some((s) => (s.covers || []).includes('storage'))) {
      problems.push(`${chemical.id}: storage needs a source that covers it`);
    }
  }
}

/* ------------------------------------------------------------------ *
 * Collecting a gas (BUILD_PHASE_2.md stage 2.3.3, owner approved
 * 2026-12-14): collectedBy lists the ways a gas jar collects it, and
 * notCollectedBy says, in words, what happens with a way that does not.
 * Gases only, the three ways only, never both for one way, with a source.
 * ------------------------------------------------------------------ */
{
  const WAYS = new Set(['overWater', 'upwards', 'downwards']);
  for (const chemical of chemicals) {
    if (!('collectedBy' in chemical) && !('notCollectedBy' in chemical)) continue;
    if (chemical.state !== 'gas') problems.push(`${chemical.id}: only a gas is collected in a gas jar`);
    const yes = chemical.collectedBy ?? [];
    const no = chemical.notCollectedBy ?? {};
    if (!Array.isArray(yes) || yes.some((way) => !WAYS.has(way))) {
      problems.push(`${chemical.id}: collectedBy must list overWater, upwards or downwards`);
    }
    for (const [way, words] of Object.entries(no)) {
      if (!WAYS.has(way)) problems.push(`${chemical.id}: notCollectedBy "${way}" is not overWater, upwards or downwards`);
      if (!nonEmptyString(words)) problems.push(`${chemical.id}: notCollectedBy "${way}" needs the words for what happens`);
      if (yes.includes(way)) problems.push(`${chemical.id}: "${way}" is both collected and not collected`);
    }
    if (!(chemical.sources || []).some((s) => (s.covers || []).includes('collection'))) {
      problems.push(`${chemical.id}: how it is collected needs a source that covers it`);
    }
  }
}

/* ------------------------------------------------------------------ *
 * Separation data (BUILD_PHASE_2.md stage 2.4.1, owner approved
 * 2026-12-14, docs/STAGE_2_4_DESIGN.md).
 *
 * crystallisesAs - on a solution: the solid left when its water goes. It
 *   must name a solid in chemicals.json, and carry a source.
 * solubilityCurve - on a solid: grams of it in 100 g of water at each
 *   temperature, rising through 0-100 °C, with a source.
 * ------------------------------------------------------------------ */
{
  for (const chemical of chemicals) {
    if ('crystallisesAs' in chemical) {
      const solid = chemicals.find((c) => c.id === chemical.crystallisesAs);
      if (chemical.state !== 'aqueous') problems.push(`${chemical.id}: only a solution crystallises as something`);
      if (!solid) problems.push(`${chemical.id}: crystallisesAs "${chemical.crystallisesAs}" is not in chemicals.json`);
      else if (solid.state !== 'solid') problems.push(`${chemical.id}: crystallisesAs "${solid.id}" is not a solid`);
      if (!(chemical.sources || []).some((s) => (s.covers || []).includes('crystallisesAs'))) {
        problems.push(`${chemical.id}: crystallisesAs needs a source that covers it`);
      }
    }
    if ('solubilityCurve' in chemical) {
      const curve = chemical.solubilityCurve;
      if (chemical.state !== 'solid') problems.push(`${chemical.id}: a solubility curve belongs on the solid`);
      const ok = Array.isArray(curve) && curve.length >= 2 && curve.every((point, k) =>
        typeof point.tempC === 'number' && point.tempC >= 0 && point.tempC <= 100
        && typeof point.g === 'number' && point.g > 0
        && (k === 0 || point.tempC > curve[k - 1].tempC));
      if (!ok) problems.push(`${chemical.id}: solubilityCurve needs at least two { tempC, g } points, temperatures rising within 0-100 °C`);
      if (!(chemical.sources || []).some((s) => (s.covers || []).includes('solubilityCurve'))) {
        problems.push(`${chemical.id}: solubilityCurve needs a source that covers it`);
      }
    }
  }
}

/* ------------------------------------------------------------------ *
 * Gas tests (stage 2.3.3): what a lit splint, a glowing splint and damp
 * litmus do with a gas, in src/data/gas-tests.json. Every entry is a known
 * gas, each result has words, and a source covers each test it gives.
 * ------------------------------------------------------------------ */
{
  const gasTests = readJson('gas-tests.json') ?? {};
  const TESTS = ['litSplint', 'glowingSplint', 'dampLitmus'];
  for (const [id, entry] of Object.entries(gasTests)) {
    const chemical = chemicals.find((c) => c.id === id);
    if (!chemical) problems.push(`gas-tests.json: "${id}" is not in chemicals.json`);
    else if (chemical.state !== 'gas') problems.push(`gas-tests.json: "${id}" is not a gas`);
    const given = TESTS.filter((test) => test in entry);
    if (given.length === 0) problems.push(`gas-tests.json: "${id}" gives no test`);
    for (const key of Object.keys(entry)) {
      if (key !== 'sources' && !TESTS.includes(key)) problems.push(`gas-tests.json: "${id}" has an unknown test "${key}"`);
    }
    for (const test of given) {
      if (!nonEmptyString(entry[test])) problems.push(`gas-tests.json: "${id}" ${test} needs words`);
      if (!(entry.sources || []).some((s) => (s.covers || []).includes(test))) {
        problems.push(`gas-tests.json: "${id}" ${test} needs a source that covers it`);
      }
    }
    for (const source of entry.sources || []) {
      if (!/^https:\/\//.test(source.url ?? '')) problems.push(`gas-tests.json: "${id}" source needs a url`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(source.checked ?? '')) problems.push(`gas-tests.json: "${id}" source needs a checked date`);
    }
  }
}

/* ------------------------------------------------------------------ *
 * separation.json (stage 2.4): the sourced caveat the notebook gives when
 * liquids that mix are distilled.
 * ------------------------------------------------------------------ */
{
  const separation = readJson('separation.json') ?? {};
  const caveat = separation.mixedDistillate;
  if (!caveat || !nonEmptyString(caveat.sentence)) problems.push('separation.json: mixedDistillate needs a sentence');
  const sources = Array.isArray(caveat?.sources) ? caveat.sources : [];
  if (!sources.some((source) => (source.covers || []).includes('distillation'))) {
    problems.push('separation.json: mixedDistillate needs a source that covers distillation');
  }
  for (const source of sources) {
    if (!/^https:\/\//.test(source.url ?? '')) problems.push('separation.json: a source needs a url');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(source.checked ?? '')) problems.push('separation.json: a source needs a checked date');
  }
}

/* ------------------------------------------------------------------ *
 * Amounts (BUILD_PHASE_2.md stage 2.2, owner approved 2026-11-22;
 * docs/STAGE_2_2_SCHEMA.md).
 *
 * concentrationM — the label's molarity as a number. Where the label is a
 *   plain "0.1 M" the two must agree; anything else (concentrated acids)
 *   needs a source, because the number is not on the label.
 * acidBase — a curated strong acid or strong base, so the pH of an excess
 *   can be worked out. Always sourced.
 * coefficients — the equation's numbers by chemical id, one for every
 *   reactant and product and nothing else, and the same as the equation
 *   wherever a chemical's formula can be found in it.
 * ------------------------------------------------------------------ */
{
  const byId = new Map(chemicals.map((c) => [c.id, c]));
  const hasSource = (chemical, cover) => (chemical.sources || []).some((s) => (s.covers || []).includes(cover));

  for (const chemical of chemicals) {
    if ('concentrationM' in chemical) {
      const value = chemical.concentrationM;
      if (chemical.state !== 'aqueous') {
        problems.push(`${chemical.id}: concentrationM is only for solutions`);
      } else if (typeof value !== 'number' || !(value > 0) || value > 25) {
        problems.push(`${chemical.id}: concentrationM must be a number of mol/L above 0 and at most 25`);
      } else {
        const label = String(chemical.concentration ?? '').match(/^\s*(\d+(?:\.\d+)?)\s*M\s*$/);
        if (label && Number(label[1]) !== value) {
          problems.push(`${chemical.id}: concentrationM ${value} disagrees with its label "${chemical.concentration}"`);
        } else if (!label && !hasSource(chemical, 'concentration')) {
          problems.push(`${chemical.id}: concentrationM is not on its label ("${chemical.concentration}"), so it needs a source that covers concentration`);
        }
      }
    }

    if ('acidBase' in chemical) {
      const ab = chemical.acidBase;
      if (!ab || !['strong_acid', 'strong_base'].includes(ab.kind)) {
        problems.push(`${chemical.id}: acidBase.kind must be strong_acid or strong_base`);
      } else if (!Number.isInteger(ab.perFormula) || ab.perFormula < 1 || ab.perFormula > 3) {
        problems.push(`${chemical.id}: acidBase.perFormula must be 1, 2 or 3 (the H⁺ or OH⁻ each formula unit gives)`);
      }
      if (!hasSource(chemical, 'acidBase')) problems.push(`${chemical.id}: acidBase needs a source that covers it`);
    }

    // Stage 2.2.5: a reagent of unknown concentration - the titration's
    // unknown. One of these is chosen for each run; never alongside a
    // fixed concentrationM, which would give the answer away.
    if ('unknownConcentrationM' in chemical) {
      const list = chemical.unknownConcentrationM;
      if (chemical.state !== 'aqueous') problems.push(`${chemical.id}: unknownConcentrationM is only for solutions`);
      if ('concentrationM' in chemical) problems.push(`${chemical.id}: a reagent of unknown concentration cannot also carry concentrationM`);
      if (!Array.isArray(list) || list.length < 2 || !list.every((v) => typeof v === 'number' && v > 0 && v <= 25)) {
        problems.push(`${chemical.id}: unknownConcentrationM must list at least two concentrations in mol/L, each above 0 and at most 25`);
      }
    }

    // Stage 2.2.5: an indicator's colour in each pH band, rising, sourced.
    if ('indicator' in chemical) {
      const bands = chemical.indicator?.bands;
      if (!Array.isArray(bands) || bands.length < 2) {
        problems.push(`${chemical.id}: indicator.bands must list at least two colours`);
      } else {
        let previous = -Infinity;
        bands.forEach((band, index) => {
          const last = index === bands.length - 1;
          if (!nonEmptyString(band.colorName) || !/^#[0-9A-Fa-f]{6}$/.test(band.colorHex ?? '')) {
            problems.push(`${chemical.id}: indicator band ${index + 1} needs a colorName and a #RRGGBB colorHex`);
          } else {
            for (const finding of checkColourName(band.colorName, band.colorHex)) {
              if (finding.level === 'error') problems.push(`${chemical.id}: indicator band ${index + 1}: ${finding.message}`);
              else warnings.push(`${chemical.id}: indicator band ${index + 1}: ${finding.message}`);
            }
          }
          if (last && 'belowPH' in band) problems.push(`${chemical.id}: the last indicator band runs to the top of the scale, so it takes no belowPH`);
          if (!last && !(typeof band.belowPH === 'number' && band.belowPH > previous && band.belowPH <= 14)) {
            problems.push(`${chemical.id}: indicator band ${index + 1} needs a belowPH above the band before it`);
          }
          if (!last) previous = band.belowPH;
        });
      }
      if (!hasSource(chemical, 'indicator')) problems.push(`${chemical.id}: indicator needs a source that covers it`);
    }
  }

  for (const reaction of reactions) {
    // A solvent (stage 2.4) is the liquid a solid dissolves in: it becomes
    // the solution's water and is not counted in the equation.
    if ('solvent' in reaction) {
      const solvent = reaction.solvent;
      if (!(reaction.reactants || []).includes(solvent)) problems.push(`${reaction.id}: solvent ${solvent} must be one of its reactants`);
      else if (byId.get(solvent)?.state !== 'liquid') problems.push(`${reaction.id}: solvent ${solvent} must be a liquid`);
      if (!reaction.coefficients) problems.push(`${reaction.id}: a solvent only means something on a rule with coefficients`);
      if (reaction.coefficients && solvent in reaction.coefficients) problems.push(`${reaction.id}: the solvent ${solvent} is not counted, so it takes no coefficient`);
    }
    if (!('coefficients' in reaction)) continue;
    const id = reaction.id;
    const c = reaction.coefficients;
    if (reaction.noReaction) {
      problems.push(`${id}: a noReaction rule has nothing to count, so it takes no coefficients`);
      continue;
    }
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      problems.push(`${id}: coefficients must be a map of chemical id to number`);
      continue;
    }
    const expected = new Set([...(reaction.reactants || []), ...(reaction.products || [])]);
    expected.delete(reaction.solvent);
    for (const key of expected) {
      if (!(key in c)) problems.push(`${id}: coefficients has no number for ${key}`);
    }
    for (const [key, value] of Object.entries(c)) {
      if (!expected.has(key)) problems.push(`${id}: coefficients names ${key}, which is not one of its reactants or products`);
      else if (!Number.isInteger(value) || value < 1) problems.push(`${id}: coefficient for ${key} must be a whole number of at least 1`);
    }

    // The same as the equation, wherever the chemical's formula is in it.
    const terms = equationTerms(reaction.equation);
    const unchecked = [];
    for (const [side, ids] of [['left', reaction.reactants || []], ['right', reaction.products || []]]) {
      for (const key of ids.filter((k) => k !== reaction.solvent)) {
        const formula = byId.get(key)?.formula;
        const matches = terms && formula ? terms[side].filter((t) => t.formula === plainFormula(formula)) : [];
        if (matches.length !== 1) {
          unchecked.push(key);
        } else if (matches[0].coefficient !== c[key]) {
          problems.push(`${id}: coefficient ${c[key]} for ${key} disagrees with the equation's ${matches[0].coefficient}${matches[0].formula}`);
        }
      }
    }
    if (unchecked.length) {
      warnings.push(`${id}: coefficients for ${unchecked.join(', ')} could not be matched to a formula in the equation - check by hand: "${reaction.equation}"`);
    }
  }
}

/* ------------------------------------------------------------------ *
 * flame-tests.json — the flame test wire reads these (Phase 8)
 *
 * The tool refuses to guess a cation from a formula, so it depends
 * entirely on these two things lining up: every element a chemical
 * claims must have a curated colour, and every colour must carry a
 * name as well as a hex (UI.md section 5).
 * ------------------------------------------------------------------ */

const flameTests = readJson('flame-tests.json') ?? {};

for (const [key, entry] of Object.entries(flameTests)) {
  for (const field of ['element', 'colorName', 'colorHex', 'note', 'source']) {
    if (typeof entry[field] !== 'string' || entry[field].trim().length === 0) {
      problems.push(`flame-tests.json ${key}: missing ${field}`);
    }
  }
  if (entry.element !== key) {
    problems.push(`flame-tests.json ${key}: element field says "${entry.element}"`);
  }
  if (entry.colorHex && !/^#[0-9A-Fa-f]{6}$/.test(entry.colorHex)) {
    problems.push(`flame-tests.json ${key}: colorHex "${entry.colorHex}" is not a 6-digit hex`);
  }
}

for (const chemical of chemicals) {
  if (chemical.flameElements === undefined) continue;
  if (!Array.isArray(chemical.flameElements) || chemical.flameElements.length === 0) {
    problems.push(`${chemical.id}: flameElements must be a non-empty array`);
    continue;
  }
  for (const element of chemical.flameElements) {
    if (!flameTests[element]) {
      problems.push(`${chemical.id}: flameElements names "${element}", which has no flame-tests.json entry`);
    }
  }
}

/* ------------------------------------------------------------------ *
 * equipment.json (stage 2.5.2): each measuring instrument's finest
 * division and what a reading is recorded to, both sourced. A reading is
 * the true value rounded to `readTo`, so `readTo` must divide the
 * division evenly and be a plain decimal step (0.05, 0.5, 1).
 * ------------------------------------------------------------------ */

{
  const equipmentData = readJson('equipment.json');
  const SCALES = new Set(['runOut', 'contents', 'colour']);
  if (!Array.isArray(equipmentData)) {
    problems.push('equipment.json: must be a list of instruments');
  } else {
    const seen = new Set();
    for (const instrument of equipmentData) {
      const id = `equipment.json ${instrument?.id ?? '(no id)'}`;
      if (!nonEmptyString(instrument?.id)) { problems.push(`${id}: needs an id`); continue; }
      if (seen.has(instrument.id)) problems.push(`${id}: listed twice`);
      seen.add(instrument.id);
      for (const field of ['name', 'unit', 'note']) {
        if (!nonEmptyString(instrument[field])) problems.push(`${id}: needs ${field}`);
      }
      if (!SCALES.has(instrument.scale)) problems.push(`${id}: scale must be one of ${[...SCALES].join(', ')}`);
      const { division, readTo } = instrument;
      if (!(typeof readTo === 'number' && readTo > 0)) problems.push(`${id}: readTo must be a positive number`);
      if (!(typeof division === 'number' && division >= readTo)) problems.push(`${id}: division must be a number no smaller than readTo`);
      else if (Math.abs(Math.round(division / readTo) - division / readTo) > 1e-9) problems.push(`${id}: readTo must divide the division evenly`);
      checkSources(id, instrument.sources, new Set(['precision']));
    }
  }
}

/* ------------------------------------------------------------------ *
 * Stage 2.6: technique hazards, the safety check and unrinsed traces.
 * A technique hazard is curated like a hazard reaction: it explains the
 * danger, gives the right method, names what protects against it, and
 * carries sources. Every id it names must be a real chemical or vessel.
 * ------------------------------------------------------------------ */

{
  const hazards = readJson('technique-hazards.json');
  const kit = readJson('safety-check.json');
  const contamination = readJson('contamination.json');
  const chemicalIds = new Set(chemicals.map((c) => c.id));
  const KINDS = new Set(['adding', 'heatingClosed', 'overflow', 'heatingPointed', 'pieceTooBig']);
  const kitIds = new Set((kit.items || []).map((item) => item.id));

  for (const item of kit.items || []) {
    const id = `safety-check.json ${item?.id ?? '(no id)'}`;
    for (const field of ['id', 'label', 'short', 'protects']) {
      if (!nonEmptyString(item[field])) problems.push(`${id}: needs ${field}`);
    }
    checkSources(id, item.sources, new Set(['safety']));
  }
  for (const [type, entry] of Object.entries(kit.protectsAgainst || {})) {
    const id = `safety-check.json protectsAgainst ${type}`;
    if (!Array.isArray(entry.items)) { problems.push(`${id}: needs an items list`); continue; }
    for (const item of entry.items) if (!kitIds.has(item)) problems.push(`${id}: "${item}" is not an item in the safety check`);
    if (entry.items.length === 0 && !nonEmptyString(entry.note)) problems.push(`${id}: protected by nothing in the kit, so it needs a note saying what does`);
  }
  for (const reaction of reactions) {
    if (reaction.hazard?.type && !(reaction.hazard.type in (kit.protectsAgainst || {}))) {
      problems.push(`${reaction.id}: hazard type "${reaction.hazard.type}" has no entry in safety-check.json protectsAgainst`);
    }
  }

  if (!Array.isArray(hazards)) {
    problems.push('technique-hazards.json: must be a list');
  } else {
    const seenKinds = new Set();
    for (const hazard of hazards) {
      const id = `technique-hazards.json ${hazard?.id ?? '(no id)'}`;
      for (const field of ['id', 'severity', 'type', 'title', 'warning', 'whatToDoInstead']) {
        if (!nonEmptyString(hazard[field])) problems.push(`${id}: needs ${field}`);
      }
      const kind = hazard.trigger?.kind;
      if (!KINDS.has(kind)) problems.push(`${id}: trigger.kind must be one of ${[...KINDS].join(', ')}`);
      else if (seenKinds.has(kind)) problems.push(`${id}: a second entry for trigger.kind "${kind}"`);
      seenKinds.add(kind);
      const named = [...(hazard.trigger?.adding || []), ...(hazard.trigger?.into || []), ...Object.keys(hazard.trigger?.metals || {})];
      for (const chemicalId of named) if (!chemicalIds.has(chemicalId)) problems.push(`${id}: names "${chemicalId}", which is not in chemicals.json`);
      for (const [metalId, { maxPieceG } = {}] of Object.entries(hazard.trigger?.metals || {})) {
        if (!(maxPieceG > 0)) problems.push(`${id}: ${metalId} needs a positive maxPieceG`);
        if (!(hazard.trigger.smallPieceG > 0 && hazard.trigger.smallPieceG <= maxPieceG)) problems.push(`${id}: smallPieceG must be a safe piece of ${metalId}`);
      }
      if (!Array.isArray(hazard.protectedBy)) problems.push(`${id}: needs protectedBy (it may be empty)`);
      else for (const item of hazard.protectedBy) if (!kitIds.has(item)) problems.push(`${id}: protectedBy "${item}" is not in the safety check`);
      checkSources(id, hazard.sources, new Set(['hazard']));
    }
  }

  if (contamination.estimate !== true) problems.push('contamination.json: no source gives these volumes, so it must say estimate: true');
  if (!(contamination.defaultTraceMl > 0)) problems.push('contamination.json: needs a positive defaultTraceMl');
  for (const [type, ml] of Object.entries(contamination.traceMl || {})) {
    if (!(typeof ml === 'number' && ml > 0 && ml <= 2)) problems.push(`contamination.json: ${type} must keep a small positive trace (no more than 2 mL)`);
  }
}

/* ------------------------------------------------------------------ *
 * Equations balance (stage 2.1.2)
 *
 * An equation the checker cannot read — one written partly in words, such
 * as "starch + I₂ → starch·I₂" — is a warning, never a pass: it is listed
 * so a person checks it by hand.
 * ------------------------------------------------------------------ */

for (const reaction of reactions) {
  if (reaction.noReaction || !nonEmptyString(reaction.equation)) continue;
  const result = checkEquation(reaction.equation);
  if (result.status === 'unbalanced') {
    unbalanced.push(`${reaction.id}: "${reaction.equation}" does not balance (${result.detail})`);
  } else if (result.status === 'unreadable') {
    warnings.push(`${reaction.id}: equation cannot be counted automatically — check by hand: "${reaction.equation}"`);
  }
}

/* ------------------------------------------------------------------ *
 * Colours look like their names (stage 2.1.2)
 * ------------------------------------------------------------------ */

{
  const named = [
    ...chemicals.map((c) => [c.id, c.colorName, c.colorHex]),
    ...Object.entries(flameTests).map(([key, f]) => [`flame-tests.json ${key}`, f.colorName, f.colorHex]),
  ];
  for (const [id, name, hex] of named) {
    for (const finding of checkColourName(name, hex)) {
      if (finding.level === 'error') colourErrors.push(`${id}: ${finding.message}`);
      else warnings.push(`${id}: ${finding.message}`);
    }
  }

  // One hex, named "pale" by one chemical and "bright" by another. The
  // notebook names a colour from the reaction's own products first, so
  // this is not always visible — but both cannot be right.
  const SHADES = { pale: 'light', light: 'light', bright: 'strong', deep: 'strong', dark: 'strong' };
  const namesByHex = new Map();
  for (const c of chemicals) {
    if (!c.colorHex || !c.colorName) continue;
    const key = c.colorHex.toUpperCase();
    if (!namesByHex.has(key)) namesByHex.set(key, new Set());
    namesByHex.get(key).add(c.colorName);
  }
  for (const [hex, names] of namesByHex) {
    const shades = new Set();
    for (const name of names) {
      for (const word of name.toLowerCase().split(/[^a-z]+/)) if (SHADES[word]) shades.add(SHADES[word]);
    }
    if (shades.size > 1) {
      warnings.push(`${hex} is named both ${[...names].map((n) => `"${n}"`).join(' and ')} by different chemicals`);
    }
  }
}

/* ------------------------------------------------------------------ *
 * Hazards map to GHS pictograms (stage 2.1.2)
 *
 * The map itself is curated chemistry content, so it lives in
 * src/data/ghs-hazards.json rather than here. This only checks that every
 * hazard word used anywhere is in it, and that the map is well formed.
 * ------------------------------------------------------------------ */

{
  const ghsFile = readJson('ghs-hazards.json') ?? { pictograms: {}, hazards: {} };
  const pictograms = ghsFile.pictograms || {};
  const hazardWords = ghsFile.hazards || {};

  for (const [word, entry] of Object.entries(hazardWords)) {
    if (!Array.isArray(entry.ghs)) {
      hazardErrors.push(`ghs-hazards.json ${word}: ghs must be a list of pictogram codes`);
      continue;
    }
    for (const code of entry.ghs) {
      if (!pictograms[code]) hazardErrors.push(`ghs-hazards.json ${word}: "${code}" is not a GHS pictogram`);
    }
    if (entry.ghs.length === 0 && !nonEmptyString(entry.why)) {
      hazardErrors.push(`ghs-hazards.json ${word}: no pictogram, so it must say why`);
    }
  }

  for (const chemical of chemicals) {
    const words = chemical.hazards || [];
    for (const word of words) {
      if (!hazardWords[word]) hazardErrors.push(`${chemical.id}: hazard "${word}" is not in ghs-hazards.json`);
    }
    if (words.length > 0 && words.every((w) => hazardWords[w] && hazardWords[w].ghs?.length === 0)) {
      warnings.push(`${chemical.id}: hazards ${words.join(', ')} carry no GHS pictogram between them`);
    }
  }
  for (const reaction of reactions) {
    if (!reaction.hazard) continue;
    if (!hazardWords[reaction.hazard.type]) {
      hazardErrors.push(`${reaction.id}: hazard type "${reaction.hazard.type}" is not in ghs-hazards.json`);
    }
  }
}

/* ------------------------------------------------------------------ *
 * pH is on the scale (stage 2.1.2)
 *
 * 0 to 14, with one honest exception: a concentrated strong acid really
 * does read below zero, so a chemical whose concentration is written as
 * "concentrated ..." may go down to -1. null means "no curated value"
 * and is always allowed (tools.js then refuses to give a reading).
 * ------------------------------------------------------------------ */

{
  const checkPH = (where, value, { concentrated = false } = {}) => {
    if (value === null || value === undefined) return;
    const floor = concentrated ? -1 : 0;
    if (typeof value !== 'number' || Number.isNaN(value)) {
      pHErrors.push(`${where}: pH ${JSON.stringify(value)} is not a number`);
    } else if (value < floor || value > 14) {
      pHErrors.push(`${where}: pH ${value} is off the ${floor}–14 scale`);
    }
  };
  for (const c of chemicals) {
    checkPH(c.id, c.pH, { concentrated: /^concentrated/i.test(c.concentration ?? '') });
  }
  for (const r of reactions) checkPH(`${r.id} resultPH`, r.effects?.resultPH);
  for (const e of experiments) checkPH(`${e.id} endpointPH`, e.expectedResult?.endpointPH);
}

/* ------------------------------------------------------------------ *
 * Level tags (stage 2.1.2)
 * ------------------------------------------------------------------ */

for (const item of [...chemicals, ...reactions]) {
  for (const level of item.levels || []) {
    if (!LEVELS.has(level)) levelErrors.push(`${item.id}: level "${level}" is not matric, fsc or bs`);
  }
}
for (const experiment of experiments) {
  if (!LEVELS.has(experiment.level)) {
    levelErrors.push(`${experiment.id}: level "${experiment.level}" is not matric, fsc or bs`);
  }
}

/* ------------------------------------------------------------------ *
 * Report
 * ------------------------------------------------------------------ */

const list = (items) => (items.length === 0 ? 'none' : items.map((p) => `  - ${p}`).join('\n'));

console.log('ChemLab content validation');
console.log('='.repeat(60));
console.log(`chemicals.json:   ${chemicals.length} entries`);
console.log(`flame-tests.json: ${Object.keys(flameTests).length} elements, ${chemicals.filter((c) => c.flameElements).length} chemicals tagged`);
console.log(`reactions.json:   ${reactions.length} entries (${reactions.filter((r) => r.noReaction).length} noReaction)`);
console.log(`experiments.json: ${experiments.length} entries`);
console.log(`molecules3d.json: ${Object.keys(molecules3d).length} entries`);

console.log('\n' + '#'.repeat(60));
console.log('ERRORS — these fail the build');
console.log('#'.repeat(60));

if (nullGasRate.length) {
  warnings.push(`${nullGasRate.length} rule(s) have no gas rate on record (gasRate: null) - a source would let them be rated: ${nullGasRate.join(', ')}`);
}

const errorSections = [
  ['entries missing a source', missingSource],
  ['entries missing a colour name', missingColourName],
  ['entries missing an explanation', missingExplanation],
  ['equations that do not balance', unbalanced],
  ['colours that contradict their names', colourErrors],
  ['hazard words without a GHS mapping', hazardErrors],
  ['pH values off the scale', pHErrors],
  ['level tags that are not matric, fsc or bs', levelErrors],
  ['every other schema and reference problem', problems],
];
for (const [title, items] of errorSections) {
  console.log(`\n--- ${title} ---`);
  console.log(list(items));
}

console.log('\n' + '#'.repeat(60));
console.log('WARNINGS — for a person to look at; these do not fail the build');
console.log('#'.repeat(60));
console.log('\n' + list(warnings));

const errorCount = errorSections.reduce((sum, [, items]) => sum + items.length, 0);
console.log('\n' + '='.repeat(60));
if (errorCount === 0) {
  console.log(`NO ERRORS.${warnings.length ? ` ${warnings.length} warning(s) to look at.` : ' Nothing flagged.'}`);
} else {
  console.log(`${errorCount} error(s), ${warnings.length} warning(s).`);
}

process.exit(errorCount === 0 ? 0 : 1);
