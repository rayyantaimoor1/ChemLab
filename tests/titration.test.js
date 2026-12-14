/**
 * titration.test.js — stage 2.2.5: a real quantitative titration.
 *
 * A sodium hydroxide of hidden concentration, phenolphthalein that follows
 * the flask's pH, a burette delivering acid drop by drop, and the student's
 * answer compared with the truth. BUILD_PHASE_2.md's check for the stage:
 * three titrations in a row give consistent titres that lead to the right
 * concentration.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, OUTCOME } from '../src/core/engine.js';
import { createContainer } from '../src/core/container.js';
import { createActions } from '../src/core/actions.js';
import { createExperimentRunner, STATUS, JUDGEMENT } from '../src/core/experiments.js';
import { indicatorReading, bandAt } from '../src/core/indicators.js';
import { describeAmounts } from '../src/core/amounts-notebook.js';
import { amountRows, limitingText } from '../src/ui/amounts-look.js';
import experimentData from '../src/data/experiments.json' with { type: 'json' };

function lab(concentrationM = 0.11) {
  const engine = createEngine();
  engine.setUnknownConcentration('naoh_unknown', concentrationM);
  const vessels = {};
  const notebook = [];
  const make = (id, name, type, capacityMl) => {
    vessels[id] = createContainer({ id, name, type, capacityMl, getChemical: engine.getChemical });
  };
  make('flask_1', 'Conical flask', 'flask', 250);
  make('burette_1', 'Burette', 'burette', 50);
  const actions = createActions({ getContainer: (id) => vessels[id], engine, onNotebookEntry: (e) => notebook.push(e.text) });
  const colour = (id) => indicatorReading(vessels[id].snapshot(), engine.getChemical)?.colorName ?? null;
  return { engine, vessels, notebook, actions, colour, make };
}

/** Runs acid in until the pink just goes: fast, then a drop at a time. Returns the titre. */
function titrate({ actions, colour }, roughMl = null) {
  let titre = 0;
  while (colour('flask_1') !== 'colourless') {
    const fast = roughMl !== null && titre < roughMl - 1;
    titre += actions.pour('burette_1', 'flask_1', fast ? 0.5 : 0.05).poured;
    if (titre > 50) throw new Error('never reached the end point');
  }
  return Math.round(titre * 100) / 100;
}

/* ---------------- the indicator ---------------- */

test('phenolphthalein follows its curated bands: colourless, pale pink, pink', () => {
  const { engine } = lab();
  const phenolphthalein = engine.getChemical('phenolphthalein_1pct');
  assert.equal(bandAt(phenolphthalein, 7).colorName, 'colourless');
  assert.equal(bandAt(phenolphthalein, 8.2).colorName, 'colourless');
  assert.equal(bandAt(phenolphthalein, 9).colorName, 'pale pink');
  assert.equal(bandAt(phenolphthalein, 13).colorName, 'pink');
  assert.equal(bandAt(phenolphthalein, null), null, 'no pH, no colour');
});

test('an indicator takes no part in reactions: with acid alone it is not "not available yet"', () => {
  const { engine } = lab();
  const result = engine.react(['hcl_0_1m', 'phenolphthalein_1pct']);
  assert.equal(result.outcome, OUTCOME.NO_REACTION);
  assert.equal(engine.getUnknownCombinations().length, 0);
});

test('drops of indicator in the alkali turn pink, and do not disturb the pH', () => {
  const { actions, vessels, colour } = lab();
  actions.addChemical('flask_1', 'naoh_unknown', 25);
  const pH = vessels.flask_1.getPH();
  const added = actions.addChemical('flask_1', 'phenolphthalein_1pct', 0.1);
  assert.equal(vessels.flask_1.getPH(), pH);
  assert.equal(colour('flask_1'), 'pink');
  assert.match(added.notebookText, /The phenolphthalein indicator turned pink\.$/);
  assert.doesNotMatch(added.notebookText, /No observable change/, 'the pink IS an observable change');
});

test('in acid the indicator stays colourless, and the notebook says so', () => {
  const { actions } = lab();
  actions.addChemical('flask_1', 'hcl_0_1m', 10);
  const added = actions.addChemical('flask_1', 'phenolphthalein_1pct', 0.1);
  assert.match(added.notebookText, /The phenolphthalein indicator stayed colourless\./);
});

