/**
 * exam.js — the practical exam: what a student picks from at each
 * observation step, and the marks at the end (BUILD_PHASE_2.md stage 2.9.1).
 *
 * WHY THIS FILE EXISTS
 * A guided run teaches; an exam assesses. The owner approved the marking
 * scheme in docs/STAGE_2_9_DESIGN.md on 2026-12-15: out of 30, a pass at 10
 * (33%, as FBISE sets it), split between procedure, observations and the
 * calculation. This file holds that scheme and nothing else. It is told what
 * happened during the run and turns it into marks, each with the reason the
 * student reads.
 *
 * OBSERVATIONS ARE MARKED BY CHOICE, NEVER BY GUESSING AT WORDS
 * The notebook's "compare with reference" word match is a rough steer and
 * says so: a correct observation in the student's own words can miss it.
 * So the student writes their observation as usual, then picks what they saw
 * from three or four statements:
 *   - the right one comes from the step's curated `observe` field: a
 *     reaction rule (worded by engine.observationFor from curated effects)
 *     or a chemical (its curated colour and clarity);
 *   - the wrong ones are real observations of OTHER reactions in
 *     reactions.json, never invented. None comes from anything this
 *     experiment observes, and none shares a colour word or a kind of change
 *     with the right one, so a student who truly saw it can tell them apart.
 * A step with no `observe` field is recorded but not marked, and the result
 * says how many were marked.
 *
 * NO DOM AND NO FILES. Pure logic (CLAUDE.md section 4).
 */

import { SOLID_KIND_OPENINGS } from './engine.js';

export const EXAM = Object.freeze({
  OUT_OF: 30,
  PASS_MARK: 10,
  PROCEDURE: 12,
  OBSERVATIONS: 9,
  CALCULATION: 9,
  READINGS: 3,
  ANSWER: 6,
  HAZARD_PENALTY: 1,
  CHOICES: 4,
});

/* ------------------------------------------------------------------ *
 * The statements
 * ------------------------------------------------------------------ */

/** What the lab says for a curated "nothing happens" rule (CLAUDE.md section 6.2). */
export const NO_CHANGE = 'No observable change.';

/** What a substance looks like, from its curated colour and clarity. */
export function appearanceOf(chemical) {
  if (!chemical?.colorName) return null;
  const colour = chemical.colorName;
  const a = (word) => (/^[aeiou]/i.test(word) ? `An ${word}` : `A ${word}`);
  if (chemical.state === 'aqueous' || chemical.state === 'liquid') {
    const what = chemical.state === 'aqueous' ? 'solution' : 'liquid';
    return chemical.clarity ? `${a(chemical.clarity)}, ${colour} ${what}.` : `${a(colour)} ${what}.`;
  }
  if (chemical.state === 'gas') return `${a(colour)} gas.`;
  return `${a(colour)} solid.`;
}

/** The kinds of change a statement describes, read off the engine's fixed openings. */
function kindsOf(statement) {
  const kinds = new Set();
  const text = statement.toLowerCase();
  if (Object.values(SOLID_KIND_OPENINGS).some((opening) => text.includes(opening.toLowerCase()))) kinds.add('solid');
  if (text.includes('the mixture turned')) kinds.add('colour');
  if (text.includes('the colour faded')) kinds.add('fade');
  if (text.includes('the solid dissolved')) kinds.add('dissolve');
  if (text.includes(' gas')) kinds.add('gas');
  if (text.includes('smoke or vapour')) kinds.add('smoke');
  if (text.includes('no visible change') || text.includes('no observable change')) kinds.add('none');
  if (/^an? [^.]*\b(solution|liquid|solid|gas)\.$/.test(text) && !text.includes(':')) kinds.add('appearance');
  return kinds;
}

/** A small, repeatable random number generator, so a step's choices never change between runs. */
function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    return ((h >>> 0) % 1000000) / 1000000;
  };
}

/**
 * Builds the choices for every marked observation step of one experiment.
 *
 * @param {object} experiment   the curated experiment
 * @param {object} engine       for getReaction, getChemical, observationFor
 * @param {object} catalogue    { reactionIds, chemicals } to draw wrong statements from
 * @returns {Map<number, {statements: string[], correct: number}>} by step index
 */
