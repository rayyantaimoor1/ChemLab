/**
 * precision.js — what each measuring instrument is read to, and checking
 * a reading a student has typed (BUILD_PHASE_2.md stage 2.5; owner
 * approved 2026-12-14, docs/STAGE_2_5_DESIGN.md).
 *
 * Every number here comes from src/data/equipment.json, where each
 * instrument's finest division and what it is read to are curated with
 * sources: a burette is marked every 0.1 mL and read to 0.05 mL.
 *
 * There is NO random variation (the owner's decision). A reading is the
 * true value rounded to the instrument's precision, so a careful student
 * always reads it right. Every error comes from technique: looking from
 * above or below eye level, running past the end point, or writing a
 * reading down to the wrong precision.
 *
 * What a student TYPES matters, not just the number it stands for: on a
 * burette "10.1" and "10.10" are the same number, but only the second says
 * the reading was taken to the 0.05 mL a burette is read to. So a typed
 * reading is checked as text.
 *
 * No DOM here, and nothing in this file changes a vessel.
 */

import equipmentData from '../data/equipment.json' with { type: 'json' };

/** One drop from a burette's tip or a dropping pipette: about 0.05 mL, twenty to the millilitre. */
export const DROP_ML = 0.05;

const instruments = new Map(equipmentData.map((instrument) => [instrument.id, Object.freeze({ ...instrument })]));

/** The curated record for an instrument id - 'burette', 'thermometer' - or null. */
export function instrumentFor(id) {
  return instruments.get(id) ?? null;
}

/** Decimal places a reading is written to: 0.05 → 2, 0.5 → 1, 1 → 0. */
export function decimalsFor(readTo) {
  const text = String(readTo);
  return text.includes('.') ? text.split('.')[1].length : 0;
}

/** The value rounded to what the instrument is read to, free of floating-point dust. */
export function roundToReading(value, readTo) {
  const rounded = Math.round(value / readTo) * readTo;
  return Number(rounded.toFixed(decimalsFor(readTo)));
}

/** The value as the instrument shows it: "23.05", "37", "8". */
export function formatReading(value, instrument) {
  return roundToReading(value, instrument.readTo).toFixed(decimalsFor(instrument.readTo));
}

/**
 * The true reading on a vessel's scale, rounded to its precision. A
 * burette's scale runs from 0 at the top, so it shows how much has run
 * out of a full burette: its capacity less what is left in it.
 */
export function scaleReading(instrument, capacityMl, volumeMl) {
  const onScale = instrument.scale === 'runOut' ? capacityMl - volumeMl : volumeMl;
  return roundToReading(Math.max(0, onScale), instrument.readTo);
}

/**
 * Checks what a student typed against the true reading.
 *
 * @param {string} text        what they typed: "10.05", "10.1 mL", "10.10 cm3"
 * @param {object} instrument  the curated instrument record
 * @param {number} trueValue   the true reading, already rounded (scaleReading)
 * @returns {{ readable: boolean, value?: number, typed?: string, trueValue: number,
 *             error?: number, verdict?: 'right'|'precision'|'misread',
 *             tooCoarse?: boolean, tooFine?: boolean }}
 *   - right: the same reading, written to the instrument's precision.
 *   - precision: the right reading, but written too coarsely ("10.1" on a
 *     burette) or claiming more than the scale can show ("10.12").
 *   - misread: a different reading - more than half a step from the truth.
 */
export function checkRecorded(text, instrument, trueValue) {
  const match = /^\s*(\d+(?:\.(\d*))?|\.\d+)\s*(ml|cm3|cm³|°c|c)?\s*$/i.exec(String(text ?? ''));
  if (!match) return { readable: false, trueValue };
  const typed = match[1];
  const value = Number(typed);
  const fraction = typed.includes('.') ? typed.split('.')[1] : '';
  const expected = decimalsFor(instrument.readTo);
  const steps = value / instrument.readTo;
  const onStep = Math.abs(steps - Math.round(steps)) < 1e-6;
  const error = Number((value - trueValue).toFixed(6));
  const tooCoarse = fraction.length < expected;
  const tooFine = fraction.length > expected || !onStep;
  const withinReading = Math.abs(error) <= instrument.readTo / 2 + 1e-9;
  let verdict = 'misread';
  if (withinReading) verdict = !tooCoarse && !tooFine && error === 0 ? 'right' : 'precision';
  return { readable: true, value, typed, trueValue, error, verdict, tooCoarse, tooFine };
}

