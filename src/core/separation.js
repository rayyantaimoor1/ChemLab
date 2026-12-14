/**
 * separation.js — what a separation moves, and where (stage 2.4).
 *
 * WHY THIS FILE EXISTS
 * Filtering, evaporating, distilling and running off a layer are how a
 * chemist gets things apart. The owner approved them on 2026-12-14
 * (docs/STAGE_2_4_DESIGN.md) on one condition: a separation only MOVES
 * what is already in a vessel. It never makes or destroys a substance and
 * never runs a reaction. This file works out what moves, from curated data
 * only: a substance's state, its boiling point, a solution's
 * `crystallisesAs`, a solid's `solubilityCurve`, and a rule's `layers`.
 * actions.js does the moving and writes the notebook.
 *
 * NO DOM AND NO FILES. This folder is pure logic.
 */

import separationData from '../data/separation.json' with { type: 'json' };

/**
 * How fast an open vessel at its boiling point loses liquid, in mL per
 * second, by heat setting (0 off, 1-3 burner; a water bath counts as 1).
 * Chosen so a dish of solution visibly boils down in a minute or two - a
 * display pace, not a measured rate, like the gas pace in gas-transfer.js.
 */
export const BOIL_ML_PER_S = Object.freeze([0, 0.05, 0.1, 0.2]);

/**
 * Filter paper holds some of the liquid, so a residue is damp with the
 * filtrate until it is washed (owner approved 2026-12-14). Half a
 * millilitre is a display choice: no page we could open gives a figure.
 */
export const DAMP_ML = 0.5;

/** Below this much of a dissolved substance, a washed residue counts as clean. */
export const CLEAN_MOL = 1e-6;

/** The sourced caveat for distilling liquids that mix (separation.json). */
export const MIXED_DISTILLATE = Object.freeze(separationData.mixedDistillate);

const WATER_IDS = new Set(['water', 'water_distilled']);

/** Water from a boiling solution comes over, and is collected, as pure water. */
export const DISTILLED_WATER_ID = 'water_distilled';

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * Grams of a solid that 100 g of water holds at a temperature, from its
 * curated solubility curve: straight lines between the points, and the
 * nearest end beyond them. null when the solid has no curve.
 */
export function solubilityAt(solid, tempC) {
  const curve = solid?.solubilityCurve;
  if (!Array.isArray(curve) || curve.length === 0 || !isNumber(tempC)) return null;
  if (tempC <= curve[0].tempC) return curve[0].g;
  for (let i = 1; i < curve.length; i += 1) {
    const a = curve[i - 1];
    const b = curve[i];
    if (tempC <= b.tempC) return a.g + ((b.g - a.g) * (tempC - a.tempC)) / (b.tempC - a.tempC);
  }
  return curve[curve.length - 1].g;
}

/** The liquids in a vessel's contents: everything measured in mL. */
function liquidsIn(contents, getChemical) {
  return contents.filter((item) => {
    const state = getChemical(item.id)?.state;
    return (state === 'liquid' || state === 'aqueous') && item.unit === 'mL' && isNumber(item.amount) && item.amount > 0;
  });
}

/** Millilitres of water in a vessel: its water plus the water of its solutions (1 mL ≈ 1 g). */
export function waterMl(contents, getChemical) {
  return liquidsIn(contents, getChemical)
    .filter((item) => WATER_IDS.has(item.id) || getChemical(item.id)?.state === 'aqueous')
    .reduce((sum, item) => sum + item.amount, 0);
}

/**
 * What boils off a vessel's liquid, if the lab knows.
 *
 * Water boils off solutions whose dissolved substance is curated to stay
 * behind (`crystallisesAs`); a solution without it might give off its
 * solute too - hydrochloric acid and ammonia solution do - so the lab does
 * not boil it down. Two different liquids are boiled only when a curated
 * rule says they mix (a noReaction rule with no layers, ethanol and water),
 * and then the one with the lower boiling point comes off first.
 *
 * @returns {{ boils: string|null, boilingPointC: number|null, mixed: boolean,
 *   ofWater: boolean, unknown: string|null, reason?: string }}
 *   `unknown` names what stopped it, for the notebook, and `reason` says
 *   why: 'solute', 'amount', 'boilingPoint' or 'mixture'. null when it can boil.
 */
export function whatBoils(contents, getChemical, reactions) {
  const liquids = liquidsIn(contents, getChemical);
  const none = { boils: null, boilingPointC: null, mixed: false, ofWater: false, unknown: null };
  if (liquids.length === 0) return none;

  const kinds = new Map(); // liquid id that boils -> boiling point
  for (const item of liquids) {
    const chemical = getChemical(item.id);
    if (WATER_IDS.has(item.id)) {
      kinds.set(DISTILLED_WATER_ID, 100);
    } else if (chemical?.state === 'aqueous') {
      if (!chemical.crystallisesAs) return { ...none, unknown: item.id, reason: 'solute' };
      // Without a count of what is dissolved, the lab cannot say how much
      // solid is left, or when crystals start.
      if (!isNumber(item.mol)) return { ...none, unknown: item.id, reason: 'amount' };
      kinds.set(DISTILLED_WATER_ID, 100);
    } else if (isNumber(chemical?.boilingPointC)) {
      kinds.set(item.id, chemical.boilingPointC);
    } else {
      return { ...none, unknown: item.id, reason: 'boilingPoint' };
    }
  }

  if (kinds.size > 1) {
    const ids = [...kinds.keys()].sort();
    const mix = (reactions || []).find((rule) => rule.noReaction === true && !rule.layers
      && rule.reactants.length === ids.length && [...rule.reactants].sort().every((id, k) => id === ids[k]));
    if (!mix) return { ...none, unknown: ids.find((id) => id !== DISTILLED_WATER_ID) ?? ids[0], reason: 'mixture' };
  }

  const [boils, boilingPointC] = [...kinds.entries()].sort((a, b) => a[1] - b[1])[0];
  return { boils, boilingPointC, mixed: kinds.size > 1, ofWater: boils === DISTILLED_WATER_ID, unknown: null };
}

