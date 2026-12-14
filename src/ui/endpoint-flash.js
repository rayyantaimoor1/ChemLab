/**
 * endpoint-flash.js — the colour that flashes where a drop lands near a
 * titration's end point, and how long it lingers (BUILD_PHASE_2.md stage
 * 2.5.1).
 *
 * In a real titration each drop from the burette makes a small patch where
 * it lands: there, for a moment, the indicator sees the titrant rather than
 * the flask. Far from the end point the patch is gone as the flask is
 * swirled; close to it, the patch lingers longer before it fades; at the
 * end point the whole flask takes that colour and keeps it.
 *
 * Nothing here is invented:
 *  - The patch's colour is the indicator's own curated band at the
 *    titrant's own curated pH (indicators.js's bandAt) - phenolphthalein
 *    is colourless at the pH of 0.1 M hydrochloric acid.
 *  - How close the end point is comes from precision.js's endPointState:
 *    the strong acid or base still in the flask, in drops of titrant -
 *    plain arithmetic on curated amounts.
 * The lingering time is only how it is drawn. It is display, never a
 * reading, and the notebook says nothing about it.
 *
 * No DOM here, so tests/endpoint-flash.test.js can check it.
 */

import { bandAt } from '../core/indicators.js';
import { endPointState } from '../core/precision.js';

/** Shortest and longest a patch lasts, in ms. */
export const FLASH_MS = { far: 250, near: 1500 };
/** Beyond this many drops from the end point, a patch goes at once. */
export const NEAR_DROPS = 40;

/**
 * What a drop from the burette shows as it lands, or null when it shows
 * nothing: no indicator in the flask, a titrant with no curated pH, or a
 * patch the same colour as the flask already is.
 *
 * @param {Array<{id, amount, unit, mol}>} buretteContents  before the drop
 * @param {Array<{id, amount, unit, mol}>} flaskContents    after the drop
 * @param {Function} getChemical
 * @returns {null | { colorHex: string, colorName: string, lingerMs: number }}
 */
export function flashFor(buretteContents, flaskContents, getChemical) {
  const solutions = buretteContents.filter((c) => c.unit === 'mL' && typeof c.mol === 'number' && c.amount > 0);
  if (solutions.length !== 1) return null;
  const titrant = getChemical(solutions[0].id);
  if (typeof titrant?.pH !== 'number') return null;
  const indicator = flaskContents.map((c) => getChemical(c.id)).find((chemical) => chemical?.indicator);
  if (!indicator) return null;

  const state = endPointState(
    { id: solutions[0].id, molarity: solutions[0].mol / (solutions[0].amount / 1000) },
    flaskContents,
    getChemical,
  );
  // Past the end point (or nothing left to react with) the flask already
  // has the titrant's colour: a patch would not show.
  if (!state || state.shortDrops < 1) return null;

  const patch = bandAt(indicator, titrant.pH);
  if (!patch) return null;
  const closeness = Math.max(0, 1 - state.shortDrops / NEAR_DROPS);
  return {
    colorHex: patch.colorHex,
    colorName: patch.colorName,
    lingerMs: Math.round(FLASH_MS.far + (FLASH_MS.near - FLASH_MS.far) * closeness),
  };
}
