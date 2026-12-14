/**
 * separation.test.js — stage 2.4.2: filtration, evaporation and
 * crystallisation, distillation, and the separating funnel.
 *
 * BUILD_PHASE_2.md's check for the stage is the first test: a student can
 * make lead iodide, filter it, wash it and see a clean yellow residue. The
 * rest hold the design's promises (docs/STAGE_2_4_DESIGN.md): a separation
 * only moves what is there - every mole is accounted for - and what
 * dissolves, crystallises, boils or layers comes only from curated data.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, OUTCOME } from '../src/core/engine.js';
import { createContainer } from '../src/core/container.js';
import { createActions } from '../src/core/actions.js';
import { solubilityAt, whatBoils, crystalPlan, layersIn, DAMP_ML, BOIL_ML_PER_S } from '../src/core/separation.js';
import { mouthOf, MOUTH } from '../src/core/gas-transfer.js';

const TICK_S = 0.4;

function bench() {
  const engine = createEngine();
  const vessels = {};
  const notebook = [];
  const make = (id, name, capacityMl = 250) => {
    vessels[id] = createContainer({ id, name, capacityMl, getChemical: engine.getChemical });
    return vessels[id];
  };
  const actions = createActions({ getContainer: (id) => vessels[id], engine, onNotebookEntry: (e) => notebook.push(e.text) });
  return { engine, vessels, notebook, actions, make };
}

const item = (vessel, id) => vessel.getContents().find((c) => c.id === id) ?? null;
const grams = (vessel, id) => item(vessel, id)?.amount ?? 0;
const mol = (vessel, id) => (vessel.getMolesById?.() ?? {})[id] ?? 0;

/** Boils a vessel on the clock until it stops losing liquid (or a limit). */
function boilFor(actions, vessel, seconds) {
  for (let t = 0; t < seconds; t += TICK_S) {
    const { boiledMl } = actions.boil(vessel.id, TICK_S);
    if (boiledMl === 0) break;
  }
}

/* ------------------------------------------------------------------ *
 * The stage's check: lead iodide, filtered, washed, clean
 * ------------------------------------------------------------------ */

test('lead iodide can be made, filtered, washed and left as a clean yellow residue', () => {
  const { actions, vessels, make, notebook, engine } = bench();
  const funnel = make('funnel', 'Filter funnel', 100);
  const below = make('beaker', 'Beaker');

  // 10 mL of each 0.1 M solution: 1 mmol of lead ions, 1 mmol of iodide -
  // the iodide runs out first, giving 0.5 mmol of lead iodide.
  actions.addChemical('funnel', 'pbno3_0_1m', 10);
  actions.addChemical('funnel', 'ki_0_1m', 10);
  const made = grams(funnel, 'pbi2_s');
  assert.ok(made > 0.2, `lead iodide precipitated (${made} g)`);
  assert.ok(funnel.has('kno3_aq'), 'potassium nitrate is left in solution');

  // Filter: the solution runs through, the yellow solid stays - damp.
  const first = actions.filter('funnel', 'beaker');
  assert.ok(Math.abs(funnel.getVolumeMl() - DAMP_ML) < 0.01, 'the residue holds half a millilitre of filtrate');
  assert.ok(below.has('kno3_aq'), 'the filtrate carries the potassium nitrate');
  assert.equal(grams(funnel, 'pbi2_s'), made, 'not a speck of the solid went through');
  assert.match(first.notebookText, /still damp with the filtrate/);

  // Wash with distilled water, twice. The engine must not call the damp
  // residue plus water "not available yet".
  for (let wash = 0; wash < 2; wash += 1) {
    const added = actions.addChemical('funnel', 'water_distilled', 10);
    assert.notEqual(added.engineResult.outcome, OUTCOME.UNKNOWN, `wash ${wash + 1} is a known mixture`);
    actions.filter('funnel', 'beaker');
  }
  assert.match(notebook.at(-1), /washed clean/);
  assert.equal(grams(funnel, 'pbi2_s'), made, 'washing lost none of the lead iodide');
  const dissolved = funnel.getContents().filter((c) => engine.getChemical(c.id)?.state === 'aqueous');
  assert.ok(dissolved.every((c) => !(c.mol > 1e-6)), 'nothing dissolved is left on the paper');
  assert.equal(engine.getChemical('pbi2_s').colorName, 'bright yellow', 'and what is left is yellow');
});

