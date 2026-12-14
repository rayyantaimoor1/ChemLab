/**
 * gas-transfer.test.js — stage 2.3.2: gases that travel.
 *
 * BUILD_PHASE_2.md's tests for the stage: carbon dioxide from marble and
 * acid turns limewater milky in a SEPARATE tube; too much carbon dioxide
 * clears it again; a sealed vessel with no outlet raises a hazard. Plus
 * the rules the design (docs/STAGE_2_3_DESIGN.md) promises: every
 * millimole is accounted for, and what a gas does comes only from
 * reactions.json.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, OUTCOME } from '../src/core/engine.js';
import { createContainer } from '../src/core/container.js';
import { createActions } from '../src/core/actions.js';
import { MOUTH, portionMol, mouthOf, SEALED_VESSEL_HAZARD } from '../src/core/gas-transfer.js';

const TICK_S = 0.4;

function bench() {
  const engine = createEngine();
  const vessels = {};
  const notebook = [];
  const make = (id, name, type, capacityMl) => {
    vessels[id] = createContainer({ id, name, type, capacityMl, getChemical: engine.getChemical });
    return vessels[id];
  };
  make('flask', 'Boiling tube', 'boiling_tube', 40);
  make('tube', 'Test tube', 'test_tube', 20);
  const actions = createActions({ getContainer: (id) => vessels[id], engine, onNotebookEntry: (e) => notebook.push(e.text) });
  return { engine, vessels, notebook, actions, make };
}

/** Marble chips in 10 mL of 1 M acid: 5 mmol of carbon dioxide, the acid limiting. */
function makeCarbonDioxide({ actions }) {
  actions.addChemical('flask', 'hcl_1m', 10);
  actions.addChemical('flask', 'caco3_s', 2);
}

/** Ticks the clock for both vessels until the flask has no gas left (or a limit). */
function run({ actions, vessels }, seconds, onTick = () => {}) {
  const escaped = {};
  for (let t = 0; t < seconds; t += TICK_S) {
    for (const id of Object.keys(vessels)) {
      const result = actions.passGas(id, TICK_S);
      for (const gas of result.moved) if (gas.to === null) escaped[gas.id] = (escaped[gas.id] || 0) + gas.mol;
    }
    onTick(t);
  }
  return escaped;
}

const milky = (vessel) => vessel.has('caco3_s');

/* ---------------- the pieces ---------------- */

test('the pace follows the curated gasRate, and an unknown rate goes at the middle pace', () => {
  assert.ok(portionMol('slow', 1) < portionMol('steady', 1));
  assert.ok(portionMol('steady', 1) < portionMol('vigorous', 1));
  assert.equal(portionMol(null, 1), portionMol('steady', 1));
  assert.equal(portionMol('steady', 0), 0);
});

test('a mouth is open, stoppered, or stoppered with a tube', () => {
  const { vessels, actions } = bench();
  assert.equal(mouthOf(vessels.flask), MOUTH.OPEN);
  actions.fitStopper('flask', true);
  assert.equal(mouthOf(vessels.flask), MOUTH.SEALED);
  actions.fitDeliveryTube('flask', 'tube');
  assert.equal(mouthOf(vessels.flask), MOUTH.TUBE);
  assert.equal(vessels.flask.snapshot().tubeTo, 'tube');
  actions.fitStopper('flask', false);
  assert.equal(mouthOf(vessels.flask), MOUTH.OPEN);
  assert.throws(() => actions.fitDeliveryTube('flask', 'flask'), /same vessel/);
});

/* ---------------- the limewater test, in two vessels ---------------- */

test('carbon dioxide from marble and acid turns limewater milky in a SEPARATE tube', () => {
  const lab = bench();
  lab.actions.addChemical('tube', 'caoh2_aq', 5);
  lab.actions.fitDeliveryTube('flask', 'tube');
  makeCarbonDioxide(lab);

  assert.equal(lab.vessels.flask.has('caoh2_aq'), false, 'nothing was tipped together');
  assert.ok(lab.vessels.flask.getFreeGases().some((gas) => gas.id === 'co2_g'), 'the gas is waiting to leave');
  assert.equal(milky(lab.vessels.tube), false);

  run(lab, 2);
  assert.ok(milky(lab.vessels.tube), 'the limewater turned milky');
  assert.match(lab.notebook.join('\n'), /Carbon dioxide began to bubble through the delivery tube into the Test tube\./);
  assert.match(lab.notebook.join('\n'), /In the Test tube: Ca\(OH\)₂ \+ CO₂ → CaCO₃ \+ H₂O\. A precipitate formed: white calcium carbonate\./);
});

test('too much carbon dioxide clears the limewater again, and every millimole is accounted for', () => {
  const lab = bench();
  lab.actions.addChemical('tube', 'caoh2_aq', 5);
  lab.actions.fitDeliveryTube('flask', 'tube');
  makeCarbonDioxide(lab);
  const made = lab.vessels.flask.getMolesOf('co2_g');
  assert.ok(Math.abs(made - 0.005) < 1e-9, `5 mmol made, got ${made}`);

  let wentMilky = false;
  const escaped = run(lab, 600, () => { if (milky(lab.vessels.tube)) wentMilky = true; });

  assert.ok(wentMilky, 'milky first');
  assert.equal(milky(lab.vessels.tube), false, 'then clear');
  assert.ok(lab.vessels.tube.has('cahco3_aq'), 'as soluble calcium hydrogencarbonate');
  assert.match(lab.notebook.join('\n'), /The solid dissolved: the white calcium carbonate, so the milky limewater clears\./);
  assert.match(lab.notebook.join('\n'), /No more carbon dioxide came through from the Boiling tube\./);

  // 5 mL of 0.023 M limewater takes 0.115 mmol to go milky and as much again to clear.
  const limewaterMol = 0.005 * 0.023;
  const reacted = 2 * limewaterMol;
  const stillAround = lab.vessels.flask.getMolesOf('co2_g') + lab.vessels.tube.getMolesOf('co2_g');
  assert.ok(Math.abs(reacted + (escaped.co2_g || 0) + stillAround - made) < 1e-9, 'made = reacted + escaped + still around');
  // And the limewater's own water is still there.
  assert.ok(lab.vessels.tube.getVolumeMl() > 4.9, `the tube kept its liquid: ${lab.vessels.tube.getVolumeMl()} mL`);
});

