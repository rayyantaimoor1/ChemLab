/**
 * gas-transfer.js — where a gas goes when it leaves a vessel (stage 2.3).
 *
 * WHY THIS FILE EXISTS
 * A reaction makes its whole amount of gas at once, because the engine has
 * no clock. In a real flask the gas comes off a bubble at a time: it drifts
 * out of an open mouth, runs down a delivery tube into limewater, or, with
 * nowhere to go, builds up pressure behind a stopper. This file holds the
 * plain rules for that, so actions.js can move a portion of gas each time
 * the app's clock ticks.
 *
 * WHAT IT NEVER DOES
 * It never decides what a gas does when it arrives. Carbon dioxide turns
 * limewater milky because reactions.json says so, and actions.js asks the
 * engine exactly as it does for a pour. The owner approved this design on
 * 2026-12-14: docs/STAGE_2_3_DESIGN.md.
 *
 * THE PACE IS FOR THE EYE, NOT THE CHEMISTRY
 * How many millimoles leave per second follows the rule's curated gasRate
 * (slow, steady, vigorous). It changes only how quickly the student sees
 * the gas arrive - every millimole still ends up somewhere you can name.
 * It is what lets limewater go milky first and clear later, as it really
 * does, instead of jumping straight to the end.
 *
 * NO DOM. Pure logic, like the rest of src/core/.
 */

import gasHandling from '../data/gas-handling.json' with { type: 'json' };

/** Millimoles per second leaving the mouth, by the rule's curated gasRate. */
// Chosen so a few millilitres of limewater turn milky over about ten
// seconds of steady bubbling and clear again after as long again: slow
// enough to watch, quick enough not to bore. Not a measured rate.
export const GAS_PACE_MMOL_PER_S = Object.freeze({ slow: 0.005, steady: 0.01, vigorous: 0.02 });

/** Where a vessel's gas goes, from its mouth. */
export const MOUTH = Object.freeze({ OPEN: 'open', TUBE: 'tube', SEALED: 'sealed' });

/** The hazard shown when gas builds up behind a stopper (gas-handling.json). */
export const SEALED_VESSEL_HAZARD = Object.freeze(gasHandling.sealedVessel);

/**
 * How many moles of a gas leave in `seconds`. A gas with no curated rate
 * goes at the middle pace, as the bench already draws it (CLAUDE.md §5).
 */
export function portionMol(rate, seconds) {
  if (typeof seconds !== 'number' || !(seconds > 0)) return 0;
  const perSecond = GAS_PACE_MMOL_PER_S[rate] ?? GAS_PACE_MMOL_PER_S.steady;
  return (perSecond * seconds) / 1000;
}

/** open, tube or sealed, from a container (or a snapshot of one). */
export function mouthOf(vessel) {
  // A condenser (stage 2.4) is open at its far end: a gas goes through it
  // and out of the receiver into the air.
  const condenserTo = typeof vessel.getCondenserTo === 'function' ? vessel.getCondenserTo() : vessel.condenserTo;
  if (condenserTo) return MOUTH.OPEN;
  const tubeTo = typeof vessel.getTubeTo === 'function' ? vessel.getTubeTo() : vessel.tubeTo;
  if (tubeTo) return MOUTH.TUBE;
  const stoppered = typeof vessel.isStoppered === 'function' ? vessel.isStoppered() : vessel.stoppered;
  return stoppered ? MOUTH.SEALED : MOUTH.OPEN;
}

/** A gas's name for the middle of a sentence: "carbon dioxide". */
export function gasWords(chemical, fallbackId) {
  const name = chemical?.name || fallbackId;
  return name.charAt(0).toLowerCase() + name.slice(1);
}

export default { GAS_PACE_MMOL_PER_S, MOUTH, SEALED_VESSEL_HAZARD, portionMol, mouthOf, gasWords };