/* ---------------- the unknown ---------------- */

test('the unknown takes only one of its own curated concentrations', () => {
  const { engine } = lab();
  assert.throws(() => engine.setUnknownConcentration('naoh_unknown', 0.105), /not one of/);
  assert.throws(() => engine.setUnknownConcentration('hcl_1m', 1), /not one of/);
  const curated = engine.getAllChemicals().find((c) => c.id === 'naoh_unknown').unknownConcentrationM;
  for (const r of [0, 0.3, 0.6, 0.99]) {
    const picked = engine.pickUnknownConcentrations(() => r);
    assert.ok(curated.includes(picked.naoh_unknown));
    assert.equal(engine.getChemical('naoh_unknown').concentrationM, picked.naoh_unknown);
  }
});

test('nothing a student reads gives the unknown\'s moles away', () => {
  const { actions, vessels, engine } = lab(0.1);
  actions.addChemical('flask_1', 'naoh_unknown', 25);
  const result = actions.addChemical('flask_1', 'hcl_0_1m', 10); // the alkali is in excess
  assert.match(result.notebookText, /sodium hydroxide, unknown concentration was in excess, and some of it is left\./);
  assert.doesNotMatch(result.notebookText, /mmol/);
  const rows = Object.fromEntries(amountRows(
    vessels.flask_1.getContents().map((c) => ({ chemicalId: c.id, amount: c.amount, unit: c.unit, mol: c.mol })),
    engine.getChemical,
  ));
  assert.match(rows['Sodium hydroxide, unknown concentration'], /mmol unknown/);
  assert.equal(describeAmounts({ usedUp: ['hcl_0_1m'], leftOver: [{ id: 'naoh_unknown', mol: 0.0015 }] }, engine.getChemical).includes('1.5'), false);
});

/* ---------------- the titration ---------------- */

test('three titrations in a row give the same titre, which leads to the true concentration', () => {
  for (const concentrationM of [0.08, 0.09, 0.1, 0.11, 0.12]) {
    const titres = [];
    for (let run = 0; run < 3; run += 1) {
      const bench = lab(concentrationM);
      bench.actions.addChemical('burette_1', 'hcl_0_1m', 50);
      bench.actions.addChemical('flask_1', 'naoh_unknown', 25);
      bench.actions.addChemical('flask_1', 'phenolphthalein_1pct', 0.1);
      titres.push(titrate(bench, run === 0 ? null : titres[0]));
    }
    assert.equal(new Set(titres).size, 1, `titres agree: ${titres.join(', ')}`);
    const calculated = (0.1 * titres[0]) / 25;
    assert.ok(Math.abs(calculated - concentrationM) / concentrationM <= 0.02, `${calculated} from ${concentrationM}`);
  }
});

test('the pink goes within a drop of the equivalence point, and the notebook writes it down', () => {
  const bench = lab(0.1);
  bench.actions.addChemical('burette_1', 'hcl_0_1m', 50);
  bench.actions.addChemical('flask_1', 'naoh_unknown', 25);
  bench.actions.addChemical('flask_1', 'phenolphthalein_1pct', 0.1);
  bench.actions.pour('burette_1', 'flask_1', 24.9);
  assert.notEqual(bench.colour('flask_1'), 'colourless', 'still pink a little short of the end point');
  assert.ok(bench.vessels.flask_1.getPH() > 10);
  bench.actions.pour('burette_1', 'flask_1', 0.05);
  bench.actions.pour('burette_1', 'flask_1', 0.05);
  assert.equal(bench.colour('flask_1'), 'colourless');
  assert.match(bench.notebook.join('\n'), /The (pink|pale pink) colour of the phenolphthalein indicator disappeared\./);
  assert.doesNotMatch(bench.notebook.at(-1), /no visible change/i);
  // One more drop: acid in excess, and the indicator stays colourless.
  bench.actions.pour('burette_1', 'flask_1', 0.05);
  assert.ok(bench.vessels.flask_1.getPH() < 7);
  assert.equal(bench.colour('flask_1'), 'colourless');
});

/* ---------------- the guided experiment ---------------- */