test('filtering keeps every mole: what left the funnel is in the beaker', () => {
  const { actions, vessels, make } = bench();
  const funnel = make('funnel', 'Filter funnel', 100);
  make('beaker', 'Beaker');
  actions.addChemical('funnel', 'pbno3_0_1m', 10);
  actions.addChemical('funnel', 'ki_0_1m', 10);
  const before = mol(funnel, 'kno3_aq');
  actions.filter('funnel', 'beaker');
  const after = mol(funnel, 'kno3_aq') + mol(vessels.beaker, 'kno3_aq');
  assert.ok(Math.abs(after - before) < 1e-9, `${after} mol against ${before} mol`);
});

test('filtering a liquid with no solid in it leaves nothing on the paper', () => {
  const { actions, make } = bench();
  const funnel = make('funnel', 'Filter funnel', 100);
  make('beaker', 'Beaker');
  actions.addChemical('funnel', 'nacl_1m', 10);
  const result = actions.filter('funnel', 'beaker');
  assert.equal(funnel.getVolumeMl(), 0);
  assert.match(result.notebookText, /no solid in it/);
});

/* ------------------------------------------------------------------ *
 * Sand and salt: dissolve, filter, evaporate
 * ------------------------------------------------------------------ */

test('sand and salt: the salt dissolves, the sand is filtered off, and evaporating gives the salt back', () => {
  const { actions, vessels, make, notebook } = bench();
  make('beaker', 'Beaker');
  make('funnel', 'Filter funnel', 100);
  const dish = make('dish', 'Evaporating dish', 100);

  actions.addChemical('beaker', 'sio2_s', 3);
  actions.addChemical('beaker', 'nacl_s', 2);
  actions.addChemical('beaker', 'water_distilled', 20);
  assert.ok(vessels.beaker.has('nacl_aq') && vessels.beaker.has('sio2_s'));
  assert.equal(actions.stir('beaker').engineResult.outcome, OUTCOME.NO_REACTION, 'sand in salt water is known to do nothing');

  actions.filter('beaker', 'dish', { through: 'funnel' });
  assert.equal(vessels.beaker.getContents().length, 0, 'the beaker was tipped out, sand and all');
  actions.addChemical('funnel', 'water_distilled', 5);
  actions.filter('funnel', 'dish');
  assert.equal(grams(vessels.funnel, 'sio2_s'), 3, 'the sand is on the paper');

  actions.setHeat('dish', 3);
  actions.warmTo('dish', 100);
  boilFor(actions, dish, 600);
  assert.equal(dish.getVolumeMl(), 0, 'boiled dry');
  const salt = grams(dish, 'nacl_s') + grams(vessels.funnel, 'nacl_s');
  // A trace stays in the washed sand; almost all of the 2 g comes back.
  assert.ok(salt > 1.99 && salt <= 2.000001, `${salt} g of salt back`);
  assert.ok(notebook.some((line) => /crystals of sodium chloride/.test(line)), 'the notebook saw crystals appear');
  assert.ok(notebook.some((line) => /boiled dry/.test(line)));
});

