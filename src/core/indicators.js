/**
 * indicators.js — what colour an acid-base indicator shows, read off the
 * vessel's pH (BUILD_PHASE_2.md stage 2.2.5, owner approved 2026-11-22).
 *
 * WHY THIS FILE EXISTS
 * A titration's end point is seen as a colour: phenolphthalein is pink in
 * the alkali and goes colourless the moment the acid is no longer short.
 * That colour follows the pH, and the pH changes drop by drop - so it could
 * not be written as reactions without a rule for every possible mixture.
 *
 * HOW IT WORKS, AND WHY IT IS NOT GUESSING (CLAUDE.md section 6)
 * An indicator chemical carries a curated `indicator` field: its colour in
 * each pH band, with a source. This file only looks the vessel's pH up in
 * those bands. The pH itself is the engine's - curated, or worked out from
 * a strong excess (stage 2.2, option b+). No pH, no colour: the answer is
 * "not known", never a guess.
 *
 * AN INDICATOR TAKES NO PART IN REACTIONS
 * A few drops of indicator change nothing about the chemistry in the flask,
 * so the engine leaves indicators out when it looks for a rule (engine.js),
 * and adding one does not disturb the vessel's pH (container.js).
 *
 * The bench (src/ui/appearance.js) and the notebook (actions.js) both read
 * the colour from here, so the two can never disagree.
 *
 * NO DOM AND NO FILES. This folder is pure logic.
 */

/** True for a chemical with a curated indicator colour scale. */
export function isIndicator(chemical) {
  return Boolean(chemical && chemical.indicator && Array.isArray(chemical.indicator.bands));
}

/**
 * The band an indicator is in at this pH, or null when the pH is not known.
 * Bands are in rising order; each runs up to (not including) its `belowPH`,
 * and the last has none.
 */
export function bandAt(chemical, pH) {
  if (!isIndicator(chemical) || typeof pH !== 'number') return null;
  for (const band of chemical.indicator.bands) {
    if (typeof band.belowPH !== 'number' || pH < band.belowPH) return band;
  }
  return null;
}

/**
 * The indicator in a vessel and the colour it shows.
 *
 * @param {object}   snapshot     container.snapshot(): speciesIds and pH
 * @param {Function} getChemical  (id) => curated record or null
 * @returns {null | { id, name, colorName, colorHex }}
 *   null when there is no indicator in the vessel. colorName and colorHex
 *   are null when the vessel's pH is not known.
 */
export function indicatorReading(snapshot, getChemical) {
  const ids = snapshot?.speciesIds || [];
  const id = ids.find((speciesId) => isIndicator(getChemical(speciesId)));
  if (!id) return null;
  const chemical = getChemical(id);
  const band = bandAt(chemical, snapshot.pH);
  return {
    id,
    name: chemical.name,
    colorName: band ? band.colorName : null,
    colorHex: band ? band.colorHex : null,
  };
}

/**
 * The notebook's sentence when an action changed what the indicator shows,
 * or '' when it did not. `before` and `after` are indicatorReading results.
 */
export function describeIndicatorChange(before, after) {
  if (!after || !after.colorName) return '';
  const name = after.name.charAt(0).toLowerCase() + after.name.slice(1);
  if (!before) {
    return after.colorName === 'colourless'
      ? `The ${name} stayed colourless.`
      : `The ${name} turned ${after.colorName}.`;
  }
  if (before.colorName === after.colorName) return '';
  if (after.colorName === 'colourless' && before.colorName) {
    return `The ${before.colorName} colour of the ${name} disappeared.`;
  }
  return `The ${name} turned ${after.colorName}.`;
}