/**
 * The sentence that tells the student how their reading compares, using
 * the instrument's own wording. `eye` is where they were looking from in
 * the close look, and `seen` what the scale showed from there. A wrong
 * reading is put down to parallax only when it IS what the scale showed
 * from above or below - parallax moves a reading a little, never by mL.
 */
export function readingSentence(check, instrument, { vesselName, eye = 'level', seen = null } = {}) {
  const unit = instrument.unit;
  const shown = (v) => `${roundToReading(v, instrument.readTo).toFixed(decimalsFor(instrument.readTo))} ${unit}`;
  const what = instrument.name.replace(/\s*\(.*\)$/, '').toLowerCase();
  if (!check.readable) {
    return `That is not a reading the ${vesselName} can give: write it as a number, such as ${shown(check.trueValue)}.`;
  }
  const yours = `You read the ${vesselName} as ${check.typed} ${unit}.`;
  if (check.verdict === 'right') {
    return `${yours} Right, and written to the ${instrument.readTo} ${unit} a ${what} is read to.`;
  }
  if (check.verdict === 'precision') {
    const why = check.tooCoarse
      ? `write it to the ${instrument.readTo} ${unit} a ${what} is read to: ${shown(check.trueValue)}. Leaving off the last figure says it was read less closely than it was`
      : `a ${what} is read only to the nearest ${instrument.readTo} ${unit}, so ${shown(check.trueValue)} - a figure finer than that is a guess`;
    return `${yours} That is the right reading, but ${why}.`;
  }
  const off = Math.abs(check.error);
  const fromParallax = (eye === 'above' || eye === 'below') && typeof seen === 'number'
    && Math.abs(check.value - seen) <= instrument.readTo / 2 + 1e-9;
  const parallax = fromParallax
    ? ` You were looking from ${eye === 'above' ? 'above' : 'below'} the meniscus: that is parallax. Read with your eye level with the bottom of the meniscus.`
    : '';
  return `${yours} The true reading is ${shown(check.trueValue)}: yours is ${off.toFixed(decimalsFor(instrument.readTo))} ${unit} ${check.error > 0 ? 'too high' : 'too low'}.${parallax}`;
}

/**
 * Where a titration stands, from the amounts already in the flask: how far
 * short of the end point, or how far past it, in mL of the titrant and in
 * drops (stage 2.5). Plain arithmetic on curated amounts - the titrant's
 * molarity and the strong acid or base each side carries (`acidBase`) -
 * and only for a titrant that is a curated strong acid or strong base.
 *
 * The student is NOT told this when they read the burette: "six drops
 * past" would give away the true titre before they have worked out their
 * answer. The guided runner keeps it, and names it with the answer.
 *
 * @param {{ id: string, molarity: number }} titrant  what ran out of the burette
 * @param {Array<{id: string, mol?: number}>} contents what is in the flask now
 * @param {Function} getChemical
 * @returns {null | { pastMl: number, shortMl: number, pastDrops: number, shortDrops: number }}
 */
export function endPointState(titrant, contents, getChemical) {
  const own = getChemical(titrant?.id)?.acidBase;
  if (!own || !(titrant.molarity > 0)) return null;
  let left = 0;
  let opposing = 0;
  for (const item of contents) {
    if (typeof item.mol !== 'number') continue;
    if (item.id === titrant.id) { left += item.mol; continue; }
    const other = getChemical(item.id)?.acidBase;
    if (other && other.kind !== own.kind) opposing += item.mol * other.perFormula;
  }
  const mlOf = (mol) => Number(((mol / titrant.molarity) * 1000).toFixed(3));
  const pastMl = mlOf(left);
  const shortMl = mlOf(opposing / own.perFormula);
  return {
    pastMl,
    shortMl,
    pastDrops: Math.round(pastMl / DROP_ML),
    shortDrops: Math.round(shortMl / DROP_ML),
  };
}