test('the guided titration runs end to end, and compares the answer within 2%', () => {
  const bench = lab(0.11);
  const runner = createExperimentRunner({
    experiments: experimentData,
    getContainer: (id) => bench.vessels[id],
    getChemical: bench.engine.getChemical,
    onNotebookEntry: (e) => bench.notebook.push(e.text),
  });
  runner.start('exp_acid_base_titration');
  const flaskIds = ['flask_1', 'flask_2', 'flask_3'];
  bench.make('flask_2', 'Conical flask', 'flask', 250);
  bench.make('flask_3', 'Conical flask', 'flask', 250);

  const judge = (action) => {
    const judged = runner.recordAction(action);
    assert.notEqual(judged.judgement, JUDGEMENT.WRONG, judged.message);
    return judged;
  };
  // A careful student reads the burette at eye level, to two decimal
  // places: what the scale truly shows (stage 2.5).
  const read = () => {
    const truth = (50 - bench.vessels.burette_1.getVolumeMl()).toFixed(2);
    const result = bench.actions.readScale('burette_1', truth, { eye: 'level' });
    judge({ action: 'enterReading', containerId: 'burette_1', reading: result.reading, endPoint: result.endPoint, eye: 'level' });
    return Number(truth);
  };
  const titres = [];
  bench.actions.addChemical('burette_1', 'hcl_0_1m', 50);
  judge({ action: 'addChemical', containerId: 'burette_1', chemicalId: 'hcl_0_1m', amountMl: 50 });
  for (const [run, flask] of flaskIds.entries()) {
    bench.actions.addChemical(flask, 'naoh_unknown', 25);
    judge({ action: 'addChemical', containerId: flask, chemicalId: 'naoh_unknown', amountMl: 25 });
    bench.actions.addChemical(flask, 'phenolphthalein_1pct', 0.1);
    judge({ action: 'addChemical', containerId: flask, chemicalId: 'phenolphthalein_1pct', amountMl: 0.1 });
    if (run > 0) bench.actions.addChemical('burette_1', 'hcl_0_1m', 50 - bench.vessels.burette_1.getVolumeMl()); // top up
    const start = read();
    while (indicatorReading(bench.vessels[flask].snapshot(), bench.engine.getChemical).colorName !== 'colourless') {
      bench.actions.pour('burette_1', flask, 0.05);
      judge({ action: 'pour', fromId: 'burette_1', toId: flask, amountMl: 0.05 });
    }
    titres.push(read() - start);
  }
  const average = titres.reduce((a, b) => a + b, 0) / titres.length;
  const answer = Math.round(((0.1 * average) / 25) * 1000) / 1000;
  judge({ action: 'enterResult', value: answer });

  const state = runner.getState();
  assert.equal(state.status, STATUS.COMPLETE);
  assert.equal(state.result.truth, 0.11);
  assert.equal(state.result.within, true);
  assert.match(bench.notebook.join('\n'), /You calculated the concentration of the sodium hydroxide as 0\.11 M\. The true value was 0\.11 M: your answer is 0\.0% away, within the 2% allowed/);
});

test('an answer outside 2% is said to be outside, with the true value', () => {
  const engine = createEngine();
  engine.setUnknownConcentration('naoh_unknown', 0.1);
  const notebook = [];
  const runner = createExperimentRunner({
    experiments: [{
      id: 'x', title: 'x', level: 'fsc', objective: 'o', apparatus: [], reagents: ['naoh_unknown'], expectedResult: {}, theory: 't',
      steps: [{ n: 1, instruction: 'Enter it.', hint: 'h', onWrongAction: 'w',
        requiredAction: { type: 'enterResult', chemicalId: 'naoh_unknown', quantity: 'concentrationM', unit: 'M', label: 'the concentration', tolerancePct: 2 } }],
    }],
    getChemical: engine.getChemical,
    onNotebookEntry: (e) => notebook.push(e.text),
  });
  runner.start('x');
  assert.equal(runner.recordAction({ action: 'enterResult', value: 'abc' }).judgement, JUDGEMENT.WRONG);
  runner.recordAction({ action: 'enterResult', value: 0.104 });
  assert.equal(runner.getState().result.within, false);
  // Within three times the allowance is a near-miss (stage 2.5); with no
  // reading taken there is nothing about technique to blame.
  assert.equal(runner.getState().result.nearMiss, true);
  assert.match(notebook.join('\n'), /as 0\.104 M\. The true value was 0\.1 M: your answer is 4\.0% away, outside the 2% allowed - a near-miss\. Your readings and end points were all good, so check the calculation\./);
});

