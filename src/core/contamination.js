/**
 * contamination.js - what an unrinsed vessel still holds (stage 2.6.1).
 *
 * Real glassware is never quite empty after it is tipped out: a film of
 * the last liquid clings to the inside. That is why a burette is rinsed
 * with the acid it will hold, and why a beaker that held salt water can
 * turn cloudy when silver nitrate goes into it.
 *
 * How much clings comes from src/data/contamination.json. No source gives
 * these volumes, so every one is marked as an estimate (owner approved
 * 2026-12-14, docs/STAGE_2_6_DESIGN.md).
 *
 * This file only works out the trace. actions.js decides what it does
 * next, and only reactions.json decides whether it reacts.
 *
 * No DOM access here - src/core/ is pure logic.
 */

import contaminationData from '../data/contamination.json' with { type: 'json' };

/** The liquid, in mL, a vessel of this kind keeps when emptied without rinsing. */
export function traceMlFor(type) {
  const ml = contaminationData.traceMl?.[type];
  return typeof ml === 'number' ? ml : contaminationData.defaultTraceMl;
}

/**
 * The share of a vessel's liquids that clings to the glass: each liquid in
 * the same proportion, so the trace is the same mixture as what was tipped
 * out, only less of it. Solids and gases leave with the rest.
 *
 * @param {object[]} contents  [{ id, amount, unit, mol }] from a container
 * @param {number}   traceMl   how much liquid clings
 * @returns {object[]} the trace, in the same shape, or [] when nothing clings
 */
export function traceFor(contents, traceMl) {
  const liquids = (contents || []).filter((c) => c.unit === 'mL' && typeof c.amount === 'number' && c.amount > 0);
  const total = liquids.reduce((sum, c) => sum + c.amount, 0);
  if (total <= 0 || !(traceMl > 0)) return [];
  const fraction = Math.min(1, traceMl / total);
  return liquids.map(({ id, amount, unit, mol }) => ({
    id,
    amount: Math.round(amount * fraction * 1000) / 1000,
    unit,
    mol: typeof mol === 'number' ? mol * fraction : null,
  })).filter((c) => c.amount > 0);
}

export default { traceMlFor, traceFor };
