/**
 * The practical exam (BUILD_PHASE_2.md stage 2.9.1): the owner-approved
 * marking scheme and the observation choices. See docs/STAGE_2_9_DESIGN.md.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { engine } from '../src/core/engine.js';
import { EXAM, NO_CHANGE, appearanceOf, observationChoices, createExamSheet } from '../src/core/exam.js';

const read = (file) => JSON.parse(readFileSync(new URL(`../src/data/${file}`, import.meta.url), 'utf8'));
const experiments = read('experiments.json');
const reactions = read('reactions.json');
const chemicals = read('chemicals.json');
const catalogue = { reactionIds: reactions.map((r) => r.id), chemicals };

test('the approved scheme adds up: out of 30, a pass at 33%', () => {
  assert.equal(EXAM.PROCEDURE + EXAM.OBSERVATIONS + EXAM.CALCULATION, EXAM.OUT_OF);
  assert.equal(EXAM.READINGS + EXAM.ANSWER, EXAM.CALCULATION);
  assert.equal(EXAM.PASS_MARK, Math.ceil(EXAM.OUT_OF * 0.33));
});

test('a substance looks like its curated colour and clarity', () => {
  assert.equal(appearanceOf({ state: 'aqueous', colorName: 'colourless', clarity: 'clear' }), 'A clear, colourless solution.');
  assert.equal(appearanceOf({ state: 'aqueous', colorName: 'blue-black', clarity: 'opaque' }), 'An opaque, blue-black solution.');
  assert.equal(appearanceOf({ state: 'solid', colorName: 'white' }), 'A white solid.');
  assert.equal(appearanceOf({ state: 'aqueous' }), null, 'no curated colour, no statement');
});

test('every observe field names something real, on an observation step', () => {
  for (const experiment of experiments) {
    for (const step of experiment.steps) {
      if (!step.observe) continue;
      assert.equal(step.requiredAction.type, 'recordObservation', `${experiment.id} step ${step.n}: observe is only for observation steps`);
      const keys = Object.keys(step.observe);
      assert.equal(keys.length, 1, `${experiment.id} step ${step.n}: observe names one reaction or one chemical`);
      if (step.observe.reaction) {
        const rule = engine.getReaction(step.observe.reaction);
        assert.ok(rule, `${experiment.id} step ${step.n}: no reaction ${step.observe.reaction}`);
        // What it observes comes from this experiment's own reagents, or
        // from what one of its reactions makes, or from the air and water.
        const made = new Set(['water_distilled', 'o2_g']);
        for (const r of reactions) {
          if ((r.reactants || []).every((id) => experiment.reagents.includes(id) || id === 'water_distilled' || id === 'o2_g')) {
            for (const p of r.products || []) made.add(p);
          }
        }
        for (const id of rule.reactants) {
          assert.ok(experiment.reagents.includes(id) || made.has(id), `${experiment.id} step ${step.n}: ${step.observe.reaction} needs ${id}, which this experiment never has`);
        }
      } else {
        assert.ok(engine.getChemical(step.observe.chemical)?.colorName, `${experiment.id} step ${step.n}: ${step.observe.chemical} has no curated colour`);
      }
    }
  }
});

test('every marked observation step gets an honest choice', () => {
  let marked = 0;
  for (const experiment of experiments) {
    const choices = observationChoices(experiment, engine, catalogue);
    experiment.steps.forEach((step, index) => {
      if (!step.observe) {
        assert.ok(!choices.has(index), `${experiment.id} step ${step.n} has choices but no curated truth`);
        return;
      }
      const choice = choices.get(index);
      assert.ok(choice, `${experiment.id} step ${step.n}: not enough honest wrong statements`);
      marked += 1;
      const truth = step.observe.reaction
        ? (engine.getReaction(step.observe.reaction).noReaction ? NO_CHANGE : engine.observationFor(step.observe.reaction))
        : appearanceOf(engine.getChemical(step.observe.chemical));
      assert.equal(choice.statements[choice.correct], truth);
      assert.ok(choice.statements.length >= 3 && choice.statements.length <= EXAM.CHOICES);
      assert.equal(new Set(choice.statements).size, choice.statements.length, 'no statement twice');
      // Nothing about temperature: it is measured, not seen.
      for (const statement of choice.statements) assert.doesNotMatch(statement, /°C/);
    });
  }
  assert.ok(marked >= 30, `only ${marked} observation steps are marked`);
});

test('the choices are the same every time, and the right answer moves about', () => {
  const positions = new Set();
  for (const experiment of experiments) {
    const first = observationChoices(experiment, engine, catalogue);
    const second = observationChoices(experiment, engine, catalogue);
    assert.deepEqual([...first], [...second]);
    for (const { correct } of first.values()) positions.add(correct);
  }
  assert.ok(positions.size >= 3, 'the right statement is not always in the same place');
});

test('no wrong statement is something the same experiment observes', () => {
  for (const experiment of experiments) {
    const choices = observationChoices(experiment, engine, catalogue);
    const truths = new Set([...choices.values()].map((c) => c.statements[c.correct]));
    for (const { statements, correct } of choices.values()) {
      statements.forEach((statement, i) => {
        if (i !== correct) assert.ok(!truths.has(statement), `${experiment.id}: "${statement}" is true in this experiment`);
      });
    }
  }
});

/* ------------------------------------------------------------------ *
 * The marks
 * ------------------------------------------------------------------ */

