/**
 * viva.test.js — the viva questions on the results page (BUILD_PHASE_2.md
 * stage 2.9.2). They are shown, not scored, so what matters is that each
 * one is honest: a real choice, the answer among the choices, an
 * explanation, and a web page somebody opened that covers it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const experiments = JSON.parse(readFileSync(new URL('../src/data/experiments.json', import.meta.url), 'utf8'));

test('every experiment has viva questions', () => {
  for (const experiment of experiments) {
    assert.ok(Array.isArray(experiment.viva) && experiment.viva.length >= 2, `${experiment.id} has fewer than 2 viva questions`);
  }
});

test('every viva question is a fair multiple choice with its answer among the choices', () => {
  for (const experiment of experiments) {
    for (const q of experiment.viva) {
      const where = `${experiment.id}: "${q.question}"`;
      assert.ok(q.question.endsWith('?'), `${where} is not worded as a question`);
      assert.equal(q.choices.length, 4, `${where} should offer four choices`);
      assert.equal(new Set(q.choices).size, 4, `${where} repeats a choice`);
      assert.ok(q.choices.includes(q.answer), `${where}: the answer is not a choice`);
      assert.ok(q.explanation.length > 20, `${where} needs an explanation`);
    }
  }
});

test('the right answer is not always in the same place', () => {
  const positions = new Set(experiments.flatMap((e) => e.viva.map((q) => q.choices.indexOf(q.answer))));
  assert.equal(positions.size, 4);
});

test('every viva question cites an opened web page, and says it is not yet checked against the notebook', () => {
  for (const experiment of experiments) {
    for (const q of experiment.viva) {
      const where = `${experiment.id}: "${q.question}"`;
      assert.ok(q.sources.length > 0, `${where} has no source`);
      for (const source of q.sources) {
        assert.match(source.url, /^https:\/\//, `${where}: a web source needs its url`);
        assert.match(source.checked, /^\d{4}-\d{2}-\d{2}$/);
        assert.deepEqual(source.covers, ['viva']);
      }
      // Nobody has checked these against the printed practical notebook yet.
      assert.equal(q.notebookChecked, false, `${where}: only a person with the notebook open may set this`);
    }
  }
});