export function observationChoices(experiment, engine, { reactionIds, chemicals }) {
  const truthOf = (observe) => {
    // A curated "nothing happens" rule is an observation too (CLAUDE.md
    // section 6.2), in the lab's own words.
    if (observe?.reaction && engine.getReaction(observe.reaction)?.noReaction) return NO_CHANGE;
    if (observe?.reaction) return engine.observationFor(observe.reaction);
    if (observe?.chemical) return appearanceOf(engine.getChemical(observe.chemical));
    return null;
  };

  // Everything this experiment observes is off limits as a wrong answer.
  const observed = experiment.steps.map((step) => step.observe).filter(Boolean);
  const ownReactions = new Set(observed.map((o) => o.reaction).filter(Boolean));
  const ownChemicals = new Set(observed.map((o) => o.chemical).filter(Boolean));
  const ownTruths = new Set(observed.map(truthOf).filter(Boolean));

  // Every colour word a curated chemical is named by.
  const colourWords = new Set();
  for (const chemical of chemicals) {
    for (const word of String(chemical.colorName || '').toLowerCase().split(/[^a-z]+/)) {
      if (word.length >= 3) colourWords.add(word);
    }
  }
  const coloursIn = (statement) => new Set(statement.toLowerCase().split(/[^a-z]+/).filter((w) => colourWords.has(w)));

  const reactionPool = [];
  for (const id of reactionIds) {
    if (ownReactions.has(id)) continue;
    const statement = engine.observationFor(id);
    if (statement && !ownTruths.has(statement)) reactionPool.push(statement);
  }
  const appearancePool = [];
  for (const chemical of chemicals) {
    if (ownChemicals.has(chemical.id)) continue;
    const statement = appearanceOf(chemical);
    if (statement && !ownTruths.has(statement)) appearancePool.push(statement);
  }

  const choices = new Map();
  experiment.steps.forEach((step, index) => {
    const truth = truthOf(step.observe);
    if (!truth) return;
    const truthKinds = kindsOf(truth);
    const truthColours = coloursIn(truth);
    const isAppearance = truthKinds.has('appearance');
    const random = seeded(`${experiment.id}#${step.n}`);
    const pool = [...new Set([...reactionPool, ...(isAppearance ? appearancePool : [])])];
    // Shuffle the pool with the step's own generator.
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const wrong = [];
    const usedKinds = [];
    for (const candidate of pool) {
      if (wrong.length >= EXAM.CHOICES - 1) break;
      if (candidate === truth || wrong.includes(candidate)) continue;
      const kinds = kindsOf(candidate);
      const sharedKind = [...kinds].some((k) => truthKinds.has(k) && !(isAppearance && k === 'appearance'));
      const sharedColour = [...coloursIn(candidate)].some((c) => truthColours.has(c));
      if (sharedKind || sharedColour) continue;
      // Wrong statements differ from each other too, so no two say the same kind of thing.
      const signature = [...kinds].sort().join('+');
      if (usedKinds.includes(signature) && !isAppearance) continue;
      usedKinds.push(signature);
      wrong.push(candidate);
    }
    if (wrong.length < 2) return; // not enough honest wrong answers: leave the step unmarked
    const correct = Math.floor(random() * (wrong.length + 1));
    const statements = [...wrong];
    statements.splice(correct, 0, truth);
    choices.set(index, { statements, correct });
  });
  return choices;
}

/* ------------------------------------------------------------------ *
 * The marks
 * ------------------------------------------------------------------ */

const round1 = (n) => Math.round(n * 10) / 10;
const marks = (n) => `${round1(n)} ${round1(n) === 1 ? 'mark' : 'marks'}`;

/**
 * One exam's record, filled in as the run goes and marked at the end.
 *
 * @param {object} experiment  the curated experiment
 * @param {Map}    choices     from observationChoices
 */
