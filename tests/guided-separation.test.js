/**
 * guided-separation.test.js — stage 2.4.4: the three separation practicals
 * can be finished by doing what their own steps say, and the bench ends up
 * where the reference answer says it does.
 *
 * Each step is performed against the real engine, actions and runner,
 * the way a student would do it on the bench - including the parts the
 * runner does not judge, such as clamping the funnel above the dish and
 * letting the burner's clock boil the water away.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/core/engine.js';
import { createContainer } from '../src/core/container.js';
import { createActions } from '../src/core/actions.js';
import { createExperimentRunner, JUDGEMENT } from '../src/core/experiments.js';
import experimentData from '../src/data/experiments.json' with { type: 'json' };

const CAPACITY = { beaker: 250, filter_funnel: 60, dish: 60, round_flask: 250 };
const TICK_S = 0.4;

function lab(experimentId) {
  const engine = createEngine();
  const vessels = new Map();
  const experiment = experimentData.find((e) => e.id === experimentId);
  for (const type of experiment.apparatus) {
    if (CAPACITY[type]) {
      vessels.set(type, createContainer({ id: type, name: type.replace(/_/g, ' '), type, capacityMl: CAPACITY[type], getChemical: engine.getChemical }));
    }
  }
  const getContainer = (id) => vessels.get(id);
  const notebook = [];
  const actions = createActions({ getContainer, engine, onNotebookEntry: (e) => notebook.push(e.text) });
  const runner = createExperimentRunner({ experiments: experimentData, getContainer, getChemical: engine.getChemical });
  runner.start(experimentId);
  return { engine, vessels, actions, runner, notebook, experiment };
}

/** Does one step the way the student would, returning what the runner is told. */
function perform({ actions, vessels }, step, solidGrams) {
  const required = step.requiredAction;
  const id = required.containerType;
  switch (required.type) {
    case 'addChemical': {
      const amount = required.containerType === 'beaker' && solidGrams[required.chemicalId] !== undefined
        ? solidGrams[required.chemicalId]
        : required.minAmountMl ?? solidGrams[required.chemicalId] ?? 10;
      actions.addChemical(id, required.chemicalId, amount);
      // On the bench, liquid added to a clamped filter funnel runs through.
      if (id === 'filter_funnel') actions.filter('filter_funnel', 'dish');
      return { action: 'addChemical', containerId: id, chemicalId: required.chemicalId, amountMl: amount };
    }
    case 'stir':
      actions.stir(id);
      return { action: 'stir', containerId: id };
    case 'filter':
      // The funnel is clamped above the dish; the beaker is poured through.
      actions.filter('beaker', 'dish', { through: 'filter_funnel' });
      return { action: 'filter', containerId: 'filter_funnel', fromId: 'beaker', toId: 'dish' };
    case 'fitCondenser':
      actions.fitCondenser(id, 'beaker');
      return { action: 'fitCondenser', containerId: id, toId: 'beaker' };
    case 'setHeat':
      actions.setHeat(id, required.level ?? 3);
      return { action: 'setHeat', containerId: id, level: required.level ?? 3 };
    case 'recordObservation':
      return { action: 'recordObservation', text: 'Seen.' };
    default:
      throw new Error(`cannot perform ${required.type}`);
  }
}

/** Runs every step; `onStep` lets a test do what happens between steps. */
function runThrough(setup, solidGrams = {}, onStep = () => {}) {
  const judgements = [];
  for (let guard = 0; setup.runner.isRunning(); guard += 1) {
    if (guard > 30) throw new Error('did not finish');
    const step = setup.runner.getCurrentStep();
    const payload = perform(setup, step, solidGrams);
    onStep(step, setup);
    judgements.push(setup.runner.recordAction(payload).judgement);
  }
  return judgements;
}

/** The burner's clock: boil until nothing more comes off (or a limit). */
function boil({ actions, vessels }, id, tempC, untilMl = 0) {
  actions.warmTo(id, tempC);
  for (let t = 0; t < 2000; t += TICK_S) {
    if (vessels.get(id).getVolumeMl() <= untilMl) break;
    if (actions.boil(id, TICK_S).boiledMl === 0) break;
  }
}

test('separating sand and salt: every step is judged correct, and the salt comes back', () => {
  const setup = lab('exp_separate_sand_salt');
  // The amounts the instructions give: a few grams of each, about 30 mL of water.
  const judgements = runThrough(setup, { sio2_s: 3, nacl_s: 2, water_distilled: 30 }, (step, s) => {
    if (step.requiredAction.type === 'setHeat') boil(s, 'dish', 100);
  });
  assert.ok(judgements.every((j) => j === JUDGEMENT.CORRECT), judgements.join(', '));
  assert.equal(setup.vessels.get('filter_funnel').getContents().find((c) => c.id === 'sio2_s')?.amount, 3, 'the sand is on the paper');
  const salt = setup.vessels.get('dish').getContents().find((c) => c.id === 'nacl_s')?.amount ?? 0;
  // One small wash leaves about 0.01 g in the damp sand, as a real one does.
  assert.ok(salt > 1.98, `${salt} g of the 2 g of salt is back in the dish`);
  assert.ok(setup.notebook.some((line) => /crystals of sodium chloride formed/.test(line)));
});

test('copper(II) sulfate crystals: the excess oxide is filtered off, and blue crystals grow', () => {
  const setup = lab('exp_copper_sulfate_crystals');
  const judgements = runThrough(setup, { cuo_s: 2 }, (step, s) => {
    if (step.requiredAction.type === 'setHeat') {
      boil(s, 'dish', 100, 4);
      s.actions.setHeat('dish', 0);
      s.actions.warmTo('dish', 25);
    }
  });
  assert.ok(judgements.every((j) => j === JUDGEMENT.CORRECT), judgements.join(', '));
  assert.ok(setup.vessels.get('filter_funnel').has('cuo_s'), 'the black excess is on the paper');
  assert.ok(setup.vessels.get('dish').has('cuso4_5h2o_s'), 'blue crystals in the dish');
  assert.equal(setup.vessels.get('dish').has('cuso4_anhydrous_s'), false, 'not overheated to the white powder');
  assert.equal(setup.vessels.get('dish').has('h2so4_1m'), false, 'no acid left to spoil them');
});

test('distilling ethanol and water: ethanol comes over at 78 °C and the water stays', () => {
  const setup = lab('exp_distil_ethanol_water');
  const judgements = runThrough(setup, {}, (step, s) => {
    if (step.requiredAction.type === 'setHeat') boil(s, 'round_flask', 78);
  });
  assert.ok(judgements.every((j) => j === JUDGEMENT.CORRECT), judgements.join(', '));
  const receiver = setup.vessels.get('beaker');
  assert.ok(receiver.has('c2h5oh_aq'), 'ethanol collected');
  assert.equal(receiver.has('water_distilled'), false, 'the water stayed in the flask');
  assert.ok(setup.vessels.get('round_flask').has('water_distilled'));
  assert.ok(setup.notebook.some((line) => /distilling: ethanol boils off at 78 °C/.test(line)));
});