/**
 * Which species to take `ml` of when `boils` boils off: a pure liquid is
 * itself; water comes from the vessel's water first, then from its
 * solutions, each giving up its share.
 * @returns {Array<{ id: string, ml: number }>}
 */
export function boilOffPlan(contents, getChemical, boils, ml) {
  if (!(ml > 0)) return [];
  if (boils !== DISTILLED_WATER_ID) {
    const item = contents.find((c) => c.id === boils);
    return item ? [{ id: boils, ml: Math.min(ml, item.amount) }] : [];
  }
  const plan = [];
  let left = ml;
  for (const item of liquidsIn(contents, getChemical).filter((c) => WATER_IDS.has(c.id))) {
    const take = Math.min(left, item.amount);
    if (take > 0) plan.push({ id: item.id, ml: take });
    left -= take;
  }
  const solutions = liquidsIn(contents, getChemical).filter((c) => getChemical(c.id)?.state === 'aqueous');
  const total = solutions.reduce((sum, c) => sum + c.amount, 0);
  if (left > 0 && total > 0) {
    const share = Math.min(1, left / total);
    for (const item of solutions) plan.push({ id: item.id, ml: item.amount * share });
  }
  return plan;
}

/**
 * Crystals: for each solution whose substance crystallises as a curated
 * solid, how many moles should come out of solution (positive) or go
 * back into it (negative) at this temperature.
 *
 * With a curated solubility curve, the most that stays dissolved is the
 * curve's grams per 100 g of water at this temperature - so a hot,
 * concentrated solution grows crystals as it cools, and they dissolve
 * again if it is warmed. Without a curve, the substance only comes out
 * when the water has all gone.
 *
 * @returns {Array<{ solutionId: string, solidId: string, mol: number }>}
 */
export function crystalPlan(contents, getChemical, tempC) {
  const water = waterMl(contents, getChemical);
  const plan = [];
  for (const item of contents) {
    const chemical = getChemical(item.id);
    if (chemical?.state !== 'aqueous' || !chemical.crystallisesAs || !isNumber(item.mol)) continue;
    const solid = getChemical(chemical.crystallisesAs);
    if (!solid || !isNumber(solid.molarMass)) continue;
    const held = contents.find((c) => c.id === solid.id);
    const heldMol = held && isNumber(held.amount) ? held.amount / solid.molarMass : 0;

    let mostMol;
    if (water <= 1e-6) mostMol = 0;
    else {
      const g = solubilityAt(solid, tempC);
      if (g === null) mostMol = Infinity;
      else mostMol = (g * water) / 100 / solid.molarMass;
    }

    if (item.mol > mostMol + 1e-9) plan.push({ solutionId: item.id, solidId: solid.id, mol: item.mol - mostMol });
    else if (heldMol > 0 && item.mol < mostMol - 1e-9) {
      plan.push({ solutionId: item.id, solidId: solid.id, mol: -Math.min(heldMol, mostMol - item.mol) });
    }
  }
  return plan;
}

/**
 * The two layers a separating funnel can part: a curated rule's `layers`
 * whose liquids are all in the vessel, lowest (densest) first. Only
 * layers that are what they look like - a layer whose `looksLike` shows a
 * solute moved into it (bromine into benzene) cannot be run off yet,
 * because the lab cannot say where that solute goes.
 *
 * @returns {{ layers: string[]|null, unknown: boolean }}
 */
export function layersIn(speciesIds, getChemical, reactions) {
  const present = new Set(speciesIds);
  const rule = (reactions || []).find((r) => Array.isArray(r.layers) && r.layers.every((layer) => present.has(layer.liquid)));
  if (!rule) return { layers: null, unknown: false };
  if (rule.layers.some((layer) => layer.looksLike && layer.looksLike !== layer.liquid)) return { layers: null, unknown: true };
  const layers = rule.layers
    .map((layer) => layer.liquid)
    .sort((a, b) => (getChemical(b)?.density ?? 0) - (getChemical(a)?.density ?? 0));
  return { layers, unknown: false };
}

export default {
  BOIL_ML_PER_S, DAMP_ML, CLEAN_MOL, MIXED_DISTILLATE, DISTILLED_WATER_ID,
  solubilityAt, waterMl, whatBoils, boilOffPlan, crystalPlan, layersIn,
};