export function createExamSheet(experiment, choices) {
  const steps = experiment.steps.map(() => ({ done: false, wrong: 0, ahead: 0 }));
  const hazards = [];
  const readings = [];
  const picked = new Map();
  let result = null;

  return {
    /** How the runner judged an action, against the step that was current then. */
    noteJudgement(stepIndex, judgement) {
      const step = steps[stepIndex];
      if (!step || step.done) return;
      if (judgement === 'correct') step.done = true;
      else if (judgement === 'wrong') step.wrong += 1;
      else if (judgement === 'ahead') step.ahead += 1;
    },
    /** A technique hazard raised during the exam (stage 2.6). */
    noteHazard(hazard) {
      if (hazard?.technique) hazards.push(hazard.title);
    },
    /** A burette or cylinder reading the student typed (stage 2.5). */
    noteReading(reading) {
      if (reading?.readable) readings.push(reading);
    },
    /** The student's calculated answer, as the runner compared it. */
    noteResult(compared) {
      result = compared;
    },
    /** The statement the student picked at an observation step; they may change it until the end. */
    choose(stepIndex, statementIndex) {
      if (choices.has(stepIndex)) picked.set(stepIndex, statementIndex);
    },
    picked: (stepIndex) => (picked.has(stepIndex) ? picked.get(stepIndex) : null),
    choicesFor: (stepIndex) => choices.get(stepIndex) || null,

    /** The marks, each with its reason. */
    mark() {
      const hasCalculation = experiment.steps.some((s) => s.requiredAction?.type === 'enterResult');
      const marked = [...choices.keys()];
      let procedureOf = EXAM.PROCEDURE;
      let observationsOf = marked.length > 0 ? EXAM.OBSERVATIONS : 0;
      const calculationOf = hasCalculation ? EXAM.CALCULATION : 0;
      if (!hasCalculation) {
        procedureOf = marked.length > 0 ? 15 : 30;
        observationsOf = marked.length > 0 ? 15 : 0;
      } else if (marked.length === 0) {
        procedureOf += EXAM.OBSERVATIONS;
      }

      // Procedure.
      const share = procedureOf / steps.length;
      let procedure = 0;
      const procedureLines = experiment.steps.map((s, i) => {
        const record = steps[i];
        let got = 0;
        let how = 'not done';
        if (record.done && record.wrong === 0 && record.ahead === 0) { got = share; how = 'right first time'; }
        else if (record.done && record.ahead > 0) { got = share / 2; how = 'done out of order: a later step was tried first'; }
        else if (record.done) { got = share / 2; how = `done after ${record.wrong === 1 ? 'a wrong action' : `${record.wrong} wrong actions`}`; }
        procedure += got;
        return `Step ${s.n}: ${how}, ${marks(got)} of ${marks(share).replace(/ marks?$/, '')}.`;
      });
      if (hazards.length > 0) {
        const penalty = Math.min(procedure, hazards.length * EXAM.HAZARD_PENALTY);
        procedure -= penalty;
        procedureLines.push(`Unsafe: ${hazards.map((h) => h.charAt(0).toLowerCase() + h.slice(1)).join('; ')}. ${marks(penalty)} taken off.`);
      }

      // Observations.
      let observations = 0;
      const observationLines = [];
      if (observationsOf > 0) {
        const each = observationsOf / marked.length;
        for (const index of marked) {
          const { statements, correct } = choices.get(index);
          const n = experiment.steps[index].n;
          const pick = picked.get(index);
          if (pick === correct) {
            observations += each;
            observationLines.push(`Step ${n}: right, "${statements[correct]}" ${marks(each)}.`);
          } else if (pick === undefined) {
            observationLines.push(`Step ${n}: no statement picked. What was seen: "${statements[correct]}" 0 marks.`);
          } else {
            observationLines.push(`Step ${n}: you picked "${statements[pick]}" What was seen: "${statements[correct]}" 0 marks.`);
          }
        }
      }
      const observationSteps = experiment.steps.filter((s) => s.requiredAction?.type === 'recordObservation').length;
      if (observationSteps > marked.length) {
        observationLines.push(`${observationSteps - marked.length} of ${observationSteps} observation steps are recorded in your notebook but not marked: the lab has no curated statement to check them against.`);
      }

      // Calculation.
      let calculation = 0;
      const calculationLines = [];
      if (calculationOf > 0) {
        if (readings.length > 0) {
          const right = readings.filter((r) => r.verdict === 'right').length;
          const got = (EXAM.READINGS * right) / readings.length;
          calculation += got;
          calculationLines.push(`Readings: ${right} of ${readings.length} right, to the right precision. ${marks(got)} of ${EXAM.READINGS}.`);
        } else {
          calculationLines.push(`Readings: none was entered. 0 marks of ${EXAM.READINGS}.`);
        }
        if (result && typeof result.differencePct === 'number') {
          const tolerance = result.tolerancePct;
          let got = 0;
          if (result.differencePct <= tolerance) got = EXAM.ANSWER;
          else if (result.differencePct <= tolerance * 2) got = EXAM.ANSWER / 2;
          calculation += got;
          calculationLines.push(`Answer: ${result.differencePct.toFixed(1)}% from the true value, against ${tolerance}% allowed. ${marks(got)} of ${EXAM.ANSWER}.`);
        } else {
          calculationLines.push(`Answer: none was given. 0 marks of ${EXAM.ANSWER}.`);
        }
      }

      const sections = [
        { id: 'procedure', title: 'Procedure', got: round1(procedure), of: procedureOf, lines: procedureLines },
      ];
      if (observationsOf > 0 || observationLines.length > 0) {
        sections.push({ id: 'observations', title: 'Observations', got: round1(observations), of: observationsOf, lines: observationLines });
      }
      if (calculationOf > 0) {
        sections.push({ id: 'calculation', title: 'Calculation', got: round1(calculation), of: calculationOf, lines: calculationLines });
      }
      const total = round1(procedure + observations + calculation);
      return {
        total,
        outOf: EXAM.OUT_OF,
        passMark: EXAM.PASS_MARK,
        passed: total >= EXAM.PASS_MARK,
        sections,
        markedObservations: marked.length,
        observationSteps,
      };
    },
  };
}

export default { EXAM, appearanceOf, observationChoices, createExamSheet };