test('an answer far outside the allowance is not a near-miss', () => {
  const engine = createEngine();
  engine.setUnknownConcentration('naoh_unknown', 0.1);
  const runner = createExperimentRunner({
    experiments: [{
      id: 'x', title: 'x', level: 'fsc', objective: 'o', apparatus: [], reagents: ['naoh_unknown'], expectedResult: {}, theory: 't',
      steps: [{ n: 1, instruction: 'Enter it.', hint: 'h', onWrongAction: 'w',
        requiredAction: { type: 'enterResult', chemicalId: 'naoh_unknown', quantity: 'concentrationM', unit: 'M', label: 'the concentration', tolerancePct: 2 } }],
    }],
    getChemical: engine.getChemical,
  });
  runner.start('x');
  runner.recordAction({ action: 'enterResult', value: 0.13 });
  assert.equal(runner.getState().result.nearMiss, false);
  assert.doesNotMatch(runner.getState().result.text, /near-miss/);
});

test('filling the burette in two pours meets "at least 30 mL" as well as one pour does', () => {
  const bench = lab(0.1);
  const runner = createExperimentRunner({ experiments: experimentData, getContainer: (id) => bench.vessels[id], getChemical: bench.engine.getChemical });
  runner.start('exp_acid_base_titration');
  bench.actions.addChemical('burette_1', 'hcl_0_1m', 25);
  const first = runner.recordAction({ action: 'addChemical', containerId: 'burette_1', chemicalId: 'hcl_0_1m', amountMl: 25 });
  assert.equal(first.judgement, JUDGEMENT.WRONG);
  assert.match(first.message, /in all/);
  bench.actions.addChemical('burette_1', 'hcl_0_1m', 25);
  const second = runner.recordAction({ action: 'addChemical', containerId: 'burette_1', chemicalId: 'hcl_0_1m', amountMl: 25 });
  assert.equal(second.judgement, JUDGEMENT.CORRECT);
});

/* ---------------- technique (stage 2.5) ---------------- */

/**
 * Runs the guided titration three times. `careful` reads at eye level to
 * two decimal places and adds the acid a drop at a time; careless runs the
 * acid in 1.5 mL at a time to the end and reads from above, carelessly.
 */
function guidedTitration(careful) {
  const bench = lab(0.11);
  const runner = createExperimentRunner({
    experiments: experimentData,
    getContainer: (id) => bench.vessels[id],
    getChemical: bench.engine.getChemical,
    onNotebookEntry: (e) => bench.notebook.push(e.text),
  });
  runner.start('exp_acid_base_titration');
  bench.make('flask_2', 'Conical flask', 'flask', 250);
  bench.make('flask_3', 'Conical flask', 'flask', 250);
  const judge = (action) => runner.recordAction(action);
  const read = (typed, eye) => {
    const result = bench.actions.readScale('burette_1', typed, { eye });
    judge({ action: 'enterReading', containerId: 'burette_1', reading: result.reading, endPoint: result.endPoint, eye });
    return Number(typed);
  };
  const truth = () => 50 - bench.vessels.burette_1.getVolumeMl();
  bench.actions.addChemical('burette_1', 'hcl_0_1m', 50);
  judge({ action: 'addChemical', containerId: 'burette_1', chemicalId: 'hcl_0_1m', amountMl: 50 });
  const titres = [];
  for (const [run, flask] of ['flask_1', 'flask_2', 'flask_3'].entries()) {
    bench.actions.addChemical(flask, 'naoh_unknown', 25);
    judge({ action: 'addChemical', containerId: flask, chemicalId: 'naoh_unknown', amountMl: 25 });
    bench.actions.addChemical(flask, 'phenolphthalein_1pct', 0.1);
    judge({ action: 'addChemical', containerId: flask, chemicalId: 'phenolphthalein_1pct', amountMl: 0.1 });
    if (run > 0) bench.actions.addChemical('burette_1', 'hcl_0_1m', 50 - bench.vessels.burette_1.getVolumeMl());
    // Careless: "0" for 0.00 - the right number, written too coarsely.
    const start = read(careful ? truth().toFixed(2) : String(Math.round(truth())), careful ? 'level' : 'above');
    const step = careful ? 0.05 : 1.5;
    while (indicatorReading(bench.vessels[flask].snapshot(), bench.engine.getChemical).colorName !== 'colourless') {
      bench.actions.pour('burette_1', flask, step);
      judge({ action: 'pour', fromId: 'burette_1', toId: flask, amountMl: step });
    }
    // Careless: read from above, a tenth out, and to one decimal place.
    const final = read(careful ? truth().toFixed(2) : (truth() - 0.1).toFixed(1), careful ? 'level' : 'above');
    titres.push(final - start);
  }
  const average = titres.reduce((a, b) => a + b, 0) / titres.length;
  judge({ action: 'enterResult', value: Math.round(((0.1 * average) / 25) * 10000) / 10000 });
  return { result: runner.getState().result, notebook: bench.notebook.join('\n') };
}