test('three runs of the same practical give the same result at the same moment', () => {
  const milkyAt = [];
  for (let run_ = 0; run_ < 3; run_ += 1) {
    const lab = bench();
    lab.actions.addChemical('tube', 'caoh2_aq', 5);
    lab.actions.fitDeliveryTube('flask', 'tube');
    makeCarbonDioxide(lab);
    let clearedAt = null;
    run(lab, 60, (t) => { if (clearedAt === null && lab.vessels.tube.has('cahco3_aq') && !milky(lab.vessels.tube)) clearedAt = t; });
    milkyAt.push(clearedAt);
  }
  assert.equal(new Set(milkyAt).size, 1, milkyAt.join(', '));
});

test('carbon dioxide made in the flask bubbles away: it does not dissolve its own marble', () => {
  const lab = bench();
  makeCarbonDioxide(lab);
  assert.ok(lab.vessels.flask.has('caco3_s'), 'the excess marble is still there');
  assert.equal(lab.vessels.flask.has('cahco3_aq'), false);
});

/* ---------------- where else a gas goes ---------------- */

test('from an open mouth the gas escapes into the air, and the notebook says so once', () => {
  const lab = bench();
  makeCarbonDioxide(lab);
  const pH = lab.vessels.flask.getPH();
  const escaped = run(lab, 600);
  assert.ok(Math.abs(escaped.co2_g - 0.005) < 1e-9, 'all 5 mmol left');
  assert.equal(lab.vessels.flask.has('co2_g'), false);
  assert.equal(lab.vessels.flask.getPH(), pH, 'the liquid pH is not changed by a gas leaving');
  assert.equal(lab.notebook.filter((t) => /escaped from the Boiling tube into the air/.test(t)).length, 1);
});

test('a stoppered vessel with no outlet builds pressure and raises the hazard, once', () => {
  const lab = bench();
  lab.actions.fitStopper('flask', true);
  makeCarbonDioxide(lab);
  const first = lab.actions.passGas('flask', TICK_S);
  assert.equal(first.hazard, SEALED_VESSEL_HAZARD);
  assert.equal(first.hazard.title, 'Pressure building');
  assert.match(first.notebookText, /Gas is building up in the stoppered Boiling tube: the carbon dioxide has no way out/);
  assert.equal(lab.actions.passGas('flask', TICK_S).hazard, null, 'said once, not every tick');
  assert.ok(Math.abs(lab.vessels.flask.getMolesOf('co2_g') - 0.005) < 1e-9, 'the gas stays');

  // Taking the stopper out lets it go.
  lab.actions.fitStopper('flask', false);
  assert.equal(lab.actions.passGas('flask', TICK_S).mouth, MOUTH.OPEN);
  assert.ok(lab.vessels.flask.getMolesOf('co2_g') < 0.005);
});

test('a gas the student put in from the shelf is not on the move, and stays', () => {
  const lab = bench();
  lab.actions.addChemical('flask', 'o2_g', 1);
  run(lab, 10);
  assert.ok(lab.vessels.flask.has('o2_g'));
});

test('a gas meeting a liquid no rule covers is "not available yet", and is logged', () => {
  const lab = bench();
  lab.actions.addChemical('tube', 'cuso4_0_5m', 5);
  lab.actions.fitDeliveryTube('flask', 'tube');
  lab.actions.addChemical('flask', 'h2so4_1m', 10);
  lab.actions.addChemical('flask', 'zn_metal', 1);
  assert.ok(lab.vessels.flask.getFreeGases().some((gas) => gas.id === 'h2_g'));
  const result = lab.actions.passGas('flask', TICK_S);
  assert.equal(result.engineResult.outcome, OUTCOME.UNKNOWN);
  assert.match(result.notebookText, /isn't available in this version of the lab yet/);
  assert.ok(lab.engine.getUnknownCombinations().length > 0);
  // The hydrogen that did nothing bubbles out of the tube's own mouth.
  // (Through limewater it would be "No observable change": calcium and
  // water make exactly limewater and hydrogen, and that rule's curated
  // amounts assert the two do nothing more to each other.)
  run(lab, 2);
  assert.match(lab.notebook.join('\n'), /Hydrogen escaped from the Test tube into the air\./);
});

test('the clearing rule waits for the calcium hydroxide to be used up (onlyWhenAbsent)', () => {
  const { engine } = bench();
  const bubbled = { bubbledIn: ['co2_g'] };
  const mixture = engine.react(['caoh2_aq', 'caco3_s', 'co2_g', 'water'], bubbled);
  assert.deepEqual(mixture.steps.map((step) => step.reaction.id).slice(0, 1), ['rxn_gastest_co2_limewater']);
  const cleared = engine.react(['caco3_s', 'co2_g', 'water'], bubbled);
  assert.deepEqual(cleared.steps.map((step) => step.reaction.id), ['rxn_limewater_clears_excess_co2']);
  const notBubbled = engine.react(['caco3_s', 'co2_g', 'water']);
  assert.ok(!notBubbled.steps.some((step) => step.reaction.id === 'rxn_limewater_clears_excess_co2'));
});
