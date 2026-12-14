/**
 * endpoint-flash.test.js — the patch a drop makes near the end point
 * (stage 2.5.1): its colour is the indicator's curated band at the
 * titrant's curated pH, and it lingers longer the closer the end point is.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/core/engine.js';
import { createContainer } from '../src/core/container.js';
import { createActions } from '../src/core/actions.js';
import { flashFor, FLASH_MS } from '../src/ui/endpoint-flash.js';

function titration() {
  const engine = createEngine();
  engine.setUnknownConcentration('naoh_unknown', 0.1);
  const vessels = {};
  vessels.b = createContainer({ id: 'b', name: 'Burette', type: 'burette', capacityMl: 50, getChemical: engine.getChemical });
  vessels.f = createContainer({ id: 'f', name: 'Flask', type: 'flask', capacityMl: 250, getChemical: engine.getChemical });
  const actions = createActions({ getContainer: (id) => vessels[id], engine });
  actions.addChemical('b', 'hcl_0_1m', 50);
  actions.addChemical('f', 'naoh_unknown', 25);
  actions.addChemical('f', 'phenolphthalein_1pct', 0.1);
  const drop = (ml) => {
    const before = vessels.b.getContents();
    actions.pour('b', 'f', ml);
    return flashFor(before, vessels.f.getContents(), engine.getChemical);
  };
  return { drop };
}

test('a drop of acid into pink alkali flashes the indicator\'s colour at the acid\'s own pH', () => {
  const flash = titration().drop(0.05);
  assert.equal(flash.colorName, 'colourless');
  assert.equal(flash.lingerMs, FLASH_MS.far, 'far from the end point it goes at once');
});

test('the patch lingers longer as the end point comes near', () => {
  const lab = titration();
  lab.drop(20);
  const middling = lab.drop(0.05).lingerMs;
  lab.drop(4.8);
  const near = lab.drop(0.05).lingerMs;
  assert.ok(near > middling, `${near} > ${middling}`);
  assert.ok(near <= FLASH_MS.near);
});

test('past the end point a drop shows nothing: the flask is already that colour', () => {
  const lab = titration();
  lab.drop(25.5);
  assert.equal(lab.drop(0.05), null);
});

test('no indicator, no flash', () => {
  const engine = createEngine();
  assert.equal(flashFor([{ id: 'hcl_0_1m', amount: 10, unit: 'mL', mol: 0.001 }], [{ id: 'naoh_1m', amount: 10, unit: 'mL', mol: 0.01 }], engine.getChemical), null);
});
