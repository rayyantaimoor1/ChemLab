/**
 * safety-check.js - the short check before Free Lab starts (stage 2.6.3).
 *
 * Goggles on, lab coat on, long hair tied back: the student ticks each one,
 * then begins. A hazard alert then names which of those protects against
 * it, or says plainly that none does (a toxic gas needs a fume hood).
 *
 * What each item protects against, and which items protect against which
 * hazard, is curated with sources in src/data/safety-check.json. This file
 * only draws the check and words the alert's line.
 *
 * A teacher can switch the check off from the top bar. That choice is kept
 * on this PC (localStorage, inside the app - nothing leaves the machine),
 * because a lab PC set up by a teacher should stay set up.
 */

import safetyData from '../data/safety-check.json' with { type: 'json' };

const STORAGE_KEY = 'chemlab.safetyCheck';

export const SAFETY_ITEMS = safetyData.items;

/** Whether the check appears when the app opens. On unless a teacher turned it off. */
export function safetyCheckEnabled() {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSafetyCheckEnabled(on) {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // A PC that keeps nothing simply asks again next time.
  }
}

function listWords(words) {
  return words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/**
 * The hazard alert's line about the student's kit, or null when the check
 * was not done (a teacher turned it off) or nothing is on record for this
 * kind of hazard.
 *
 * @param {object}        hazard  a hazard from reactions.json, gas-handling.json or technique-hazards.json
 * @param {string[]|null} kit     the items the student ticked, or null
 */
export function protectionLine(hazard, kit) {
  if (!hazard || !Array.isArray(kit)) return null;
  const entry = safetyData.protectsAgainst[hazard.type] || null;
  const items = Array.isArray(hazard.protectedBy) ? hazard.protectedBy : entry?.items;
  if (Array.isArray(items) && items.length > 0) {
    const shorts = items.map((id) => SAFETY_ITEMS.find((item) => item.id === id)?.short).filter(Boolean);
    return `Protecting you here: ${listWords(shorts)}.`;
  }
  return entry?.note || null;
}

/** The notebook's line once the check is done. */
export function checkSentence(kit) {
  const labels = SAFETY_ITEMS.filter((item) => kit.includes(item.id)).map((item) => item.label.toLowerCase());
  return `Safety check before starting: ${labels.join('; ')}.`;
}

/**
 * Shows the check over the whole window, and calls onDone with the ticked
 * items when the student begins. Begin stays disabled until every item is
 * ticked: the point is to stop and think about each one.
 *
 * @param {HTMLElement} host
 * @param {Function}    onDone  (kitIds) => void
 */
export function showSafetyCheck(host, onDone) {
  host.innerHTML = '';
  host.hidden = false;

  const overlay = document.createElement('div');
  overlay.className = 'safety-check';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'safety-check-title');

  const panel = document.createElement('form');
  panel.className = 'safety-check__panel';

  const title = document.createElement('h2');
  title.id = 'safety-check-title';
  title.className = 'safety-check__title';
  title.textContent = 'Before you start';
  panel.appendChild(title);

  const lead = document.createElement('p');
  lead.className = 'safety-check__lead';
  lead.textContent = 'In a real lab you would check these before touching anything. Tick each one.';
  panel.appendChild(lead);

  const boxes = [];
  for (const item of SAFETY_ITEMS) {
    const row = document.createElement('label');
    row.className = 'safety-check__item';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = item.id;
    boxes.push(box);
    const words = document.createElement('span');
    const name = document.createElement('strong');
    name.textContent = item.label;
    const why = document.createElement('span');
    why.className = 'safety-check__why';
    why.textContent = `Protects ${item.protects}.`;
    words.append(name, why);
    row.append(box, words);
    panel.appendChild(row);
  }

  const begin = document.createElement('button');
  begin.type = 'submit';
  begin.className = 'safety-check__begin';
  begin.textContent = 'Begin';
  begin.disabled = true;
  panel.appendChild(begin);

  const note = document.createElement('p');
  note.className = 'safety-check__note';
  note.textContent = 'A teacher can turn this check off with "Safety check" in the top bar.';
  panel.appendChild(note);

  const update = () => {
    begin.disabled = !boxes.every((box) => box.checked);
  };

  // Tab stays inside the check, as in any dialog that must be answered.
  overlay.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const stops = [...boxes, begin].filter((el) => !el.disabled);
    const at = stops.indexOf(document.activeElement);
    const next = event.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : (at === stops.length - 1 ? 0 : at + 1);
    event.preventDefault();
    stops[next].focus();
  });
  for (const box of boxes) box.addEventListener('change', update);

  panel.addEventListener('submit', (event) => {
    event.preventDefault();
    if (begin.disabled) return;
    host.hidden = true;
    host.innerHTML = '';
    onDone(boxes.map((box) => box.value));
  });

  overlay.appendChild(panel);
  host.appendChild(overlay);
  boxes[0]?.focus();
}

export default { safetyCheckEnabled, setSafetyCheckEnabled, protectionLine, checkSentence, showSafetyCheck, SAFETY_ITEMS };
