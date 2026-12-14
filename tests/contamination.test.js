/**
 * Stage 2.6.1 - unrinsed glassware keeps a trace of what it held, and the
 * trace reacts with the next reagent only through reactions.json.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/core/engine.js';
import { createContainer } from '../src/core/container.js';
import { createActions } from '../src/core/actions.js';
import { traceFor, traceMlFor } from '../src/core/contamination.js';
import contaminationData from '../src/data/contamination.json' with { type: 'json' };

function lab() {
  const unknown = [];
  const engine = createEngine({ onUnknownCombination: (entry) => unknown.push(entry) });
  const vessels = {};
  const notebook = [];
  const make = (id, name, type, capacityMl) => {
    vessels[id] = createContainer({ id, name, type, capacityMl, getChemical: engine.getChemical });
  };
  make('beaker_1', 'Beaker', 'beaker', 250);
  make('tube_1', 'Test tube', 'test_tube', 20);
  make('burette_1', 'Burette', 'burette', 50);
  const actions = createActions({ getContainer: (id) => vessels[id], engine, onNotebookEntry: (e) => notebook.push(e.text) });
  return { engine, vessels, notebook, actions, unknown };
}

test('every trace volume is marked as an estimate, and there is one for each common vessel', () => {
  assert.equal(contaminationData.estimate, true);
  assert.equal(traceMlFor('beaker'), 1);
  assert.equal(traceMlFor('test_tube'), 0.1);
  assert.equal(traceMlFor('no_such_vessel'), contaminationData.defaultTraceMl);
});

test('a trace is the same mixture as what was tipped out, only less of it', () => {
  const trace = traceFor([
    { id: 'nacl_1m', amount: 30, unit: 'mL', mol: 0.03 },
    { id: 'water_distilled', amount: 20, unit: 'mL', mol: null },
    { id: 'agcl_s', amount: 0.5, unit: 'g', mol: 0.0035 },
  ], 1);
  assert.deepEqual(trace.map((t) => t.id), ['nacl_1m', 'water_distilled'], 'solids leave with the rest');
  assert.equal(trace[0].amount, 0.6);
  assert.ok(Math.abs(trace[0].mol - 0.0006) < 1e-12);
  assert.equal(trace[1].mol, null);
});

test('an unrinsed beaker that held salt water turns cloudy with silver nitrate, and the notebook says why', () => {
  const { actions, vessels } = lab();
  actions.addChemical('beaker_1', 'nacl_1m', 50);
  const emptied = actions.emptyVessel('beaker_1');
  assert.match(emptied.notebookText, /emptied but not rinsed: about 1 mL of sodium chloride/i);
  assert.equal(vessels.beaker_1.isEmpty(), true);
  const result = actions.addChemical('beaker_1', 'agno3_0_1m', 10);
  assert.ok(result.engineResult.steps.some((s) => s.reaction.id === 'rxn_precipitation_agno3_nacl'));
  assert.match(result.notebookText, /had not been rinsed, and the trace of sodium chloride.* reacted with what was added/i);
  assert.equal(actions.traceIn('beaker_1'), null, 'the trace has gone into the reaction');
});

test('rinsed with water, the same beaker gives no precipitate', () => {
  const { actions } = lab();
  actions.addChemical('beaker_1', 'nacl_1m', 50);
  const rinsed = actions.emptyVessel('beaker_1', { rinse: 'water' });
  assert.match(rinsed.notebookText, /rinsed with distilled water/);
  const result = actions.addChemical('beaker_1', 'agno3_0_1m', 10);
  assert.equal(result.engineResult.steps.length, 0);
  assert.doesNotMatch(result.notebookText, /not been rinsed/);
});

test('a trace no rule uses stays out of the vessel: it never makes a "not available yet"', () => {
  const { actions, unknown } = lab();
  actions.addChemical('beaker_1', 'nacl_1m', 50);
  actions.emptyVessel('beaker_1');
  const result = actions.addChemical('beaker_1', 'kno3_aq', 10);
  assert.doesNotMatch(result.notebookText, /isn't available/);
  assert.equal(unknown.length, 0, 'the trial look-up logs nothing');
  assert.ok(actions.traceIn('beaker_1'), 'the trace is still waiting');
});

test('a burette rinsed with water dilutes the acid it is filled with; rinsed with the acid, it does not', () => {
  const { actions, vessels } = lab();
  actions.emptyVessel('burette_1', { rinse: 'water' });
  const filled = actions.addChemical('burette_1', 'hcl_0_1m', 49.5);
  assert.match(filled.notebookText, /dilutes the hydrochloric acid.* a little/i);
  const acid = vessels.burette_1.getContents().find((c) => c.id === 'hcl_0_1m');
  assert.equal(acid.amount, 50);
  assert.ok(acid.mol / (acid.amount / 1000) < 0.1, 'the acid is a little weaker than 0.1 M');

  actions.emptyVessel('burette_1', { rinse: 'hcl_0_1m' });
  const again = actions.addChemical('burette_1', 'hcl_0_1m', 49.5);
  assert.doesNotMatch(again.notebookText, /dilutes/);
  const acid2 = vessels.burette_1.getContents().find((c) => c.id === 'hcl_0_1m');
  assert.ok(Math.abs(acid2.mol / (acid2.amount / 1000) - 0.1) < 1e-9, 'still 0.1 M');
});

test('refilling an unrinsed vessel with the same reagent just joins the trace', () => {
  const { actions, vessels } = lab();
  actions.addChemical('tube_1', 'nacl_1m', 5);
  actions.emptyVessel('tube_1');
  const result = actions.addChemical('tube_1', 'nacl_1m', 5);
  assert.doesNotMatch(result.notebookText, /rinsed/);
  assert.equal(vessels.tube_1.getContents().find((c) => c.id === 'nacl_1m').amount, 5.1);
});

test('an emptied vessel that held nothing liquid keeps no trace', () => {
  const { actions } = lab();
  actions.addChemical('beaker_1', 'nacl_s', 2);
  const result = actions.emptyVessel('beaker_1');
  assert.equal(result.notebookText, 'The beaker was emptied.');
  assert.equal(actions.traceIn('beaker_1'), null);
});