test('a careful titration matches the reference, with nothing to improve', () => {
  const { result } = guidedTitration(true);
  assert.equal(result.within, true);
  assert.deepEqual(result.reasons, []);
});

test('a careless titration is a near-miss, and says why', () => {
  const { result, notebook } = guidedTitration(false);
  assert.equal(result.within, false);
  assert.equal(result.nearMiss, true, result.text);
  const why = result.reasons.join(' ');
  assert.match(why, /written to the wrong precision/);
  assert.match(why, /did not match the scale.*parallax/);
  assert.match(why, /You ran past the end point in titrations 1 \(about \d+ drops, [\d.]+ mL\), 2 \(.*\) and 3 \(.*\), so those titres were too large/);
  assert.match(notebook, /a near-miss\. Why:/);
});

test('reading the burette never tells the student where the end point was', () => {
  const { notebook } = guidedTitration(false);
  const readingLines = notebook.split('\n').filter((line) => line.startsWith('You read the Burette'));
  assert.ok(readingLines.length === 6);
  for (const line of readingLines) assert.doesNotMatch(line, /end point|drops? past|short/);
});

test('a burette reading is checked to its curated precision', () => {
  const bench = lab(0.11);
  bench.actions.addChemical('burette_1', 'hcl_0_1m', 40);
  const say = (typed, options) => bench.actions.readScale('burette_1', typed, options).notebookText;
  assert.match(say('10.00'), /Right, and written to the 0\.05 mL a burette is read to/);
  assert.match(say('10.0'), /right reading, but write it to the 0\.05 mL a burette is read to: 10\.00 mL/);
  assert.match(say('10.02'), /read only to the nearest 0\.05 mL/);
  assert.match(say('9.80'), /true reading is 10\.00 mL: yours is 0\.20 mL too low\.$/);
  // Parallax is named only when the reading is what the scale showed from there.
  assert.match(say('9.95', { eye: 'above', seen: 9.95 }), /that is parallax/);
  assert.doesNotMatch(say('7.00', { eye: 'above', seen: 9.95 }), /parallax/);
  assert.match(say('ten'), /write it as a number, such as 10\.00 mL/);
});

/* ---------------- nothing gives the titre away (stage 2.5) ---------------- */

test('running past the end point does not state the acid left over, which would give the titre away', () => {
  const { actions } = lab(0.1);
  actions.addChemical('flask_1', 'naoh_unknown', 25);
  const result = actions.addChemical('flask_1', 'hcl_0_1m', 26); // 1 mL past
  assert.match(result.notebookText, /hydrochloric acid, 0\.1 M \(standard\) was in excess, and some of it is left\./i);
  assert.doesNotMatch(result.notebookText, /mmol|0\.1 mmol/);
});

test('a flask made from the unknown shows no amounts at all, only the unknown\'s own note', () => {
  const { actions, vessels, engine } = lab(0.1);
  actions.addChemical('flask_1', 'naoh_unknown', 25);
  actions.addChemical('flask_1', 'hcl_0_1m', 30);
  const rows = Object.fromEntries(amountRows(
    vessels.flask_1.getContents().map((c) => ({ chemicalId: c.id, amount: c.amount, unit: c.unit, mol: c.mol })),
    engine.getChemical,
    { hideAll: true },
  ));
  for (const words of Object.values(rows)) assert.doesNotMatch(words, /\d/);
  assert.equal(limitingText({ usedUp: ['naoh_unknown'], leftOver: [{ id: 'hcl_0_1m', mol: 0.0005 }] }, engine.getChemical)
    .includes('0.5'), false);
});