test('evaporation is paced by the burner and stops when the heat goes off', () => {
  const { actions, make } = bench();
  const dish = make('dish', 'Evaporating dish', 100);
  actions.addChemical('dish', 'nacl_1m', 20);
  actions.setHeat('dish', 1);
  actions.warmTo('dish', 100);
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} against ${b}`);
  close(actions.boil('dish', 10).boiledMl, BOIL_ML_PER_S[1] * 10);
  actions.setHeat('dish', 3);
  close(actions.boil('dish', 10).boiledMl, BOIL_ML_PER_S[3] * 10);
  actions.setHeat('dish', 0);
  assert.equal(actions.boil('dish', 10).boiledMl, 0);
});

test('nothing boils below its boiling point, or behind a stopper', () => {
  const { actions, vessels, make } = bench();
  make('dish', 'Evaporating dish', 100);
  actions.addChemical('dish', 'nacl_1m', 20);
  actions.setHeat('dish', 3);
  actions.warmTo('dish', 60);
  assert.equal(actions.boil('dish', 10).boiledMl, 0);
  actions.warmTo('dish', 100);
  vessels.dish.setMouth({ stopper: true });
  assert.equal(actions.boil('dish', 10).boiledMl, 0);
});

test('a solution whose dissolved substance might leave with the steam is not boiled down', () => {
  const { actions, vessels, make, notebook } = bench();
  make('dish', 'Evaporating dish', 100);
  actions.addChemical('dish', 'hcl_1m', 20);
  actions.setHeat('dish', 3);
  actions.warmTo('dish', 100);
  assert.equal(actions.boil('dish', 10).boiledMl, 0);
  assert.equal(vessels.dish.getVolumeMl(), 20);
  assert.match(notebook.at(-1), /not available in this version of the lab yet/);
});

/* ------------------------------------------------------------------ *
 * Crystallisation from curated solubility
 * ------------------------------------------------------------------ */

test('solubility is read off the curated curve, in straight lines between points', () => {
  const { engine } = bench();
  const kno3 = engine.getChemical('kno3_s');
  assert.equal(solubilityAt(kno3, 20), 31.6);
  assert.ok(Math.abs(solubilityAt(kno3, 25) - (31.6 + 45.8) / 2) < 1e-9);
  assert.equal(solubilityAt(kno3, -5), 13.3, 'below the curve, its first point');
  assert.equal(solubilityAt(engine.getChemical('pbi2_s'), 20), null, 'no curve, no number');
});

test('potassium nitrate: more dissolves hot, and crystals grow as it cools', () => {
  const { actions, vessels, make, notebook, engine } = bench();
  make('beaker', 'Beaker');
  actions.addChemical('beaker', 'water_distilled', 20);
  actions.addChemical('beaker', 'kno3_s', 20);
  // Dissolving it cools the water (a curated 8 °C). At that temperature the
  // curve says how much stays dissolved in 20 mL; the rest stays as crystals.
  const cold = vessels.beaker.getTemperatureC();
  const held = (solubilityAt(engine.getChemical('kno3_s'), cold) * 20) / 100;
  assert.ok(Math.abs(grams(vessels.beaker, 'kno3_s') - (20 - held)) < 1e-6, 'the rest stays as crystals');
  assert.match(notebook.at(-1), /crystals of potassium nitrate formed/);

  actions.warmTo('beaker', 80); // 169 g per 100 g: all of it dissolves
  assert.equal(vessels.beaker.has('kno3_s'), false);
  assert.match(notebook.at(-1), /dissolved again/);

  // 20 °C: 31.6 g per 100 g of water, so 6.32 g stays dissolved in 20 mL.
  actions.warmTo('beaker', 20);
  assert.ok(Math.abs(grams(vessels.beaker, 'kno3_s') - 13.68) < 1e-6, 'crystals come back on cooling');
  const total = mol(vessels.beaker, 'kno3_aq') + grams(vessels.beaker, 'kno3_s') / 101.1;
  assert.ok(Math.abs(total - 20 / 101.1) < 1e-9, 'not a mole gained or lost');
});

test('copper sulfate crystals from copper oxide and sulfuric acid', () => {
  const { actions, vessels, make } = bench();
  make('beaker', 'Beaker');
  make('funnel', 'Filter funnel', 100);
  const dish = make('dish', 'Evaporating dish', 100);

  actions.addChemical('beaker', 'h2so4_1m', 20); // 20 mmol of acid
  actions.addChemical('beaker', 'cuo_s', 2); // about 25 mmol: some left over
  assert.ok(vessels.beaker.has('cuso4_aq') && vessels.beaker.has('cuo_s'));
  assert.notEqual(actions.stir('beaker').engineResult.outcome, OUTCOME.UNKNOWN);

  actions.filter('beaker', 'dish', { through: 'funnel' });
  assert.ok(vessels.funnel.has('cuo_s'), 'the black excess oxide is filtered off');

  // Boil most of the water away, then let it cool.
  actions.setHeat('dish', 3);
  actions.warmTo('dish', 100);
  while (dish.getVolumeMl() > 3) actions.boil('dish', TICK_S);
  actions.setHeat('dish', 0);
  actions.warmTo('dish', 20);
  assert.ok(dish.has('cuso4_5h2o_s'), 'blue crystals of copper(II) sulfate grew');
  const copper = mol(dish, 'cuso4_aq') + grams(dish, 'cuso4_5h2o_s') / 249.69 + mol(vessels.funnel, 'cuso4_aq');
  assert.ok(Math.abs(copper - 0.02) < 1e-6, `every mole of copper sulfate is accounted for (${copper})`);
});

test('crystals settle only for substances curated to crystallise', () => {
  const { engine } = bench();
  const plan = crystalPlan([{ id: 'hcl_1m', amount: 10, unit: 'mL', mol: 0.01 }], engine.getChemical, 20);
  assert.deepEqual(plan, []);
});

/* ------------------------------------------------------------------ *
 * Distillation
 * ------------------------------------------------------------------ */

test('distilling salt water collects pure water and leaves the salt', () => {
  const { actions, vessels, make, notebook } = bench();
  const flask = make('flask', 'Distillation flask', 100);
  const receiver = make('receiver', 'Conical flask');
  actions.addChemical('flask', 'nacl_1m', 20);
  actions.fitCondenser('flask', 'receiver');
  assert.equal(mouthOf(flask), MOUTH.OPEN, 'a condenser is open at its far end');
  actions.setHeat('flask', 3);
  actions.warmTo('flask', 100);
  boilFor(actions, flask, 600);
  assert.ok(Math.abs(grams(receiver, 'water_distilled') - 20) < 1e-3, 'all the water came over as distilled water');
  assert.equal(receiver.has('nacl_1m') || receiver.has('nacl_aq'), false, 'none of the salt did');
  assert.ok(Math.abs(grams(flask, 'nacl_s') - 0.02 * 58.44) < 1e-6, 'the salt is left in the flask');
  assert.ok(notebook.some((line) => /is distilling: water boils off at 100 °C/.test(line)));
  assert.equal(vessels.flask.getCondenserTo(), 'receiver');
});

test('ethanol and water: the ethanol comes over first, with the sourced caveat', () => {
  const { actions, make, notebook, engine } = bench();
  const flask = make('flask', 'Distillation flask', 100);
  const receiver = make('receiver', 'Conical flask');
  actions.addChemical('flask', 'c2h5oh_aq', 10);
  actions.addChemical('flask', 'water_distilled', 10);
  const plan = whatBoils(flask.getContents(), engine.getChemical, engine.getAllReactions());
  assert.equal(plan.boils, 'c2h5oh_aq');
  assert.equal(plan.mixed, true);

  actions.fitCondenser('flask', 'receiver');
  actions.setHeat('flask', 3);
  actions.warmTo('flask', 78);
  boilFor(actions, flask, 600);
  assert.ok(Math.abs(grams(receiver, 'c2h5oh_aq') - 10) < 1e-6, 'the ethanol came over');
  assert.equal(receiver.has('water_distilled'), false, 'at 78 °C the water stays behind');
  assert.equal(grams(flask, 'water_distilled'), 10);
  assert.ok(notebook.some((line) => /still carries some of the other/.test(line)), 'the notebook says it is not pure');
});

test('two liquids not curated to mix are not distilled', () => {
  const { engine } = bench();
  const contents = [
    { id: 'ccl4_l', amount: 10, unit: 'mL', mol: null },
    { id: 'water_distilled', amount: 10, unit: 'mL', mol: null },
  ];
  const plan = whatBoils(contents, engine.getChemical, engine.getAllReactions());
  assert.equal(plan.boils, null);
  assert.equal(plan.reason, 'mixture');
});

/* ------------------------------------------------------------------ *
 * The separating funnel
 * ------------------------------------------------------------------ */

test('a separating funnel runs off the denser layer first', () => {
  const { actions, vessels, make } = bench();
  make('sep', 'Separating funnel', 100);
  make('beaker', 'Beaker');
  actions.addChemical('sep', 'water_distilled', 20);
  actions.addChemical('sep', 'ccl4_l', 10);
  const layers = layersIn(vessels.sep.getSpeciesIds(), bench().engine.getChemical, bench().engine.getAllReactions());
  assert.deepEqual(layers.layers, ['ccl4_l', 'water_distilled'], 'tetrachloromethane (1.59 g/mL) is underneath');

  const result = actions.runOff('sep', 'beaker', 10);
  assert.deepEqual(result.moved, [{ id: 'ccl4_l', ml: 10 }]);
  assert.equal(vessels.sep.has('ccl4_l'), false);
  assert.equal(grams(vessels.sep, 'water_distilled'), 20);
  assert.match(result.notebookText, /lower layer/);
});

test('running off too far takes some of the upper layer too', () => {
  const { actions, vessels, make } = bench();
  make('sep', 'Separating funnel', 100);
  make('beaker', 'Beaker');
  actions.addChemical('sep', 'water_distilled', 20);
  actions.addChemical('sep', 'ccl4_l', 10);
  const result = actions.runOff('sep', 'beaker', 12);
  assert.deepEqual(result.moved, [{ id: 'ccl4_l', ml: 10 }, { id: 'water_distilled', ml: 2 }]);
  assert.match(result.notebookText, /boundary had gone through the tap/);
  assert.equal(grams(vessels.sep, 'water_distilled'), 18);
});

test('layers that a solute has moved between cannot be run off yet', () => {
  const { engine } = bench();
  const withSolute = engine.getAllReactions().find((r) => Array.isArray(r.layers) && r.layers.some((l) => l.looksLike && l.looksLike !== l.liquid));
  assert.ok(withSolute, 'the data has such a rule (bromine into benzene)');
  const result = layersIn(withSolute.layers.map((l) => l.liquid), engine.getChemical, engine.getAllReactions());
  assert.equal(result.layers, null);
  assert.equal(result.unknown, true);
});

test('one layer is not a job for a separating funnel', () => {
  const { actions, vessels, make } = bench();
  make('sep', 'Separating funnel', 100);
  make('beaker', 'Beaker');
  actions.addChemical('sep', 'nacl_1m', 20);
  const result = actions.runOff('sep', 'beaker', 5);
  assert.deepEqual(result.moved, []);
  assert.equal(vessels.sep.getVolumeMl(), 20);
  assert.match(result.notebookText, /all one layer/);
});

/* ------------------------------------------------------------------ *
 * Dissolving with a curated solvent
 * ------------------------------------------------------------------ */

test('salt dissolving in water is counted, and diluting it is a known mixture', () => {
  const { actions, vessels, make } = bench();
  make('beaker', 'Beaker');
  actions.addChemical('beaker', 'water_distilled', 20);
  actions.addChemical('beaker', 'nacl_s', 2);
  assert.ok(Math.abs(mol(vessels.beaker, 'nacl_aq') - 2 / 58.44) < 1e-9, 'the salt solution knows how much salt is in it');
  assert.equal(vessels.beaker.getVolumeMl(), 20, 'and the water is still there');
  const more = actions.addChemical('beaker', 'water_distilled', 10);
  assert.equal(more.engineResult.outcome, OUTCOME.NO_REACTION);
});