const titration = experiments.find((e) => e.id === 'exp_acid_base_titration');
const leadIodide = experiments.find((e) => e.id === 'exp_precipitation_lead_iodide');

function perfectRun(experiment, sheet, choices) {
  experiment.steps.forEach((_, i) => sheet.noteJudgement(i, 'correct'));
  for (const [index, { correct }] of choices) sheet.choose(index, correct);
}

test('a perfect run with no calculation scores 30: procedure 15, observations 15', () => {
  const choices = observationChoices(leadIodide, engine, catalogue);
  const sheet = createExamSheet(leadIodide, choices);
  perfectRun(leadIodide, sheet, choices);
  const marks = sheet.mark();
  assert.equal(marks.total, 30);
  assert.ok(marks.passed);
  assert.deepEqual(marks.sections.map((s) => [s.id, s.got, s.of]), [['procedure', 15, 15], ['observations', 15, 15]]);
});

test('a wrong action or a step out of order halves that step; a hazard takes a mark off', () => {
  const choices = observationChoices(leadIodide, engine, catalogue);
  const sheet = createExamSheet(leadIodide, choices);
  const share = 15 / leadIodide.steps.length;
  sheet.noteJudgement(0, 'wrong');
  sheet.noteJudgement(0, 'correct');
  sheet.noteJudgement(1, 'ahead');
  for (let i = 1; i < leadIodide.steps.length; i += 1) sheet.noteJudgement(i, 'correct');
  sheet.noteHazard({ technique: true, title: 'Liquid spilled over the brim' });
  sheet.noteHazard({ title: 'A reaction hazard, not about technique' });
  const procedure = sheet.mark().sections.find((s) => s.id === 'procedure');
  assert.equal(procedure.got, Math.round((15 - share - 1) * 10) / 10);
  assert.match(procedure.lines[0], /after a wrong action/);
  assert.match(procedure.lines[1], /out of order/);
  assert.match(procedure.lines.at(-1), /^Unsafe: liquid spilled over the brim\. 1 mark taken off\.$/);
});

test('an exam ended early scores nothing for the steps not done', () => {
  const choices = observationChoices(leadIodide, engine, catalogue);
  const sheet = createExamSheet(leadIodide, choices);
  sheet.noteJudgement(0, 'correct');
  const marks = sheet.mark();
  assert.equal(marks.sections[0].got, Math.round((15 / leadIodide.steps.length) * 10) / 10);
  assert.ok(!marks.passed);
  assert.match(marks.sections[1].lines.join(' '), /no statement picked/);
});

test('the titration: readings 3 and the answer 6, by the curated tolerance', () => {
  const choices = observationChoices(titration, engine, catalogue);
  const mark = (differencePct, verdicts) => {
    const sheet = createExamSheet(titration, choices);
    perfectRun(titration, sheet, choices);
    for (const verdict of verdicts) sheet.noteReading({ readable: true, verdict });
    sheet.noteReading({ readable: false });
    sheet.noteResult({ differencePct, tolerancePct: 2 });
    return sheet.mark().sections.find((s) => s.id === 'calculation');
  };
  assert.equal(mark(1, ['right', 'right']).got, 9);
  assert.equal(mark(3, ['right', 'right']).got, 6, 'within twice the tolerance: half the answer marks');
  assert.equal(mark(5, ['right', 'right']).got, 3);
  assert.equal(mark(1, ['right', 'precision', 'misread']).got, 7);
  const sheet = createExamSheet(titration, choices);
  perfectRun(titration, sheet, choices);
  assert.match(sheet.mark().sections.find((s) => s.id === 'calculation').lines.join(' '), /none was given/);
});

test('an observation step with no curated truth is recorded, not marked, and the result says so', () => {
  const distil = experiments.find((e) => e.id === 'exp_distil_ethanol_water');
  const sheet = createExamSheet(distil, observationChoices(distil, engine, catalogue));
  distil.steps.forEach((_, i) => sheet.noteJudgement(i, 'correct'));
  const marks = sheet.mark();
  assert.equal(marks.total, 30, 'with nothing to mark, procedure takes all 30');
  assert.match(marks.sections.map((s) => s.lines.join(' ')).join(' '), /1 of 1 observation steps are recorded in your notebook but not marked/);
});
