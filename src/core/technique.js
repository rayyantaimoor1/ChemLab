/**
 * technique.js - technique hazards: dangers that come from HOW something
 * was done, not WHAT was mixed (stage 2.6.2, owner approved 2026-12-14).
 *
 * Water poured into concentrated acid, a stoppered flask over a flame, a
 * beaker filled past its brim, a test tube boiling with its mouth towards
 * someone, too big a piece of sodium. Each is curated, with sources, in
 * src/data/technique-hazards.json: what the danger is and the right way
 * to do it. Like a hazard reaction, an entry teaches what not to do and
 * never how to cause harm.
 *
 * Every check here only LOOKS. It is told what was just done and what the
 * vessel holds, and returns the curated hazard or null. It changes
 * nothing, so the chemistry is exactly what reactions.json says either
 * way.
 *
 * No DOM access here - src/core/ is pure logic.
 */

import techniqueHazards from '../data/technique-hazards.json' with { type: 'json' };

const byKind = new Map(techniqueHazards.map((entry) => [entry.trigger.kind, entry]));

/** The hazard as the alert shows it, marked as being about technique. */
function asHazard(entry) {
  if (!entry) return null;
  const { trigger, sources, ...shown } = entry;
  return Object.freeze({ ...shown, technique: true });
}

/** The curated entry for a kind of check, for callers that need its numbers. */
export function techniqueEntry(kind) {
  return byKind.get(kind) || null;
}

/**
 * Something was added or poured into a vessel.
 *
 * @param {object} what
 * @param {string[]} what.addedIds     what went in
 * @param {object[]} what.before       the vessel's contents before: [{ id, amount, unit }]
 * @param {object}   [what.addedGrams] grams of each solid that went in, by id
 * @param {number}   [what.spilled]    how much ran over the rim
 * @returns {object|null} the curated hazard, or null
 */
export function hazardForAdding({ addedIds = [], before = [], addedGrams = {}, spilled = 0 }) {
  const heldIds = new Set(before.filter((c) => !(typeof c.amount === 'number' && c.amount <= 0)).map((c) => c.id));

  // Too big a piece of a reactive metal, into water.
  const piece = byKind.get('pieceTooBig');
  if (piece) {
    const { metals = {}, into = [] } = piece.trigger;
    const water = into.some((id) => heldIds.has(id) || addedIds.includes(id));
    const tooBig = Object.entries(metals).some(([metalId, { maxPieceG }]) =>
      (addedGrams[metalId] ?? 0) > maxPieceG
      // Water poured onto a piece already in the vessel.
      || (into.some((id) => addedIds.includes(id)) && heldGrams(before, metalId) > maxPieceG));
    if (water && tooBig) return asHazard(piece);
  }

  // Water into concentrated acid. Acid into water is the right way round.
  const acid = byKind.get('adding');
  if (acid) {
    const { adding = [], into = [] } = acid.trigger;
    if (adding.some((id) => addedIds.includes(id)) && into.some((id) => heldIds.has(id))) return asHazard(acid);
  }

  if (spilled > 0) return asHazard(byKind.get('overflow'));
  return null;
}

function heldGrams(contents, id) {
  const entry = contents.find((c) => c.id === id && c.unit === 'g');
  return entry && typeof entry.amount === 'number' ? entry.amount : 0;
}

/**
 * Heat is under a vessel. `closed` is a stopper with no tube or condenser;
 * `pointedAtSomeone` is a held tube's mouth towards the person beside you.
 *
 * @param {object} what
 * @param {number}  what.level            the heat setting, -1 to 3
 * @param {string}  what.type             the vessel's kind
 * @param {boolean} what.closed
 * @param {boolean} what.pointedAtSomeone
 * @returns {object|null}
 */
export function hazardForHeating({ level, type, closed = false, pointedAtSomeone = false }) {
  if (!(level > 0)) return null;
  if (closed) return asHazard(byKind.get('heatingClosed'));
  const pointed = byKind.get('heatingPointed');
  if (pointed && pointedAtSomeone && (pointed.trigger.vesselTypes || []).includes(type)) return asHazard(pointed);
  return null;
}

/** The size of a safe piece of a metal, or null for a metal with no limit on record. */
export function smallPieceFor(chemicalId) {
  const piece = byKind.get('pieceTooBig');
  if (!piece || !piece.trigger.metals?.[chemicalId]) return null;
  return { grams: piece.trigger.smallPieceG, maxPieceG: piece.trigger.metals[chemicalId].maxPieceG };
}

export default { hazardForAdding, hazardForHeating, smallPieceFor, techniqueEntry };
