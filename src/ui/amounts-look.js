/**
 * amounts-look.js — what the "Look closely" panel says about HOW MUCH is
 * in a vessel, and which reagent ran out (BUILD_PHASE_2.md stage 2.2.4).
 *
 * WHY THIS FILE EXISTS
 * Since stage 2.2 the engine counts moles: only the limiting reagent runs
 * out, and the excess stays. None of that can be seen in a beaker of
 * colourless liquid, so the close look lists each substance with its
 * measured amount (mL or g) and its millimoles, and says what the last
 * reaction used up and left over.
 *
 * IT ONLY READS (CLAUDE.md section 4)
 * The amounts come straight from the container's snapshot and the engine's
 * own summary of the last reaction. Nothing here works any amount out, so
 * the panel can never disagree with the notebook. The number wording is
 * shared with the notebook (src/core/amounts-notebook.js) for the same
 * reason.
 */

import { roundForReading, amountWords, amountIsHidden, involvesHiddenAmount } from '../core/amounts-notebook.js';

/**
 * One row per substance: [name, "8.5 mL · 8.5 mmol"].
 * A substance whose moles are not known (a "dilute" solution, a gas from a
 * cylinder) shows its amount only - the panel never guesses a number.
 *
 * A vessel that holds a titration's unknown, or what was made from it,
 * states no amount at all (`hideAll`, stage 2.5): the salt's mmol is the
 * unknown's, and the volumes tell the titre - the answer the student is
 * working out from the burette.
 *
 * @param {object[]} contents  [{ chemicalId, amount, unit, mol }]
 * @param {Function} getChemical
 * @param {{ hideAll?: boolean }} [options]
 */
export function amountRows(contents, getChemical, { hideAll = false } = {}) {
  return contents.map(({ chemicalId, amount, unit, mol }) => {
    const chemical = getChemical(chemicalId);
    if (hideAll) {
      return [chemical?.name || chemicalId, amountIsHidden(chemical)
        ? 'mmol unknown - find it by titration'
        : 'not shown - it would give the titration away'];
    }
    const parts = [];
    if (typeof amount === 'number' && amount > 0 && unit) parts.push(`${roundForReading(amount)} ${unit}`);
    // A titration's unknown: its moles are the answer (stage 2.2.5).
    if (amountIsHidden(chemical)) parts.push('mmol unknown - find it by titration');
    else if (typeof mol === 'number') parts.push(`${roundForReading(mol * 1000)} mmol`);
    if (parts.length === 0) parts.push('amount not measured');
    return [chemical?.name || chemicalId, parts.join(' · ')];
  });
}

/**
 * "Hydrochloric acid ran out first; lead(II) nitrate solution left over
 * (0.25 mmol)", or null when the last reaction counted nothing.
 *
 * @param {{ usedUp: string[], leftOver: {id, mol}[] } | null} summary
 * @param {Function} getChemical
 */
export function limitingText(summary, getChemical) {
  if (!summary || summary.usedUp.length === 0) return null;
  const nameOf = (id) => getChemical(id)?.name || id;
  const used = summary.usedUp.map(nameOf).join(', ');
  const ranOut = summary.usedUp.length === 1 ? `${used} ran out first (the limiting reagent)` : `${used} were used up`;
  if (summary.leftOver.length === 0) return `${ranOut}.`;
  // Against a hidden unknown no amount is stated, as in the notebook.
  const hidden = involvesHiddenAmount(summary, getChemical);
  const left = summary.leftOver
    .map(({ id, mol }) => {
      const words = hidden ? null : amountWords(getChemical(id), mol);
      return words ? `${nameOf(id)} (${words})` : nameOf(id);
    })
    .join(', ');
  return `${ranOut}; left over in excess: ${left}.`;
}
