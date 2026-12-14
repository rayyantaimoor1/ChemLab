/**
 * Stage 2.6.3 - the hazard alert's line about the student's kit, and the
 * notebook's line for the check.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { protectionLine, checkSentence, SAFETY_ITEMS } from '../src/ui/safety-check.js';
import techniqueHazards from '../src/data/technique-hazards.json' with { type: 'json' };

const KIT = SAFETY_ITEMS.map((item) => item.id);

test('the check asks for goggles, a lab coat and tied-back hair, each with what it protects', () => {
  assert.deepEqual(KIT, ['goggles', 'coat', 'hair']);
  for (const item of SAFETY_ITEMS) assert.ok(item.protects.length > 10 && item.sources.length > 0, item.id);
});

test('a hazard alert names what in the kit protects against it', () => {
  assert.equal(protectionLine({ type: 'corrosive' }, KIT), 'Protecting you here: your goggles and your lab coat.');
  assert.equal(protectionLine({ type: 'flammable_gas' }, KIT), 'Protecting you here: your goggles and tying your hair back.');
  const spill = techniqueHazards.find((h) => h.id === 'spill');
  assert.equal(protectionLine(spill, KIT), 'Protecting you here: your lab coat.');
});

test('for a gas breathed in, the alert says plainly that none of the kit protects you', () => {
  assert.match(protectionLine({ type: 'toxic_gas' }, KIT), /None of your kit protects you .* fume hood/);
});

test('with the check switched off by a teacher, the alert says nothing about kit', () => {
  assert.equal(protectionLine({ type: 'corrosive' }, null), null);
});

test('the notebook records the check', () => {
  assert.equal(checkSentence(KIT), 'Safety check before starting: safety goggles on; lab coat on and buttoned; long hair tied back.');
});
