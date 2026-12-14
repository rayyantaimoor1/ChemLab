/**
 * Stage 2.6.2 - technique hazards: each one triggers, explains itself and
 * states the correct method, and changes nothing about the chemistry.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/core/engine.js';
import { createContainer } from '../src/core/container.js';
import { createActions } from '../src/core/actions.js';
import { smallPieceFor } from '../src/core/technique.js';
import techniqueHazards from '../src/data/technique-hazards.json' with { type: 'json' };
import safetyCheck from '../src/data/safety-check.json' with { type: 'json' };

function lab() {
  const engine = createEngine();
  const vessels = {};
  const make = (id, name, type, capacityMl) => {
    vessels[id] = createContainer({ id, name, type, capacityMl, getChemical: engine.getChemical });
  };
  make('beaker_1', 'Beaker', 'beaker', 250);
  make('small_1', 'Small beaker', 'beaker_small', 100);
  make('tube_1', 'Test tube', 'test_tube', 20);
  make('flask_1', 'Conical flask', 'flask', 250);
  const actions = createActions({ getContainer: (id) => vessels[id], engine, onNotebookEntry: () => {} });
  return { engine, vessels, actions };
}

const id = (hazard) => hazard && techniqueHazards.find((h) => h.title === hazard.title)?.id;

test('every technique hazard explains itself, states the right method and names its protection', () => {
  const kit = new Set(safetyCheck.items.map((i) => i.id));
  for (const hazard of techniqueHazards) {
    assert.ok(hazard.warning.length > 40, hazard.id);
    assert.ok(hazard.whatToDoInstead.length > 40, hazard.id);
    assert.ok(hazard.sources.length > 0 && hazard.sources.every((s) => s.url), hazard.id);
    for (const item of hazard.protectedBy) assert.ok(kit.has(item), `${hazard.id}: ${item}`);
    // UI.md section 6: never a reward for doing the wrong thing.
    assert.doesNotMatch(`${hazard.title} ${hazard.warning}`, /\b(awesome|amazing|well done|great job|fun)\b|!/i, hazard.id);
  }
});

test('water into concentrated acid is a hazard; acid into water is not', () => {
  const { actions } = lab();
  actions.addChemical('beaker_1', 'h2so4_conc', 10);
  const wrong = actions.addChemical('beaker_1', 'water_distilled', 50);
  assert.equal(id(wrong.hazard), 'water_into_concentrated_acid');
  assert.match(wrong.notebookText, /Unsafe: water was added to concentrated acid\./);

  const { actions: a2 } = lab();
  a2.addChemical('beaker_1', 'water_distilled', 50);
  const right = a2.addChemical('beaker_1', 'h2so4_conc', 10);
  assert.equal(right.hazard, null);
});

test('heating a stoppered vessel is a hazard, by turning the heat on or by stoppering it while hot', () => {
  const { actions } = lab();
  actions.addChemical('flask_1', 'water_distilled', 50);
  actions.fitStopper('flask_1', true);
  assert.equal(id(actions.setHeat('flask_1', 2).hazard), 'heating_closed_vessel');

  const { actions: a2 } = lab();
  a2.addChemical('flask_1', 'water_distilled', 50);
  a2.setHeat('flask_1', 2);
  assert.equal(id(a2.fitStopper('flask_1', true).hazard), 'heating_closed_vessel');
  assert.equal(a2.fitStopper('flask_1', false).hazard, null);
});

test('a stopper with a delivery tube leaves the vessel open, so heating it is not this hazard', () => {
  const { actions } = lab();
  actions.addChemical('flask_1', 'water_distilled', 50);
  actions.fitDeliveryTube('flask_1', 'beaker_1');
  assert.equal(actions.setHeat('flask_1', 2).hazard, null);
});

test('filling past the brim is a spill, from the shelf or by pouring', () => {
  const { actions } = lab();
  assert.equal(id(actions.addChemical('tube_1', 'water_distilled', 25).hazard), 'spill');
  actions.addChemical('beaker_1', 'water_distilled', 200);
  assert.equal(id(actions.pour('beaker_1', 'small_1', 150).hazard), 'spill');
  assert.equal(actions.addChemical('flask_1', 'water_distilled', 25).hazard, null);
});

test('a heated test tube pointed at someone is a hazard; pointed away it is not', () => {
  const { actions } = lab();
  actions.addChemical('tube_1', 'water_distilled', 5);
  actions.setHeat('tube_1', 1);
  const pointed = actions.pointMouth('tube_1', true);
  assert.equal(id(pointed.hazard), 'tube_pointed_at_someone');
  assert.equal(actions.pointMouth('tube_1', false).hazard, null);
  actions.setHeat('tube_1', 0);
  assert.equal(actions.pointMouth('tube_1', true).hazard, null, 'not heated, no hazard');
  assert.equal(id(actions.setHeat('tube_1', 2).hazard), 'tube_pointed_at_someone');
});

test('a pea-sized piece of sodium in water is the right way; a bigger one is the hazard', () => {
  const small = smallPieceFor('na_metal');
  assert.ok(small.grams <= small.maxPieceG);
  assert.equal(smallPieceFor('nacl_s'), null);

  const { actions } = lab();
  actions.addChemical('beaker_1', 'water_distilled', 100);
  const right = actions.addChemical('beaker_1', 'na_metal', small.grams);
  assert.notEqual(id(right.hazard), 'piece_too_big');
  assert.ok(right.engineResult.steps.some((s) => s.reaction.id === 'rxn_group1_na_water'), 'the chemistry is unchanged');

  const { actions: a2 } = lab();
  a2.addChemical('beaker_1', 'water_distilled', 100);
  const wrong = a2.addChemical('beaker_1', 'k_metal', 1);
  assert.equal(id(wrong.hazard), 'piece_too_big');
  assert.ok(wrong.engineResult.steps.some((s) => s.reaction.id === 'rxn_group1_k_water'));
});

test('every reaction hazard type says what in the student\'s kit protects against it', async () => {
  const reactions = (await import('../src/data/reactions.json', { with: { type: 'json' } })).default;
  const gasHandling = (await import('../src/data/gas-handling.json', { with: { type: 'json' } })).default;
  const types = new Set([
    ...reactions.filter((r) => r.hazard).map((r) => r.hazard.type),
    gasHandling.sealedVessel.type,
  ]);
  for (const type of types) {
    const entry = safetyCheck.protectsAgainst[type];
    assert.ok(entry, `no protection recorded for hazard type '${type}'`);
    assert.ok(entry.items.length > 0 || entry.note, type);
  }
});
