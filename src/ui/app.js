/**
 * app.js — the renderer's entry point. Loaded by index.html.
 *
 * WHY THIS FILE EXISTS
 * Something has to create the containers, wire actions.js and notebook.js
 * together, and turn that into the exact read-only shape UI.md section 1
 * defines - then hand it to the zone modules (shelf.js, bench.js, panels.js)
 * so THEY never have to touch src/core/ directly. This file is that
 * something. It is not named in CLAUDE.md section 4's file tree; it exists
 * because nothing else does this job, and every zone needs the same state
 * and the same dispatch functions rather than each wiring its own copy.
 *
 * THE BOUNDARY RULE, APPLIED HERE
 * Everything below either reads state out of src/core/ (container snapshots,
 * engine.getChemical) or calls a dispatch function already built in
 * src/core/ (actions.js, notebook.js). It never decides what a reaction does,
 * what a colour means, or whether something is safe. If a future change to
 * this file needs to know chemistry, that chemistry belongs in src/core/, not
 * here - see UI.md section 1's "test of the boundary".
 */

import { amountIsHidden } from '../core/amounts-notebook.js';
import { safetyCheckEnabled, setSafetyCheckEnabled, showSafetyCheck, checkSentence } from './safety-check.js';
import { engine, ROOM_TEMPERATURE_C, OUTCOME } from '../core/engine.js';
import { createContainer } from '../core/container.js';
import { createActions } from '../core/actions.js';
import { createNotebook } from '../core/notebook.js';
import { createTools } from '../core/tools.js';
import { createExperimentRunner, STATUS as EXPERIMENT_STATUS } from '../core/experiments.js';
import { observationChoices, createExamSheet } from '../core/exam.js';
import { mountShelf } from './shelf.js';
import { mountBench } from './bench.js';
import { mountPanels, mountHazardAlert, mountPropertiesCard, notebookTagLabel } from './panels.js';
import {
  storageAvailable,
  loadSavedNotebook,
  createNotebookSaver,
  logUnknownCombination,
  exportNotebookText,
  sendProblemReport,
} from './notebook-storage.js';
import { formatNotebookForExport } from './notebook-export.js';
import { buildReportContext, withNote } from './problem-report.js';
import { appearanceFor, rememberReaction } from './appearance.js';
import { GLASSWARE } from './glassware.js';
import { heatLookFor, waterBathTarget } from './heat-look.js';
import { electrodeStreams } from './gas-bubbles.js';
import { STAND, CLAMPED_TYPES, OVER_A_VESSEL, basePosition, clampPosition } from './stand.js';
import { layersIn } from '../core/separation.js';
// The molecular viewers load after the first paint (stage 2.8.2).
import { loadViewers } from './lazy-viewers.js';
import { mountGuidedBar, mountGuidedStepCard, mountGuidedSummary } from './guided.js';
import { setReduceAnimation, setEffectsTier } from './effects.js';
// Frame rate, and when to lighten the effects (BUILD_UI.md UI.10.1).
import { createFrameMeter, createTierGovernor } from './perf.js';
// The lab's sounds, off by default (BUILD_UI.md UI.9).
import { setSoundEnabled } from './sound.js';

/* ------------------------------------------------------------------ *
 * The bench. It starts empty in both modes: in Free Lab the student takes
 * apparatus from the tray, and a guided experiment lays out its own
 * curated apparatus list when it starts (see startExperiment below).
 * ------------------------------------------------------------------ */

/**
 * The vessel types the apparatus tray offers, and the equipment a vessel
 * can be stood on. Both are UI-only presets over the same createContainer
 * factory src/core/container.js already exports - adding a type here never
 * touches src/core/, it only decides what name/capacity is passed in.
 *
 * EQUIPMENT AND WHY IT DRIVES HEAT
 * Standing a vessel on a piece of furniture is what actually turns its
 * burner on or drops it in ice - dispatch.setHeat(containerId, level) is the
 * exact same action the vessel's own heat buttons already call, so nothing
 * new had to be added to actions.js/container.js for this. `heats` says what
 * a kind of furniture does to whatever is standing on it: a burner supplies
 * whatever level its own knob is set to, an ice bath is always -1, and a
 * rack does not heat at all (0) - it exists only as a tidy resting place for
 * test tubes, the way it would on a real bench.
 */
// A vessel's drawn size (w, h) comes from its real proportions in
// glassware.js (BUILD_UI.md UI.2), so the layout and the drawing can never
// disagree about how big a beaker is.
const vesselType = (type, label, name, capacityMl) => ({
  label, name, capacityMl, w: GLASSWARE[type].w, h: GLASSWARE[type].h,
});

const VESSEL_TYPES = {
  beaker: vesselType('beaker', 'Beaker 250 mL', 'Beaker', 250),
  beaker_small: vesselType('beaker_small', 'Beaker 100 mL', 'Small beaker', 100),
  // A 16 × 150 mm test tube holds about 20 mL to the brim and a 25 × 150 mm
  // boiling tube about 55 mL (catalogue figures in glassware.js), so that
  // is what they hold here. Guided steps use 1–8 mL in a test tube, the
  // amounts real practicals use (owner's decision, 2026-11-17).
  test_tube: vesselType('test_tube', 'Test tube', 'Test tube', 20),
  boiling_tube: vesselType('boiling_tube', 'Boiling tube', 'Boiling tube', 55),
  flask: vesselType('flask', 'Conical flask', 'Conical flask', 250),
  flask_small: vesselType('flask_small', 'Small conical flask', 'Small flask', 100),
  cylinder: vesselType('cylinder', 'Measuring cylinder', 'Measuring cylinder', 100),
  burette: vesselType('burette', 'Burette 50 mL', 'Burette', 50),
  dish: vesselType('dish', 'Evaporating dish', 'Evaporating dish', 60),
  // A gas jar collects gas from a delivery tube, set up over water, upside
  // down or upright (stage 2.3.3). About 250 mL, the usual school size.
  gas_jar: vesselType('gas_jar', 'Gas jar', 'Gas jar', 250),
  // Separations (stage 2.4): a filter funnel lined with filter paper, a
  // separating funnel with its tap, and the round-bottomed flask a
  // distillation is done in. Both funnels are clamped above a vessel,
  // exactly as a burette is, and deliver into it.
  filter_funnel: vesselType('filter_funnel', 'Filter funnel + paper', 'Filter funnel', 60),
  separating_funnel: vesselType('separating_funnel', 'Separating funnel 100 mL', 'Separating funnel', 100),
  round_flask: vesselType('round_flask', 'Round-bottomed flask 250 mL', 'Round-bottomed flask', 250),
};

// topY is how far below the furniture's own top edge a vessel's BASE sits
// when it is stood on it - a burner's tripod ring is near its top, and so
// on. Standing a vessel is pure geometry from these three numbers; see
// standOn below. A bath's vessel sits down IN it, near the floor, so the
// water and ice come up round the glass (BUILD_UI.md UI.4.5).
const EQUIPMENT_TYPES = {
  burner: { label: 'Bunsen burner + tripod', name: 'Bunsen burner', heats: 1, w: 78, h: 104, topY: 6 },
  ice_bath: { label: 'Ice bath', name: 'Ice bath', heats: -1, w: 136, h: 54, topY: 49 },
  water_bath: { label: 'Water bath', name: 'Water bath', heats: 'bath', w: 136, h: 58, topY: 44 },
  rack: { label: 'Test-tube rack', name: 'Test-tube rack', heats: 0, w: 122, h: 66, topY: 14 },
  // A retort stand with boss and clamp (BUILD_UI.md UI.6.1): its clamp grips
  // a burette or a tube, its base holds the flask beneath. Where each goes
  // is stand.js; standOnStand below keeps who is where.
  stand: { label: 'Retort stand + clamp', name: 'Retort stand', heats: 0, w: STAND.w, h: STAND.h, topY: 0 },
  // A white tile, so a colour change shows against white. On its own a
  // vessel can stand on it; dropped on a retort stand it lies on the base.
  tile: { label: 'White tile', name: 'White tile', heats: 0, w: 96, h: 6, topY: 0 },
  // A fume cupboard (BUILD_UI.md UI.8.3, owner approved 2026-11-21): a
  // vessel stands inside on its worktop, behind the sash, and gas, fumes
  // and smoke made there are drawn up and away. Nothing about the
  // chemistry or the hazard warning changes - it is where the work is done.
  fume_cupboard: { label: 'Fume cupboard', name: 'Fume cupboard', heats: 0, w: 200, h: 250, topY: 236 },
};

// Which part of a retort stand a vessel is in: 'clamp' or 'base' (UI.6.1).
const standRoleByContainer = new Map();

// The water bath's dial (BUILD_UI.md UI.4.5, owner's choice 2026-11-20):
// off - water at room temperature - then 40, 60 and 80 °C, and a boiling
// water bath at 100 °C, which textbooks ask for by name.
const WATER_BATH_C = [ROOM_TEMPERATURE_C, 40, 60, 80, 100];

/**
 * What a vessel standing on this furniture gets: the heat level the engine
 * sees, and what to call it in the notebook. A water bath at any setting
 * above off counts as heating - Fehling's and Tollens' are warmed in one -
 * and the clock below holds the vessel at the bath's temperature. null for
 * a rack, which does nothing to temperature.
 */
function heatFrom(item) {
  if (!item) return null;
  if (item.kind === 'burner') return { level: item.level };
  if (item.kind === 'ice_bath') return { level: -1, how: { heater: 'ice bath' } };
  if (item.kind === 'water_bath') {
    return { level: item.level > 0 ? 1 : 0, how: { heater: 'water bath', atC: WATER_BATH_C[item.level] } };
  }
  return null;
}

/** Takes a vessel off whatever it stood on, as far as heat goes. */
function heatOff(containerId, item) {
  const from = heatFrom(item);
  if (from?.how) dispatch.setHeat(containerId, 0, { ...from.how, out: true });
  else if (from || containersById.get(containerId)?.getHeatLevel() !== 0) dispatch.setHeat(containerId, 0);
}

const MAX_VESSELS = 7;
const MAX_EQUIPMENT = 4;

/* The bench starts with nothing on it, in Free Lab and in guided mode
   alike - the mockup's own initial state is containers: [], and Reset
   returns to that same empty bench. Everything on it, glassware included,
   comes from the apparatus tray (addVessel below) or, for a guided
   experiment, is laid out automatically from that experiment's own
   curated apparatus list - see startExperiment's dispatch entry. */
const BASE_CONTAINER_DEFS = [];

/** Vessels blackened by a luminous flame, until they are put away (UI.4.1). */
const sootyContainers = new Set();

/** Vessels with a thermometer left standing in them (UI.4.3). */
const thermometerIn = new Set();

/** Vessels that boiled something off on the clock's last tick (stage 2.4). */
const boilingNow = new Set();

/** Millilitres boiled off each vessel since the bench was last redrawn for it. */
const boiledSinceDraw = new Map();
const BOIL_REDRAW_ML = 1;

/** A separating funnel's layers, lowest first, or null when it holds one layer. */
function layersFor(snapshot) {
  const { layers } = layersIn(snapshot.speciesIds, engine.getChemical, engine.getAllReactions());
  if (!layers) return null;
  return layers
    .map((id) => ({ chemicalId: id, ml: snapshot.contents.find((c) => c.id === id)?.amount ?? 0 }))
    .filter((layer) => layer.ml > 0);
}

/**
 * Liquid poured into a filter funnel clamped above a vessel runs straight
 * through the paper (stage 2.4): the mixture is swirled and poured, solid
 * and all, and the filtrate collects below. Water added to the funnel
 * washes the residue the same way.
 */
function filterInto(funnelId) {
  const funnel = containersById.get(funnelId);
  const below = clampedOverByContainer.get(funnelId);
  if (!funnel || funnel.type !== 'filter_funnel' || !below || funnel.getVolumeMl() <= 0) return null;
  // Not judged by guided mode: the student added the water; it running
  // through is the paper's doing, not a second action of theirs.
  return filterByItself(funnelId, below);
}

/** "a beaker", "an evaporating dish", "an ice bath" - capitalised to start a sentence. */
function withArticle(noun, capital = false) {
  const article = /^[aeiou]/i.test(noun) ? 'an' : 'a';
  return `${capital ? article[0].toUpperCase() + article.slice(1) : article} ${noun}`;
}

function buildContainer(def) {
  return createContainer({ ...def, gasJar: def.type === 'gas_jar', getChemical: engine.getChemical });
}

const containers = BASE_CONTAINER_DEFS.map(buildContainer);
const containersById = new Map(containers.map((container) => [container.id, container]));

// Bench furniture: burner, ice bath, rack. Purely UI-layer state - the
// mockup's own header comment calls containers/hazard/notebook/mode/guided
// "UI.md section 1 verbatim"; this is additional presentational state
// layered on top of that contract, the same way selectedToolId and
// viewingChemicalId already are below.
const equipment = [];
let nextVesselNumber = {};
let nextEquipmentNumber = {};

/* ------------------------------------------------------------------ *
 * The bench is a canvas, not a list.
 *
 * Every vessel and every piece of furniture has its own x/y on the bench
 * top, and a student moves it by dragging it - onto another vessel to
 * pour, onto a burner to heat it. That is the whole interaction model, so
 * position is real state rather than a layout detail, and it lives here
 * with everything else rather than being invented by the renderer.
 *
 * bench.js reports the canvas's own size through setBenchSize, because
 * where a new vessel can be put down depends on how big the bench is and
 * this file is not allowed to touch the DOM to find out.
 * ------------------------------------------------------------------ */

const positionByContainer = new Map();
let benchSize = { width: 710, height: 530 };

// Which equipment (if any) each vessel is standing on, containerId ->
// equipmentId. A vessel not in this map is free-standing on the bench, and
// a free-standing vessel has NO heat control at all - there is nothing
// under it to supply heat, exactly as at a real bench.
const standOnByContainer = new Map();

// Which vessel or piece of furniture is currently selected. Only one of
// the two is ever set - selecting a vessel clears the equipment selection
// and vice versa - because the control strip at the foot of the bench
// shows the controls for exactly one thing at a time.
let selectedVesselId = null;
let selectedEquipmentId = null;

// Which vessel a burette is currently clamped above, buretteId -> targetId.
const clampedOverByContainer = new Map();

/* ------------------------------------------------------------------ *
 * Dipping a tool is a gesture, not a button press.
 *
 * The instrument goes into the liquid, sits there, and comes out again
 * before it reports anything - the reading is the END of the gesture. So
 * dipTool is not dispatched the instant the button is clicked: the vessel
 * is marked as being dipped (which is what bench.js draws), and the real
 * read happens when the instrument comes back out.
 *
 * The last reading then STAYS on the vessel, so the answer is visible on
 * the bench beside the glass rather than only as a line in the notebook.
 * ------------------------------------------------------------------ */

const DIP_DURATION_MS = 1250;

// containerId -> the toolId currently in it, while the dip is running.
const dippingByContainer = new Map();
// containerId -> the last reading taken from it, shown beside the vessel.
const stripByContainer = new Map();

/**
 * What the current is doing in each electrified vessel, containerId ->
 * the engine's own sentence about it.
 *
 * Switching the power on in something that cannot be electrolysed is a
 * real, correct outcome - the engine says "No observable change." or, for
 * a combination with no rule at all, that it is not in this version of the
 * lab yet. But with no ions to draw, the bench showed nothing whatsoever,
 * so a student could not tell a working cell from a broken app. This puts
 * the engine's OWN words on the vessel; nothing here is invented.
 */
const powerNoteByContainer = new Map();

function beginDip(toolId, containerId) {
  if (!toolId || !containersById.has(containerId)) return;
  if (dippingByContainer.has(containerId)) return;

  dippingByContainer.set(containerId, toolId);
  notify();

  setTimeout(() => {
    dippingByContainer.delete(containerId);
    // The vessel may have been put away mid-dip.
    if (!containersById.has(containerId)) {
      notify();
      return;
    }
    // The real read, through the ordinary dispatch: it logs to the
    // notebook, feeds the readings strip and lets guided mode judge the
    // step, exactly as it always did - only later.
    const result = dispatch.dipTool(toolId, containerId);
    if (result && result.reading) stripByContainer.set(containerId, result.reading);
    notify();
  }, DIP_DURATION_MS);
}

/** Where a newly-placed object's base sits: on the bench top, clear of the
 *  control strip along the bottom. */
function benchFloorY(h) {
  return Math.max(8, benchSize.height - 62 - 14 - h);
}

/** The old fixed spacing: the nth object every 134 px, wrapping when it runs
 *  out of width rather than marching off the edge. Now only the fallback. */
function freeX(w, index) {
  const width = benchSize.width - 116;
  return Math.max(8, Math.min(width - w, 16 + ((index * 134) % Math.max(140, width - w - 16))));
}

// Room left to the right of a new object for its compact label card
// (BUILD_UI.md UI.1.4). bench.js still resolves any overlap that remains.
const LABEL_ROOM = 130;

/**
 * Where a new object of width w goes: the first gap along the bench wide
 * enough for it and its label, then the first gap for it alone, then the
 * old fixed spacing. Measured against everything already on the bench.
 */
function placeNewObject(w, index) {
  // Each object already on the bench, as [left edge, right edge of its body].
  const bodies = [
    ...containers.map((c) => {
      const at = positionByContainer.get(c.id);
      return at ? [at.x, at.x + (VESSEL_TYPES[c.type]?.w ?? 110)] : null;
    }),
    ...equipment.map((item) => [item.x, item.x + EQUIPMENT_TYPES[item.kind].w]),
  ].filter(Boolean);
  const limit = benchSize.width - 8;
  // First try: the new object and its label clear of every object AND of
  // every object's own label, which sits to its right. Then: bodies clear
  // of bodies only. Then the old fixed spacing.
  const fits = (x, room) => x + w + room <= limit
    && bodies.every(([a, b]) => x + w + room + 12 <= a || x >= b + room + 12);
  for (const room of [LABEL_ROOM, 0]) {
    for (let x = 16; x + w <= limit; x += 8) {
      if (fits(x, room)) return x;
    }
  }
  return freeX(w, index);
}

function addVessel(type) {
  const def = VESSEL_TYPES[type];
  if (!def || containers.length >= MAX_VESSELS) return null;
  const n = (nextVesselNumber[type] = (nextVesselNumber[type] || 0) + 1);
  const id = `${type === 'test_tube' ? 'tube' : type}_${n}`;
  const container = buildContainer({ id, name: def.name, type, capacityMl: def.capacityMl });
  containers.push(container);
  containersById.set(id, container);
  positionByContainer.set(id, {
    x: placeNewObject(def.w, containers.length + equipment.length - 1),
    y: benchFloorY(def.h),
  });
  selectedVesselId = id;
  selectedEquipmentId = null;
  notebook.logAction({
    text: `${withArticle(def.name.toLowerCase(), true)} was taken from the apparatus tray and put on the bench.`,
    containerId: id,
    action: 'addVessel',
  });
  notify();
  return id;
}

function addEquipment(kind) {
  const def = EQUIPMENT_TYPES[kind];
  if (!def || equipment.length >= MAX_EQUIPMENT) return null;
  const n = (nextEquipmentNumber[kind] = (nextEquipmentNumber[kind] || 0) + 1);
  const id = `${kind}_${n}`;
  equipment.push({
    id,
    kind,
    level: 0,
    // A Bunsen burner's air hole (BUILD_UI.md UI.4.1). Open is the hot blue
    // heating flame; closed is the cooler, sooty, luminous yellow one.
    airHole: kind === 'burner' ? 'open' : null,
    // A retort stand: whether a white tile lies on its base, and the height
    // its clamp grips at (stand.js), once something is in it.
    tile: false,
    gripY: null,
    x: placeNewObject(def.w, containers.length + equipment.length),
    y: benchFloorY(def.h),
  });
  selectedEquipmentId = id;
  selectedVesselId = null;
  notebook.logAction({
    text: `${withArticle(def.name.toLowerCase(), true)} was set up on the bench.`,
    containerId: null,
    action: 'addEquipment',
  });
  notify();
  return id;
}

/**
 * Stands a vessel on a piece of equipment, or takes it off (equipmentId
 * null). This is the one place that turns "furniture" into "temperature":
 * it calls the exact same dispatch.setHeat the burner's own knob calls, so
 * container.js never has to know equipment exists at all.
 *
 * It also snaps the vessel physically onto the furniture, centred on it and
 * sitting at its topY - a beaker on a tripod is actually resting on the
 * tripod, not merely flagged as associated with it.
 */
function standOn(containerId, equipmentId) {
  const container = containersById.get(containerId);
  if (!container) return;

  if (!equipmentId) {
    if (!standOnByContainer.has(containerId)) return;
    const was = equipment.find((eq) => eq.id === standOnByContainer.get(containerId));
    leaveFurniture(containerId);
    heatOff(containerId, was);
    // A bath's own line already says the vessel was taken out of it.
    if (!heatFrom(was)?.how) {
      notebook.logAction({
        text: `${container.name} was lifted off the bench furniture.`,
        containerId,
        action: 'standOn',
      });
    }
    notify();
    return;
  }

  const item = equipment.find((eq) => eq.id === equipmentId);
  const def = item && EQUIPMENT_TYPES[item.kind];
  const vesselDef = VESSEL_TYPES[container.type];
  if (!item || !def || !vesselDef) return;

  if (item.kind === 'stand') {
    standOnStand(container, item);
    return;
  }
  if (standOnByContainer.has(containerId)) leaveFurniture(containerId);

  standOnByContainer.set(containerId, equipmentId);
  positionByContainer.set(containerId, {
    x: Math.round(item.x + (def.w - vesselDef.w) / 2),
    y: Math.round(item.y + def.topY - vesselDef.h),
  });
  clampedOverByContainer.delete(containerId);
  selectedVesselId = containerId;
  selectedEquipmentId = null;

  const from = heatFrom(item);
  if (from) dispatch.setHeat(containerId, from.level, from.how);
  else if (container.getHeatLevel() !== 0) dispatch.setHeat(containerId, 0);
  // A bath's own line says the vessel is now in it; a burner's and a
  // rack's say nothing about standing, so this one does.
  if (!from?.how) {
    notebook.logAction({
      text: `${container.name} was stood ${item.kind === 'fume_cupboard' ? 'in' : 'on'} the ${def.name.toLowerCase()}.`,
      containerId,
      action: 'standOn',
    });
  }
  // A rack changes no heat, so no setHeat has redrawn the bench.
  notify();
}

/** Moves a vessel to a new spot, which by definition lifts it off whatever
 *  it was standing on - you cannot carry a beaker away and have it still be
 *  on the tripod. */
function moveVessel(containerId, x, y) {
  if (!containersById.has(containerId)) return;
  positionByContainer.set(containerId, { x, y });
  if (standOnByContainer.has(containerId)) {
    const was = equipment.find((eq) => eq.id === standOnByContainer.get(containerId));
    leaveFurniture(containerId);
    heatOff(containerId, was);
  }
  clampedOverByContainer.delete(containerId);
  notify();
}

/**
 * Slides back anything the bench has become too narrow to show - when the
 * text is made larger mid-session, the bench loses width (UI.10.3).
 * Furniture moves with whatever stands on it (moveEquipment), and a burette
 * clamped over a free-standing vessel moves with that vessel. Positions
 * only; nothing about the chemistry changes.
 */
function keepEverythingOnBench() {
  const limit = benchSize.width - 8;
  let moved = false;
  for (const item of equipment) {
    const w = EQUIPMENT_TYPES[item.kind]?.w ?? 0;
    if (item.x + w <= limit) continue;
    moveEquipment(item.id, Math.max(8, limit - w), item.y);
    moved = true;
  }
  for (const container of containers) {
    if (standOnByContainer.has(container.id) || clampedOverByContainer.has(container.id)) continue;
    const at = positionByContainer.get(container.id);
    const w = VESSEL_TYPES[container.type]?.w ?? 0;
    if (!at || at.x + w <= limit) continue;
    const dx = Math.max(8, limit - w) - at.x;
    positionByContainer.set(container.id, { x: at.x + dx, y: at.y });
    for (const [buretteId, over] of clampedOverByContainer) {
      const b = positionByContainer.get(buretteId);
      if (over === container.id && b && !standOnByContainer.has(buretteId)) {
        positionByContainer.set(buretteId, { x: b.x + dx, y: b.y });
      }
    }
    moved = true;
  }
  if (moved) notify();
}

/**
 * Lifts a vessel off what it stands on and sets it down in a clear spot on
 * the bench - the keyboard's version of dragging it away (UI.10.3). Exactly
 * moveVessel, which is what the drag calls; only the spot is chosen here.
 */
function setDownOnBench(containerId) {
  const container = containersById.get(containerId);
  const def = container && VESSEL_TYPES[container.type];
  if (!def) return;
  const index = containers.indexOf(container);
  moveVessel(containerId, placeNewObject(def.w, index), benchFloorY(def.h));
}

/**
 * A vessel dropped on a retort stand (BUILD_UI.md UI.6.1). A burette or a
 * tube goes into the clamp; anything else stands on the base, under the
 * clamp. A burette in the clamp with a flask on the base is clamped over
 * it, so its tap delivers into the flask. One of each: a part already in
 * use leaves the vessel where it was.
 */
function standOnStand(container, item) {
  const role = CLAMPED_TYPES.has(container.type) ? 'clamp' : 'base';
  const taken = [...standRoleByContainer].some(([id, r]) => r === role && id !== container.id
    && standOnByContainer.get(id) === item.id);
  if (taken) {
    notify();
    return;
  }
  if (standOnByContainer.has(container.id)) {
    const was = equipment.find((eq) => eq.id === standOnByContainer.get(container.id));
    leaveFurniture(container.id);
    heatOff(container.id, was);
  }
  clampedOverByContainer.delete(container.id);
  standOnByContainer.set(container.id, item.id);
  standRoleByContainer.set(container.id, role);
  selectedVesselId = container.id;
  selectedEquipmentId = null;
  layoutStand(item);

  const name = container.name.toLowerCase();
  const under = [...standRoleByContainer].find(([id, r]) => r === 'base' && standOnByContainer.get(id) === item.id);
  const over = [...standRoleByContainer].find(([id, r]) => r === 'clamp' && standOnByContainer.get(id) === item.id);
  const text = role === 'clamp'
    ? `The ${name} was clamped in the retort stand${under && OVER_A_VESSEL.has(container.type) ? `, over the ${containersById.get(under[0]).name.toLowerCase()}` : ''}.`
    : `The ${name} was stood on the base of the retort stand${item.tile ? ', on the white tile' : ''}${over && OVER_A_VESSEL.has(containersById.get(over[0]).type) ? `, under the ${containersById.get(over[0]).name.toLowerCase()}` : ''}.`;
  notebook.logAction({ text, containerId: container.id, action: 'standOn' });
  notify();
}

/** Puts each vessel on a retort stand where stand.js says it goes. */
function layoutStand(item) {
  const on = (role) => [...standRoleByContainer].find(([id, r]) => r === role && standOnByContainer.get(id) === item.id)?.[0];
  const dims = (id) => {
    const c = containersById.get(id);
    const d = c && VESSEL_TYPES[c.type];
    return d ? { type: c.type, w: d.w, h: d.h } : null;
  };
  const baseId = on('base');
  const heldId = on('clamp');
  if (baseId) {
    const at = basePosition(dims(baseId), item.tile);
    positionByContainer.set(baseId, { x: item.x + at.x, y: item.y + at.y });
  }
  item.gripY = null;
  if (heldId) {
    const at = clampPosition(dims(heldId), baseId ? dims(baseId) : null, item.tile);
    // Kept on the bench: on a short bench a burette over a big flask sits a
    // little lower, its tip a little deeper in the neck, rather than off the top.
    const y = Math.max(4, item.y + at.y);
    positionByContainer.set(heldId, { x: item.x + at.x, y });
    item.gripY = at.gripY + (y - (item.y + at.y));
    if (OVER_A_VESSEL.has(dims(heldId).type) && baseId) clampedOverByContainer.set(heldId, baseId);
    else clampedOverByContainer.delete(heldId);
  }
}

/**
 * Takes a vessel off whatever furniture it stood on, as far as position and
 * links go (heat is heatOff's job). Leaving a retort stand re-lays the
 * stand: a burette whose flask has gone rises clear of the base again, and
 * no longer delivers anywhere.
 */
function leaveFurniture(containerId) {
  const wasOn = equipment.find((eq) => eq.id === standOnByContainer.get(containerId));
  standOnByContainer.delete(containerId);
  if (!standRoleByContainer.has(containerId)) return;
  standRoleByContainer.delete(containerId);
  for (const [buretteId, over] of [...clampedOverByContainer]) {
    if (over === containerId) clampedOverByContainer.delete(buretteId);
  }
  if (wasOn?.kind === 'stand') layoutStand(wasOn);
}

/**
 * A white tile dropped on a retort stand lies on its base, under whatever
 * stands there, so a colour change shows against white (UI.6.1). The tile
 * becomes part of the stand and moves with it.
 */
function placeTileOnStand(tileId, standId) {
  const tile = equipment.find((eq) => eq.id === tileId && eq.kind === 'tile');
  const stand = equipment.find((eq) => eq.id === standId && eq.kind === 'stand');
  if (!tile || !stand || stand.tile) {
    notify();
    return;
  }
  for (const [containerId, on] of [...standOnByContainer]) {
    if (on === tileId) standOn(containerId, null);
  }
  equipment.splice(equipment.indexOf(tile), 1);
  stand.tile = true;
  layoutStand(stand);
  notebook.logAction({
    text: 'A white tile was put on the base of the retort stand, so a colour change shows against white.',
    containerId: null,
    action: 'placeTile',
  });
  notify();
}

/** Moves a piece of furniture, carrying anything standing on it along with
 *  it - picking up a tripod does not leave the beaker hanging in mid-air. */
function moveEquipment(equipmentId, x, y) {
  const item = equipment.find((eq) => eq.id === equipmentId);
  if (!item) return;
  const dx = x - item.x;
  const dy = y - item.y;
  item.x = x;
  item.y = y;
  for (const [containerId, standingOn] of standOnByContainer) {
    if (standingOn !== equipmentId) continue;
    const at = positionByContainer.get(containerId);
    if (at) positionByContainer.set(containerId, { x: at.x + dx, y: at.y + dy });
  }
  notify();
}

/** Clamps a burette above another vessel, so its tap delivers into it. */
function clampOver(buretteId, targetId) {
  const burette = containersById.get(buretteId);
  const target = containersById.get(targetId);
  const buretteDef = burette && VESSEL_TYPES[burette.type];
  const targetDef = target && VESSEL_TYPES[target.type];
  const targetAt = positionByContainer.get(targetId);
  if (!burette || !target || !targetAt) return;

  // A flask standing on a retort stand: the burette goes into that stand's
  // clamp, over it, rather than hanging in the air (UI.6.1).
  if (standRoleByContainer.get(targetId) === 'base') {
    const stand = equipment.find((eq) => eq.id === standOnByContainer.get(targetId));
    if (stand) {
      standOnStand(burette, stand);
      return;
    }
  }

  positionByContainer.set(buretteId, {
    x: Math.round(targetAt.x + (targetDef.w - buretteDef.w) / 2),
    // The tip goes just inside the mouth, as in a real titration, so no
    // drop can miss the flask.
    y: Math.max(4, Math.round(targetAt.y - buretteDef.h + 8)),
  });
  clampedOverByContainer.set(buretteId, targetId);
  leaveFurniture(buretteId);
  selectedVesselId = buretteId;
  selectedEquipmentId = null;
  notebook.logAction({
    text: `The ${burette.name.toLowerCase()} was clamped above the ${target.name.toLowerCase()}.`,
    containerId: buretteId,
    action: 'clampOver',
  });
  notify();
}

function unclamp(buretteId) {
  clampedOverByContainer.delete(buretteId);
  notify();
}

function selectVessel(containerId) {
  selectedVesselId = containerId;
  selectedEquipmentId = null;
  notify();
}

function selectEquipment(equipmentId) {
  selectedEquipmentId = equipmentId;
  selectedVesselId = null;
  notify();
}

/**
 * Turns a burner's own knob, and immediately re-applies that level to
 * every vessel currently standing on it - the whole point of the burner
 * being separate furniture rather than a button on each vessel's own card.
 */
function setEquipmentLevel(equipmentId, level) {
  const item = equipment.find((eq) => eq.id === equipmentId);
  if (!item) return;
  // A burner's knob runs 0-3; a water bath's dial is a position in
  // WATER_BATH_C (UI.4.5). Nothing else has a setting.
  const top = item.kind === 'burner' ? 3 : item.kind === 'water_bath' ? WATER_BATH_C.length - 1 : -1;
  if (!Number.isInteger(level) || level < 0 || level > top) return;
  item.level = level;
  const from = heatFrom(item);
  for (const [containerId, standingOn] of standOnByContainer) {
    if (standingOn === equipmentId) dispatch.setHeat(containerId, from.level, from.how);
  }
  notify();
}

/**
 * Opens or closes a burner's air hole. Closing it starves the gas of air,
 * so it burns with a cooler, luminous yellow flame that heats more slowly
 * and leaves soot on the glass; opening it gives the hot blue flame used
 * for heating. Interface state only - the burner clock reads it.
 */
/**
 * Stands a thermometer in a vessel, or takes it out. It only reads the
 * temperature (CLAUDE.md §7) - but putting it in and taking it out are
 * things the student did, so each writes a notebook line.
 */
function setThermometer(containerId, standing) {
  const container = containersById.get(containerId);
  if (!container) return;
  if (standing === thermometerIn.has(containerId)) return;
  if (standing) thermometerIn.add(containerId);
  else thermometerIn.delete(containerId);
  notebook.logAction({
    text: standing
      ? `A thermometer was stood in the ${container.name.toLowerCase()} to watch its temperature.`
      : `The thermometer was taken out of the ${container.name.toLowerCase()}.`,
    containerId,
    action: 'setThermometer',
  });
  notify();
}

function setAirHole(equipmentId, open) {
  const item = equipment.find((eq) => eq.id === equipmentId);
  if (!item || item.kind !== 'burner') return;
  const next = open ? 'open' : 'closed';
  if (item.airHole === next) return;
  item.airHole = next;
  notebook.logAction({
    text: open
      ? "The burner's air hole was opened: a hot, roaring blue flame - the one to heat with."
      : "The burner's air hole was closed: a cooler, luminous yellow flame that blackens glass with soot.",
    containerId: null,
    action: 'setAirHole',
  });
  notify();
}

function removeEquipment(equipmentId) {
  const index = equipment.findIndex((eq) => eq.id === equipmentId);
  if (index === -1) return;
  // Nothing should keep reporting a temperature from furniture that no
  // longer exists, so every vessel standing on it comes off first.
  for (const [containerId, standingOn] of [...standOnByContainer]) {
    if (standingOn === equipmentId) standOn(containerId, null);
  }
  equipment.splice(index, 1);
  if (selectedEquipmentId === equipmentId) selectedEquipmentId = null;
  notify();
}

/** Puts a vessel back in the tray, with whatever was in it. */
function removeVessel(containerId) {
  thermometerIn.delete(containerId);
  sootyContainers.delete(containerId);
  const index = containers.findIndex((c) => c.id === containerId);
  if (index === -1) return;
  const name = containers[index].name;
  containers.splice(index, 1);
  madeFromUnknown.delete(containerId);
  actions.forgetVessel(containerId);
  containersById.delete(containerId);
  positionByContainer.delete(containerId);
  leaveFurniture(containerId);
  clampedOverByContainer.delete(containerId);
  for (const [buretteId, over] of [...clampedOverByContainer]) {
    if (over === containerId) clampedOverByContainer.delete(buretteId);
  }
  if (selectedVesselId === containerId) selectedVesselId = null;
  notebook.logAction({
    text: `The ${name.toLowerCase()} was put away.`,
    containerId: null,
    action: 'removeVessel',
  });
  // A delivery tube that led into it comes out with it, leaving the other
  // vessel's mouth open (stage 2.3.3).
  for (const other of containers) {
    if (other.getTubeTo() === containerId || other.getCondenserTo() === containerId) actions.fitStopper(other.id, false);
  }
  notify();
}

/**
 * Empties a vessel, leaving it on the bench (stage 2.6.1).
 *
 * `rinse` is null (tipped out, not rinsed: a trace of what it held stays
 * on the glass), 'water', or the id of the solution it is rinsed with.
 * actions.js keeps the trace and writes the notebook sentence; this side
 * then rebuilds the vessel, for the same reason resetBench rebuilds the
 * whole bench: a freshly created container is already empty, at room
 * temperature, unheated and unelectrified.
 */
function emptyVessel(containerId, { rinse = null } = {}) {
  const index = containers.findIndex((c) => c.id === containerId);
  const old = containers[index];
  if (!old) return;
  actions.emptyVessel(containerId, { rinse });
  const def = VESSEL_TYPES[old.type];
  const fresh = buildContainer({
    id: old.id,
    name: old.name,
    type: old.type,
    capacityMl: def ? def.capacityMl : old.capacityMl,
  });
  containers[index] = fresh;
  containersById.set(containerId, fresh);
  lastAnimatedReactionByContainer.delete(containerId);
  lastElectrolysisByContainer.delete(containerId);
  lastAmountsByContainer.delete(containerId);
  madeFromUnknown.delete(containerId);
  // A rinsed vessel's old reading no longer describes what is in it, and
  // a fresh container is not electrified, so its power note goes too.
  stripByContainer.delete(containerId);
  powerNoteByContainer.delete(containerId);
  // Still standing on whatever it was standing on, so put the heat back.
  const standingOn = standOnByContainer.get(containerId);
  const item = standingOn ? equipment.find((eq) => eq.id === standingOn) : null;
  const from = heatFrom(item);
  if (from) dispatch.setHeat(containerId, from.level, from.how);
  notify();
}

/* ------------------------------------------------------------------ *
 * The notebook, and keeping it on disk.
 *
 * In the desktop app the notebook is loaded from disk before anything is
 * drawn, so a student who closes the app and comes back finds their work
 * where they left it. notebook-storage.js does the talking to the main
 * process; this file only decides WHEN to save - whenever the notebook
 * changes - by marking it changed and letting the subscriber near the end
 * of this file send one save after the change has fully landed (tags
 * included).
 * ------------------------------------------------------------------ */

const savedNotebook = await loadSavedNotebook();
const notebook = createNotebook({ load: async () => savedNotebook.entries });
await notebook.restore();

let notebookChanged = false;
function markNotebookChanged() {
  notebookChanged = true;
}

// Shown under the notebook heading: a save that failed, the result of an
// export, or (in a plain browser) that nothing is being kept. Interface
// state only - the notebook itself never knows about any of it.
// A load problem stays up for the whole session; a save problem clears as
// soon as a save works again.
const notebookLoadError = savedNotebook.error;
let notebookSaveError = null;
let notebookExportMessage = null;

// Every automatic line - from actions.js and from guided mode - goes
// through here, so none of them can be written without being saved.
function writeToNotebook(actionEntry) {
  const entry = notebook.logAction(actionEntry);
  markNotebookChanged();
  return entry;
}

const tools = createTools({ getChemical: engine.getChemical, getFlameTest: engine.getFlameTest });
const actions = createActions({
  getContainer: (id) => containersById.get(id),
  engine,
  tools,
  onNotebookEntry: writeToNotebook,
});

// Phase 7's guided-mode state machine. It never touches the bench itself -
// see experiments.js's file header - so it only needs a way to look up a
// container's type (for steps written against "the beaker" rather than a
// fixed id) and the same notebook logAction() actions.js already uses, so
// a guided milestone lands in the same notebook as everything else.
const experimentRunner = createExperimentRunner({
  getContainer: (id) => containersById.get(id),
  onNotebookEntry: writeToNotebook,
  // The true value a student's answer is compared with - for a titration's
  // unknown, the concentration chosen for this run (stage 2.2.5).
  getChemical: engine.getChemical,
});

// A reagent of unknown concentration - the titration's sodium hydroxide -
// gets one of its curated concentrations when the app opens, and a fresh
// one each time a guided run starts (stage 2.2.5, owner's decision).
engine.pickUnknownConcentrations();

// Which tool the student has picked up, if any. This is pure interface state -
// which button is highlighted - so it lives here rather than in src/core/.
let selectedToolId = null;

// UI.md section 6's in-app "Reduce animation" toggle. Starts off: unchecked
// does not mean "force motion on" - the OS's own prefers-reduced-motion, if
// set, still wins regardless of this. This is only the extra override for a
// shared machine where nobody has touched the OS setting, or a teacher who
// wants the projector still without changing Windows settings on a PC that
// is not theirs. Deliberately not reset by resetBench(): it is a display
// preference, not lab state.
let reduceAnimationEnabled = false;

// Sound (BUILD_UI.md UI.9): off until the student or teacher switches it on.
let soundOn = false;

// The safety check (stage 2.6.3): what the student ticked before starting,
// or null until they have (or when a teacher has turned the check off).
// Hazard alerts name which of these protects against them.
let safetyKit = null;
let safetyCheckOn = safetyCheckEnabled();

// The effects tier (BUILD_UI.md UI.10.1): the teacher's setting (auto,
// full or low) and the tier in use now. Interface only - the chemistry
// shown is the same in every tier.
const frameMeter = createFrameMeter(1000);
const tierGovernor = createTierGovernor();
let effectsTier = 'full';

// A teacher's Effects choice is kept on this PC (stage 2.8.4), so a slow
// lab machine set to Low stays on Low from one lesson to the next.
const EFFECTS_KEY = 'chemlab.effects';
function savedEffectsMode() {
  try {
    return globalThis.localStorage?.getItem(EFFECTS_KEY) || 'auto';
  } catch {
    return 'auto';
  }
}
function saveEffectsMode(mode) {
  try {
    globalThis.localStorage?.setItem(EFFECTS_KEY, mode);
  } catch {
    // A PC that keeps nothing simply starts on Auto.
  }
}
tierGovernor.setMode(savedEffectsMode());

// The shelf's DISPENSE strip: 'ask' opens the amount panel every time (the
// long-standing default, and the only way to add a solid's exact grams);
// 'quick' skips straight to adding quickAmount mL of whatever was dropped,
// for a student who is adding the same 10 mL of the same acid over and
// over and does not want to confirm it each time; 'drop' adds one drop
// from a dropping pipette (BUILD_UI.md UI.6.3), as indicators are added. Purely an interface
// convenience - it never changes what gets added, only how many clicks
// getting there takes - so it lives here rather than in src/core/.
let dispenseMode = 'ask';
let quickAmount = 10;

// Which chemical's properties card is open, if any - UI.md section 3's
// properties card overlay. Only the id is kept here; panels.js looks the
// full record up itself through engine.getChemical, the same read-only
// access shelf.js already uses to list reagents.
let viewingChemicalId = null;

// The hazard currently being warned about, rendered by the alert overlay in
// panels.js. The whole hazard object from reactions.json is kept, not just
// the four fields UI.md section 1's example lists - CLAUDE.md section 5's
// schema also carries whatToDoInstead, and that is the half that makes the
// warning teach rather than only frighten.
let activeHazard = null;

/**
 * Records a hazard when a reaction carries one.
 *
 * This only ever SETS. It deliberately does not clear the hazard when a
 * later, harmless reaction happens: UI.md section 6 says a hazard alert
 * holds its written warning, and a warning that quietly disappeared the
 * moment the student did something else would not be held at all. It is
 * cleared only by acknowledging it, or by resetting the bench.
 */
function trackHazard(engineResult) {
  const hazardStep = engineResult?.steps?.find((step) => step.reaction?.hazard);
  if (hazardStep) activeHazard = hazardStep.reaction.hazard;
}

// The most recent reaction in each vessel that has a molecular animation, so
// the "Molecular view" button appears on the vessel where it actually
// happened rather than somewhere general. Keyed by container id.
const lastAnimatedReactionByContainer = new Map();

// What the most recent reaction in each vessel used up and left over
// (stage 2.2.4), exactly as the engine summarised it, for the close look.
// A reaction that counted no amounts clears it, so it never describes an
// older reaction than the one the student just saw.
const lastAmountsByContainer = new Map();

// The most recent electrolysis in each vessel, so the bench can keep showing
// ions drifting to the electrodes while the current is still flowing.
//
// It has to be remembered rather than recomputed, because the moment the
// electrolysis runs its reactant is used up - the vessel then holds only
// products, which match no electrolysis rule, and the ions would vanish the
// instant they became relevant. A real cell goes on electrolysing for as
// long as the power is on, so remembering the reaction is also the more
// truthful of the two.
const lastElectrolysisByContainer = new Map();

/* ------------------------------------------------------------------ *
 * Notebook entry tags - the mockup colour-codes every log line by what
 * kind of thing it is (warning / action / reaction / observation /
 * measurement / estimate / milestone). None of that is chemistry, so it
 * does not belong in notebook.js: it is worked out here, once, from data
 * actions.js and experiments.js already hand back on every dispatch
 * (engineResult.outcome, a hazard on one of the steps, the action name
 * itself) - never guessed later by pattern-matching the entry's text.
 * Kept in a side table keyed by notebook entry id, since notebook.js's own
 * entry shape (UI.md section 1) has no field for it.
 * ------------------------------------------------------------------ */
const notebookEntryTags = new Map();

// Tags saved with the notebook last time (main/validate.js has already
// checked each one names a real entry and a real tag).
for (const [entryId, tag] of Object.entries(savedNotebook.tags)) {
  notebookEntryTags.set(Number(entryId), tag);
}

// A reopened notebook gets one line marking the join, because the bench
// itself is not saved - every vessel the lines above talk about is gone,
// and a student scrolling back should be able to see where that happened.
if (!notebook.isEmpty()) {
  writeToNotebook({
    text: 'The lab was reopened. The bench starts empty again; everything above was recorded earlier.',
    containerId: null,
    action: 'sessionResumed',
    timestamp: Date.now(),
  });
}

function tagAutoEntry(entryId, engineResult) {
  const hasHazard = engineResult?.steps?.some((step) => step.reaction?.hazard);
  if (hasHazard) {
    notebookEntryTags.set(entryId, 'warning');
  } else if (engineResult?.outcome === OUTCOME.REACTION) {
    notebookEntryTags.set(entryId, 'reaction');
  }
}

/* ------------------------------------------------------------------ *
 * "This looks wrong" reports - BUILD_PHASE_2.md stage 2.1.4.
 *
 * Any notebook line produced by a reaction rule (one that ran, one that
 * said "No observable change", or one held back by a condition) can be
 * flagged by the student. What gets reported is captured AT THE MOMENT the
 * line was written - which rule(s) the engine used, the sentence the
 * student read, and the vessel's state right then - because by the time a
 * student decides something looks wrong they may have added more to the
 * vessel. Kept in a side table like notebookEntryTags: notebook.js's entry
 * shape has no room for it, and it is not saved with the notebook (the
 * bench it describes is not saved either).
 *
 * A line the engine had NO rule for is not reportable here: it is already
 * logged automatically to unknown-pairs.json (CLAUDE.md section 6.3).
 * ------------------------------------------------------------------ */
const reportContextByEntry = new Map();
// Which line's report form is open, and what happened to each sent report.
let openReportEntryId = null;
const reportStatusByEntry = new Map();

function rememberReportContext(entryId, result) {
  const container = containersById.get(result?.containerId ?? result?.toId);
  const context = buildReportContext(result, container?.snapshot());
  if (context) reportContextByEntry.set(entryId, context);
}

// The three guided-mode milestones (experiments.js's own action names),
// plus dipTool, are recognisable from the entry alone with no side table.
const MILESTONE_ACTIONS = new Set(['experimentStart', 'experimentStep', 'experimentComplete']);

function notebookTagFor(entry) {
  if (entry.type === 'observation') return entry.quantity != null ? 'estimate' : 'observation';
  if (entry.action === 'dipTool') return 'measurement';
  if (MILESTONE_ACTIONS.has(entry.action)) return 'milestone';
  return notebookEntryTags.get(entry.id) || 'action';
}

// The last few tool readings, for the bench's own READINGS strip - a
// separate, purely presentational echo of what dipTool already wrote to
// the notebook, not a second source of truth. Newest first, capped at 4
// the way the mockup's own panel is.
const READINGS_LIMIT = 4;
let readings = [];

function recordReading(result) {
  if (!result || result.action !== 'dipTool' || !result.reading) return;
  readings = [
    {
      toolId: result.toolId,
      containerId: result.containerId,
      text: result.reading.text,
      hasReading: result.reading.hasReading,
    },
    ...readings,
  ].slice(0, READINGS_LIMIT);
}

// "Contract trace" - the mockup's own developer-facing strip showing which
// dispatch call just fired, off by default. Not a chemistry feature; kept
// as plain interface state the same way reduceAnimationEnabled is.
let traceEnabled = false;
let traceLine = '';

function formatTraceArg(value) {
  if (typeof value === 'string') return `'${value}'`;
  if (value === null || value === undefined) return String(value);
  if (typeof value === 'object') return '{…}';
  return String(value);
}

function recordTrace(actionName, args) {
  if (!actionName) return;
  traceLine = `${actionName}(${args.map(formatTraceArg).join(', ')})`;
}

// Which reaction's animation is open, if any.
let viewingReactionId = null;

// Which chemical's 3D ball-and-stick view is open, if any - reachable from
// the properties card for either a reagent or a formed product, the same
// way its 2D structure already is.
let viewing3DChemicalId = null;

// How the most recent action was judged against the current guided step,
// or null before anything has been judged yet. Cleared whenever guided
// mode is entered or left, so a stale "wrong action" message from a
// previous attempt never lingers into a fresh one.
let guidedFeedback = null;

// The completion summary is shown automatically the moment an experiment
// finishes (see mountGuidedSummary in guided.js). This only tracks whether
// the student has since closed it - reset to false every time a run starts,
// the same "which overlay is open" pattern viewingChemicalId etc. use above.
let guidedSummaryDismissed = false;

/* ------------------------------------------------------------------ *
 * The practical exam (BUILD_PHASE_2.md stage 2.9.1, docs/STAGE_2_9_DESIGN.md).
 *
 * An exam is a guided run with no hints, no undo and a score. exam.js holds
 * the owner-approved marking; this is its record for the run in progress.
 * While it runs, the notebook shows only what was DONE - every line is still
 * recorded, but what was SEEN waits until the student hands in, or the
 * observation choices would be answered by reading the notebook (owner's
 * decision, 2026-12-15).
 * ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ *
 * Projector mode and lock steps (BUILD_PHASE_2.md stage 2.9.3).
 *
 * Projector mode is kept on the PC like the safety check: the projector PC
 * stays a projector PC. Lock steps is for one lesson, so it starts off.
 * With it on, a finished step does not move on by itself: the step card
 * keeps showing it, marked done, until the teacher presses Next step, so a
 * class working along on paper is not left behind. The run itself is not
 * held back - the runner has already moved on - only what is shown.
 * ------------------------------------------------------------------ */
const PROJECTOR_KEY = 'chemlab.projector';
function savedProjector() {
  try {
    return globalThis.localStorage?.getItem(PROJECTOR_KEY) === 'on';
  } catch {
    return false;
  }
}
let projectorOn = savedProjector();
let lockSteps = false;
let notebookOpen = false; // the folded notebook, opened in projector mode
let shownStepIndex = 0; // with lock steps on: the step the class is on

function applyProjector() {
  document.documentElement.classList.toggle('projector', projectorOn);
  document.documentElement.classList.toggle('notebook-open', notebookOpen);
}
applyProjector();

let examChosen = false; // the guided bar's "Practical exam" switch, for the next start
let exam = null; // { sheet, firstEntryId, handedIn, marks } while an exam is on

const examRunning = () => !!exam && !exam.handedIn;

/** The first sentence of a notebook line: what was done, not what was seen. */
function firstSentence(text) {
  return String(text || '').match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;
}

/**
 * Notes which vessel just ran a reaction worth animating.
 *
 * The last matching step wins, not the first: a cascade ends on whatever
 * happened most recently, and that is what a student just watched.
 */
function trackAnimatedReaction(result) {
  // addChemical/setHeat/stir report containerId; pour reports the vessel it
  // poured INTO as toId, which is the only one actions.js runs the engine on.
  const containerId = result.reactedIn ?? result.containerId ?? result.toId;
  const steps = result.engineResult?.steps;
  if (!containerId || !steps) return;

  const animated = [...steps].reverse().find((step) => step.reaction?.molecularAnimation);
  if (animated) lastAnimatedReactionByContainer.set(containerId, animated.reaction.id);

  const electrolysis = [...steps].reverse().find((step) => step.reaction?.electrodes);
  if (electrolysis) lastElectrolysisByContainer.set(containerId, electrolysis.reaction.id);

  if (steps.length > 0) {
    const amounts = result.engineResult.amounts;
    if (amounts) lastAmountsByContainer.set(containerId, amounts);
    else lastAmountsByContainer.delete(containerId);
  }
}

/* ------------------------------------------------------------------ *
 * A tiny pub/sub so every zone can re-render itself after any dispatch,
 * without app.js having to know which zones care about which actions.
 * ------------------------------------------------------------------ */

const listeners = new Set();

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  for (const listener of listeners) listener();
}

// The dispatch names a guided experiment's requiredAction can name (see
// experiments.json / experiments.js). Only these are ever handed to the
// runner - things like selectTool or viewProperties are interface state
// with nothing for a step to validate.
const GUIDED_ACTION_NAMES = new Set(['addChemical', 'pour', 'setHeat', 'setPower', 'stir', 'dipTool', 'recordObservation', 'enterResult',
  // Separations (stage 2.4).
  'filter', 'fitCondenser', 'runOff',
  // A reading typed in the close look (stage 2.5).
  'readScale',
  // A delivery tube into another vessel, for the gas experiments (stage 2.9.5).
  'fitDeliveryTube']);

/**
 * Rebuilds the { action, ... } shape experiments.js expects, straight from
 * the arguments a dispatch call was made with. This is possible only
 * because UI.md section 1 fixes each of these signatures exactly - the
 * argument order here is that contract, not a guess.
 */
function guidedPayload(actionName, args, result = null) {
  switch (actionName) {
    case 'addChemical':
      return { action: 'addChemical', containerId: args[0], chemicalId: args[1], amountMl: args[2] };
    case 'pour':
      return { action: 'pour', fromId: args[0], toId: args[1], amountMl: args[2] };
    case 'setHeat':
      return { action: 'setHeat', containerId: args[0], level: args[1] };
    case 'setPower':
      return { action: 'setPower', containerId: args[0], on: args[1] };
    case 'stir':
      return { action: 'stir', containerId: args[0] };
    case 'dipTool':
      return { action: 'dipTool', toolId: args[0], containerId: args[1] };
    case 'recordObservation':
      return { action: 'recordObservation', text: args[0] };
    case 'enterResult':
      return { action: 'enterResult', value: args[0] };
    // The vessel a separation is about: the filter funnel (the one a
    // mixture was poured through, or the funnel itself when washing), the
    // flask the condenser is on, the separating funnel.
    case 'filter':
      return { action: 'filter', containerId: args[2]?.through ?? args[0], fromId: args[0], toId: args[1] };
    case 'fitCondenser':
      return { action: 'fitCondenser', containerId: args[0], toId: args[1] };
    case 'runOff':
      return { action: 'runOff', containerId: args[0], toId: args[1], amountMl: args[2] };
    // The vessel the gas is made in, with the tube leading to toId.
    case 'fitDeliveryTube':
      return { action: 'fitDeliveryTube', containerId: args[0], toId: args[1] };
    // A reading the student typed (stage 2.5): the runner needs how it
    // compared and where the titration stood, which only the result has.
    case 'readScale':
      return { action: 'enterReading', containerId: args[0], reading: result?.reading ?? null, endPoint: result?.endPoint ?? null, eye: args[2]?.eye ?? 'level' };
    default:
      return null;
  }
}

// The dispatch entries that write the student's own words or a revealed
// comparison into the notebook directly (everything automatic already goes
// through writeToNotebook). Matched by trace name because two of them have
// no guided-mode action name.
const STUDENT_NOTEBOOK_WRITES = new Set(['recordObservation', 'revealReference', 'recordEstimate', 'readScale']);

// The unknown-combinations log (CLAUDE.md §6.3) records what students try to
// put TOGETHER, so only the two actions that bring chemicals together feed
// it. Heating an unknown mixture asks the engine about it again on every
// burner tick; logging those would bury one real attempt under a hundred
// repeats of it.
const COMBINING_ACTIONS = new Set(['addChemical', 'pour', 'passGas', 'filter', 'runOff']);

/**
 * Wraps a dispatch function so every call updates the hazard and molecular
 * animation tracking (if the result carries an engineResult), tells the
 * guided-mode runner what just happened (if one of the six action names is
 * given and a run is in progress), and then notifies every subscribed zone.
 *
 * Guided-mode judging happens AFTER fn(...args) has already run, never
 * instead of it - see experiments.js's file header on why guided mode is
 * not allowed to block the action it is watching.
 *
 * @param {Function} fn
 * @param {string}   [actionName] one of GUIDED_ACTION_NAMES, or left out for
 *   dispatch functions guided mode has no opinion about.
 * @param {string}   [traceName] what "Contract trace" prints for this call -
 *   defaults to actionName, but every dispatch entry needs one of its own
 *   even where actionName is left out (resetBench, selectTool, and the
 *   rest guided mode has no opinion about are still worth tracing).
 */
function wrap(fn, actionName = null, traceName = actionName) {
  return (...args) => {
    const result = fn(...args);
    if (STUDENT_NOTEBOOK_WRITES.has(traceName)) markNotebookChanged();
    if (
      result
      // By trace name too: water running through a clamped filter funnel
      // by itself is not a guided step, but what it mixes below still is.
      && COMBINING_ACTIONS.has(actionName ?? traceName)
      && result.engineResult?.outcome === OUTCOME.UNKNOWN
    ) {
      logUnknownCombination(result.engineResult.species);
    }
    // A stoppered vessel with no way out (stage 2.3): the pressure hazard.
    if (result && result.hazard) activeHazard = result.hazard;
    if (result && result.engineResult) {
      trackHazard(result.engineResult);
      trackAnimatedReaction(result);
      rememberVesselLook(result);
    }
    trackUnknownAmounts(traceName, args);
    forgetEmptiedVessels();
    if (result && result.notebookEntry) {
      // actions.js's emitNotebookEntry returns the plain object it built
      // for onNotebookEntry, not notebook.logAction's own public entry - it
      // has no `id` field. Every wrapped call here logs at most one entry
      // synchronously, so the notebook's own last entry (fetched fresh
      // right now) is reliably the one this call just wrote - reading it
      // back from the notebook instance rather than reaching into
      // src/core/ to change what emitNotebookEntry returns.
      const entries = notebook.getEntries();
      const lastEntry = entries[entries.length - 1];
      if (lastEntry) {
        tagAutoEntry(lastEntry.id, result.engineResult);
        rememberReportContext(lastEntry.id, result);
      }
    }
    if (result && result.action === 'dipTool') {
      recordReading(result);
    }
    // Keep each electrified vessel's "what the current is doing" note in
    // step with whatever the engine last said about that vessel, so adding
    // a reagent to a live cell updates it rather than leaving stale words.
    if (result && result.engineResult) {
      const noteFor = result.reactedIn ?? result.containerId ?? result.toId;
      if (noteFor) {
        const container = containersById.get(noteFor);
        if (result.action === 'setPower' && !result.on) {
          powerNoteByContainer.delete(noteFor);
        } else if (container && container.snapshot().electrified) {
          powerNoteByContainer.set(noteFor, result.engineResult.message || null);
        }
      }
    }
    // A technique hazard during an exam costs a mark (stage 2.9.1).
    if (examRunning() && result?.hazard?.technique) exam.sheet.noteHazard(result.hazard);
    if (actionName && GUIDED_ACTION_NAMES.has(actionName) && experimentRunner.isRunning()) {
      const payload = guidedPayload(actionName, args, result);
      const stepBefore = experimentRunner.getState().stepIndex;
      const judged = experimentRunner.recordAction(payload);
      if (examRunning()) {
        exam.sheet.noteJudgement(stepBefore, judged.judgement);
        if (payload.action === 'enterReading') exam.sheet.noteReading(payload.reading);
        if (payload.action === 'enterResult') exam.sheet.noteResult(experimentRunner.getState().result);
        // No explanations and no hints in an exam: only whether the step is done.
        const stepN = stepBefore + 1;
        guidedFeedback = judged.judgement === 'correct'
          ? { judgement: 'correct', message: `Step ${stepN} done.`, hint: null }
          : { judgement: 'wrong', message: `That does not complete step ${stepN}.`, hint: null };
      } else {
        guidedFeedback = { judgement: judged.judgement, message: judged.message, hint: judged.hint };
      }
    }
    // A tick of gas leaving a vessel with nothing new to say redraws
    // nothing: gas can take minutes to leave, and the screen only changes
    // when the notebook does - the gas starting, a new result where it
    // arrives, the gas running out (stage 2.3.3).
    if (traceName === 'passGas' && result && !result.notebookText && !result.hazard) return result;
    // Boiling redraws the bench only when the level has visibly fallen -
    // about 1 mL - or the notebook has something new. A tick takes off a
    // tenth of a millilitre, which no one can see, and redrawing for it
    // every 400 ms costs frames and throws away keyboard focus targets.
    if (traceName === 'boil' && result && !result.notebookText) {
      const since = (boiledSinceDraw.get(result.containerId) || 0) + (result.boiledMl || 0);
      if (since < BOIL_REDRAW_ML) {
        boiledSinceDraw.set(result.containerId, since);
        return result;
      }
    }
    if (traceName === 'boil' && result) boiledSinceDraw.delete(result.containerId);
    recordTrace(traceName, args);
    notify();
    return result;
  };
}

/* ------------------------------------------------------------------ *
 * What each vessel looks like - its liquid's colour and name, and the
 * solid a reaction left in it - is worked out in appearance.js
 * (BUILD_UI.md UI.1) from what the last reaction in that vessel did.
 * This is that memory, one entry per vessel, kept the same way as
 * lastAnimatedReactionByContainer above.
 * ------------------------------------------------------------------ */
const vesselLookByContainer = new Map();

/** Solids moved into another vessel keep the look their reaction gave them. */
function carrySolidLook(look, toId) {
  const to = containersById.get(toId);
  if (!look?.solids?.length || !to) return;
  const here = new Set(to.getSpeciesIds());
  const moved = look.solids.filter((s) => (s.id ? here.has(s.id) : s.whileAllPresent.every((id) => here.has(id))));
  if (moved.length === 0) return;
  const existing = vesselLookByContainer.get(toId);
  const kept = (existing?.solids || []).filter((s) => !moved.some((m) => m.id && m.id === s.id));
  vesselLookByContainer.set(toId, { speciesKey: existing?.speciesKey ?? null, colour: existing?.colour ?? null, solids: [...kept, ...moved] });
  notify();
}

function rememberVesselLook(result) {
  const engineResult = result?.engineResult;
  if (!engineResult?.steps?.length) return;
  const containerId = result.reactedIn ?? result.containerId ?? result.toId;
  const container = containersById.get(containerId);
  if (!container) return;
  vesselLookByContainer.set(
    containerId,
    rememberReaction(vesselLookByContainer.get(containerId), engineResult, container.getSpeciesIds(), engine)
  );
}

/*
 * Vessels that hold a titration's hidden unknown, or anything made from
 * it (stage 2.5, owner approved 2026-12-14). Their volume and amounts
 * would give the titration's answer away - the salt's mmol is the
 * unknown's, the flask's volume is 25 mL plus the titre - so the bench
 * states neither. The mark travels with the contents (a pour, a filter, a
 * separating funnel, a still, a delivery tube) and goes when the vessel is
 * empty.
 */
const madeFromUnknown = new Set();

function trackUnknownAmounts(traceName, args) {
  const condenserTo = (id) => containersById.get(id)?.snapshot().condenserTo ?? null;
  const tubeTo = (id) => containersById.get(id)?.snapshot().tubeTo ?? null;
  const moves = {
    pour: () => [args[0], [args[1]]],
    filter: () => [args[0], [args[1], args[2]?.through ?? null]],
    runOff: () => [args[0], [args[1]]],
    boil: () => [args[0], [condenserTo(args[0])]],
    passGas: () => [args[0], [tubeTo(args[0])]],
  };
  if (moves[traceName]) {
    const [from, tos] = moves[traceName]();
    if (madeFromUnknown.has(from)) for (const to of tos) if (to) madeFromUnknown.add(to);
  }
  for (const container of containers) {
    const ids = container.getSpeciesIds();
    if (ids.length === 0) madeFromUnknown.delete(container.id);
    else if (ids.some((id) => amountIsHidden(engine.getChemical(id)))) madeFromUnknown.add(container.id);
  }
}

/** A vessel that has been emptied starts its memory afresh. */
function forgetEmptiedVessels() {
  for (const [id] of vesselLookByContainer) {
    const container = containersById.get(id);
    if (!container || container.getSpeciesIds().length === 0) vesselLookByContainer.delete(id);
  }
}

/**
 * Turns experimentRunner's own state into UI.md section 1's guided shape
 * (experimentId, stepIndex, instruction, hint), plus what a step card and
 * completion summary need beyond that fixed set - the same "keep the fixed
 * fields and add clearly-marked extras" pattern the rest of this file's
 * getState() already follows for containers, tools and the modal-overlay ids.
 */
function guidedStateFor() {
  const runnerState = experimentRunner.getState();
  if (runnerState.status === EXPERIMENT_STATUS.NOT_STARTED) return null;

  return {
    experimentId: runnerState.experimentId,
    stepIndex: runnerState.stepIndex,
    instruction: runnerState.instruction,
    hint: exam ? null : runnerState.hint,
    title: runnerState.title,
    totalSteps: runnerState.totalSteps,
    objective: runnerState.objective,
    status: runnerState.status,
    expectedResult: runnerState.expectedResult,
    // The viva questions (stage 2.9.2), shown on the results page and not
    // scored. Read straight from the curated experiment.
    viva: experimentRunner.getExperiment(runnerState.experimentId)?.viva ?? [],
    // What the current step asks for - the step card shows an answer box
    // when it is the student's own result (stage 2.2.5).
    stepType: runnerState.step?.requiredAction?.type ?? null,
    resultUnit: runnerState.step?.requiredAction?.unit ?? null,
    // The student's answer compared with the truth, once given.
    result: runnerState.result,
    feedback: guidedFeedback,
    // Lock steps (stage 2.9.3): the step the class is shown, which may be
    // behind the one the run has reached, until the teacher presses Next.
    ...lockedView(runnerState),
    // An exam's summary waits for Hand in, so the last observation can
    // still be answered; handing in early shows it too.
    summaryVisible: !guidedSummaryDismissed && (exam
      ? exam.handedIn
      : runnerState.status === EXPERIMENT_STATUS.COMPLETE && !(projectorOn && lockSteps && shownStepIndex < runnerState.totalSteps)),
    exam: exam ? examView(runnerState) : null,
  };
}

/** The step shown with lock steps on, and whether it waits for Next. */
function lockedView(runnerState) {
  const reached = runnerState.status === EXPERIMENT_STATUS.COMPLETE ? runnerState.totalSteps : runnerState.stepIndex;
  if (!projectorOn || !lockSteps) {
    shownStepIndex = reached;
    return { shownStepIndex: reached, waitingForNext: false, shownInstruction: runnerState.instruction };
  }
  const shown = Math.min(shownStepIndex, reached);
  const experiment = experimentRunner.getExperiment(runnerState.experimentId);
  return {
    shownStepIndex: shown,
    waitingForNext: shown < reached,
    shownInstruction: shown < reached ? experiment.steps[shown].instruction : runnerState.instruction,
  };
}

/** What the step card and the summary show of the exam. */
function examView(runnerState) {
  const experiment = experimentRunner.getExperiment(runnerState.experimentId);
  const doneUpTo = runnerState.status === EXPERIMENT_STATUS.COMPLETE ? experiment.steps.length : runnerState.stepIndex;
  const questions = [];
  experiment.steps.forEach((step, index) => {
    const choice = exam.sheet.choicesFor(index);
    if (!choice || index >= doneUpTo) return;
    questions.push({ stepIndex: index, n: step.n, statements: choice.statements, picked: exam.sheet.picked(index) });
  });
  return {
    handedIn: exam.handedIn,
    finished: runnerState.status === EXPERIMENT_STATUS.COMPLETE,
    questions,
    marks: exam.marks,
  };
}

/**
 * The ions a vessel would show drifting to each electrode, if the current
 * were switched on.
 *
 * This asks the engine what electrolysis rule the vessel's contents match,
 * and then reads that rule's own `electrodes` block. Which ion goes to which
 * electrode is curated chemistry sitting in reactions.json - nothing here
 * works it out, exactly as nothing here works out what a reaction produces.
 * Returns an empty list for anything with no electrolysis rule, which is how
 * a cell full of a non-electrolyte correctly ends up showing no movement.
 */
function electrolysisIonsFor(snapshot) {
  const electrodes = electrolysisRuleFor(snapshot)?.electrodes;
  if (!electrodes) return [];

  const ions = [];
  for (const side of ['cathode', 'anode']) {
    const label = electrodes[side]?.attracts;
    if (!label) continue;
    // Two of each, so the drift reads as a crowd of ions rather than one
    // token particle heading each way.
    ions.push({ label, toward: side }, { label, toward: side });
  }
  return ions;
}

/**
 * The gas bubbling off each electrode while the current is on (BUILD_UI.md
 * UI.5.2): which rod, how big a share of the stream, and the rule's curated
 * gasRate. Read from the same electrolysis rule as the ions, and only while
 * there is liquid for bubbles to rise through.
 */
function electrolysisBubblesFor(snapshot) {
  if (!(snapshot.volumeMl > 0)) return null;
  const reaction = electrolysisRuleFor(snapshot);
  const streams = reaction ? electrodeStreams(reaction, engine) : [];
  return streams.length ? { gasRate: reaction.effects?.gasRate ?? null, streams } : null;
}

/** The electrolysis rule a switched-on vessel is running, or null. */
function electrolysisRuleFor(snapshot) {
  if (!snapshot.electrified) return null;

  // What is in the vessel right now, if it matches an electrolysis rule...
  const match = engine.resolve(snapshot.speciesIds, {
    tempC: snapshot.temperatureC,
    heating: snapshot.heatLevel > 0,
    electrified: true,
    log: false,
  });

  // ...otherwise the electrolysis that has already run here, which is the
  // usual case: the reactant is consumed the instant the power goes on.
  const ran = lastElectrolysisByContainer.get(snapshot.id);
  const reaction = match.reaction?.electrodes ? match.reaction : (ran ? engine.getReaction(ran) : null);
  return reaction?.electrodes ? reaction : null;
}

function getState() {
  const guided = guidedStateFor();
  return {
    containers: containers.map((container, index) => {
      const snapshot = container.snapshot();
      return {
        id: snapshot.id,
        name: snapshot.name,
        type: container.type,
        // Where this vessel actually sits on the bench top. The bench is a
        // canvas a student drags things around, so this is real state.
        position: positionByContainer.get(snapshot.id) || { x: 16, y: 16 },
        width: VESSEL_TYPES[container.type]?.w ?? 110,
        height: VESSEL_TYPES[container.type]?.h ?? 118,
        // unit and mol (stage 2.2.4) are for the close look's amounts.
        contents: snapshot.contents.map((item) => ({ chemicalId: item.id, amount: item.amount, unit: item.unit, mol: item.mol })),
        // What the last reaction here used up and left over, or null.
        lastAmounts: lastAmountsByContainer.get(snapshot.id) || null,
        // Holds a titration's unknown or what was made from it: no volume
        // or amounts are shown for it (stage 2.5).
        hiddenAmounts: madeFromUnknown.has(snapshot.id),
        // Stage 2.6: a trace waiting on the glass ('unrinsed', 'reagent',
        // 'water') and where a held tube's mouth points.
        trace: actions.traceIn(snapshot.id)?.kind ?? null,
        pointsAtSomeone: actions.pointsAtSomeone(snapshot.id),
        volumeMl: snapshot.volumeMl,
        // Not in UI.md section 1's example, but needed to draw a liquid
        // level: volumeMl alone cannot say how full a vessel looks without
        // knowing what full means for it.
        capacityMl: snapshot.capacityMl,
        temperatureC: snapshot.temperatureC,
        heatLevel: snapshot.heatLevel,
        electrified: snapshot.electrified,
        pH: snapshot.pH,
        appearance: appearanceFor(snapshot, vesselLookByContainer.get(snapshot.id), engine),
        // Which ions are drifting to which electrode, for bench.js to draw.
        // Read straight out of the reaction's curated `electrodes` block -
        // app.js does not decide any of this, it only looks it up.
        electrolysisIons: electrolysisIonsFor(snapshot),
        electrolysisBubbles: electrolysisBubblesFor(snapshot),
        // The most recent reaction in THIS vessel that has a molecular
        // animation, so bench.js can offer to replay it right there. Null
        // until something animatable has actually happened in it.
        lastAnimatedReactionId: lastAnimatedReactionByContainer.get(snapshot.id) || null,
        // Which piece of bench furniture (if any) this vessel is standing
        // on - null means it is free-standing on the bench, with nothing
        // under it to heat it and so no heat control at all.
        standOn: standOnByContainer.get(snapshot.id) || null,
        // Soot left on the outside of the glass by a luminous flame. It stays
        // until the vessel is put away - soot does not wipe itself off.
        sooty: sootyContainers.has(snapshot.id),
        thermometerIn: thermometerIn.has(snapshot.id),
        // Which vessel a burette is clamped above, if it is.
        clampedOver: clampedOverByContainer.get(snapshot.id) || null,
        // 'clamp' or 'base' when on a retort stand (UI.6.1).
        standRole: standRoleByContainer.get(snapshot.id) || null,
        // Which tool is in the liquid right now, mid-gesture, and the last
        // reading this vessel gave - both drawn on the bench by bench.js.
        dipping: dippingByContainer.get(snapshot.id) || null,
        strip: stripByContainer.get(snapshot.id) || null,
        // The engine's own account of what the current is doing here.
        powerNote: powerNoteByContainer.get(snapshot.id) || null,
        // The mouth (stage 2.3): a stopper, a delivery tube into another
        // vessel, and for a gas jar how it is set up to collect.
        stoppered: snapshot.stoppered,
        tubeTo: snapshot.tubeTo && containersById.has(snapshot.tubeTo) ? snapshot.tubeTo : null,
        // A condenser into a receiver (stage 2.4), and whether liquid is
        // boiling off and coming over right now - drawn as drops falling.
        condenserTo: snapshot.condenserTo && containersById.has(snapshot.condenserTo) ? snapshot.condenserTo : null,
        boiling: boilingNow.has(snapshot.id),
        // A separating funnel's layers, lowest first, from curated data -
        // so the strip can offer to run off exactly the lower layer.
        layers: container.type === 'separating_funnel' ? layersFor(snapshot) : null,
        collection: snapshot.collection ?? null,
        // Gas from a reaction still leaving by the mouth: drawn as bubbles
        // in the tube and the vessel it leads to.
        gasFlowing: snapshot.freeGases.length > 0,
      };
    }),
    // Bench furniture from the apparatus tray, each at its own spot on the
    // bench top. canSetLevel lets bench.js draw the burner's knob without
    // recomputing EQUIPMENT_TYPES itself - that table is this file's.
    equipment: equipment.map((item) => ({
      id: item.id,
      kind: item.kind,
      label: EQUIPMENT_TYPES[item.kind].name,
      level: item.level,
      airHole: item.airHole,
      canSetLevel: EQUIPMENT_TYPES[item.kind].heats === 1,
      // A water bath's dial: the temperature at each setting, and now (UI.4.5).
      dial: item.kind === 'water_bath' ? WATER_BATH_C : null,
      // A retort stand: its tile, and where its clamp grips (UI.6.1).
      tile: !!item.tile,
      gripY: item.gripY ?? null,
      bathC: item.kind === 'water_bath' ? WATER_BATH_C[item.level] : null,
      position: { x: item.x, y: item.y },
      width: EQUIPMENT_TYPES[item.kind].w,
      height: EQUIPMENT_TYPES[item.kind].h,
      // Which vessel (if any) is currently standing on this one.
      standingVesselId: [...standOnByContainer].find(([, on]) => on === item.id)?.[0] || null,
    })),
    selectedVesselId,
    selectedEquipmentId,
    vesselTypes: Object.entries(VESSEL_TYPES).map(([type, def]) => ({ type, label: def.label })),
    equipmentTypes: Object.entries(EQUIPMENT_TYPES).map(([kind, def]) => ({ kind, label: def.label })),
    vesselLimitReached: containers.length >= MAX_VESSELS,
    equipmentLimitReached: equipment.length >= MAX_EQUIPMENT,
    // Free Lab's undo (stage 2.6.4): false in guided mode.
    canUndo: canUndo(),
    // The safety check (stage 2.6.3).
    safetyKit,
    safetyCheckOn,
    activeHazard,
    notebook: notebook.getEntries().map((entry) => {
      const view = {
        ...entry,
        tag: notebookTagFor(entry),
        // Whether this line can be flagged with "This looks wrong" (2.1.4).
        reportable: reportContextByEntry.has(entry.id),
      };
      // During an exam: what was done, not what was seen (stage 2.9.1).
      if (examRunning() && entry.id >= exam.firstEntryId) {
        view.reportable = false;
        if (entry.type === 'observation') view.examLocked = true;
        else if (entry.type === 'auto' && firstSentence(entry.text) !== entry.text) {
          view.text = firstSentence(entry.text);
          view.examHidden = true;
        }
      }
      return view;
    }),
    // The "This looks wrong" form: which line it is open on, and what
    // happened to each report already sent ({ ok, message } per entry id).
    problemReport: {
      openEntryId: openReportEntryId,
      statusByEntry: Object.fromEntries(reportStatusByEntry),
    },
    // Beyond UI.md section 1's shape: whether the notebook is being kept on
    // disk, and anything the student should know about that.
    notebookStorage: {
      available: storageAvailable,
      error: notebookSaveError ?? notebookLoadError,
      exportMessage: notebookExportMessage,
    },
    readings,
    dispenseMode,
    quickAmount,
    traceEnabled,
    traceLine,
    mode: guided ? 'guided' : 'free',
    guided,
    // The practical exam (stage 2.9.1): the switch for the next start, and
    // whether one is under way now.
    examChosen,
    examRunning: examRunning(),
    // Projector mode and lock steps (stage 2.9.3).
    projectorOn,
    lockSteps,
    notebookOpen,
    // The catalogue for the topbar's Experiment picker (UI.md section 3).
    // Read-only, the same way tools.listTools() below lists what the tool
    // tray can offer without the UI inventing the list itself.
    experiments: experimentRunner.listExperiments(),
    // Beyond UI.md section 1's shape: the tool tray needs to know what tools
    // exist and which one is currently picked up. Kept separate from the
    // section 1 fields above so the contract stays recognisable.
    tools: tools.listTools(),
    selectedToolId,
    reduceAnimationEnabled,
    soundOn,
    effectsMode: tierGovernor.mode(),
    effectsTier,
    viewingChemicalId,
    viewingReactionId,
    viewing3DChemicalId,
  };
}

/**
 * What the instrument would say right now, used as the true value when a
 * student records an estimate. This reads through tools.js rather than
 * reaching into the container directly, so an estimate is always compared
 * against exactly what the tool would have shown - including its precision.
 */
function currentReadingFor(containerId, toolId) {
  const container = containersById.get(containerId);
  if (!container) return null;
  return tools.dip(toolId, container.snapshot());
}

/**
 * The actual work of clearing the bench, pulled out of the resetBench
 * dispatch entry below so startExperiment can reuse it without calling one
 * wrapped dispatch function from inside another (which would notify twice
 * for a single student action).
 */
function resetBenchState() {
  thermometerIn.clear();
  sootyContainers.clear();
  // Rebuilt from scratch rather than emptied in place: a freshly created
  // container is already empty, at room temperature, unheated and
  // unelectrified, so this is simpler than resetting each field by hand AND
  // it is what "anything taken from the apparatus tray goes back to the
  // tray" actually means - the original beaker and test tube are the only
  // two that always come back, by id, so a guided experiment step written
  // against "the beaker" still finds it.
  containers.length = 0;
  madeFromUnknown.clear();
  actions.forgetVessel();
  containers.push(...BASE_CONTAINER_DEFS.map(buildContainer));
  containersById.clear();
  for (const container of containers) containersById.set(container.id, container);
  equipment.length = 0;
  standOnByContainer.clear();
  standRoleByContainer.clear();
  positionByContainer.clear();
  clampedOverByContainer.clear();
  dippingByContainer.clear();
  stripByContainer.clear();
  powerNoteByContainer.clear();
  selectedVesselId = null;
  selectedEquipmentId = null;
  nextVesselNumber = {};
  nextEquipmentNumber = {};
  // The notebook is deliberately NOT cleared here. It is saved to disk now,
  // so a Reset (or starting a guided experiment, which also clears the
  // bench) wiping it would throw away a student's whole record. Clearing
  // it is New session's job - see newSession below.
  readings = [];
  traceLine = '';
  activeHazard = null;
  selectedToolId = null;
  viewingChemicalId = null;
  viewingReactionId = null;
  viewing3DChemicalId = null;
  // A fresh bench has had no reactions in it, so no vessel should still be
  // offering to replay one from the last session.
  lastAnimatedReactionByContainer.clear();
  lastElectrolysisByContainer.clear();
  lastAmountsByContainer.clear();
  vesselLookByContainer.clear();
}

/* ------------------------------------------------------------------ *
 * The fixed dispatch names from UI.md section 1, plus two additions:
 * selectTool (pure interface state - which tool is picked up) and
 * recordEstimate (the numeric half of compare-with-reference; see the
 * note above recordEstimate in notebook.js for why section 1's
 * recordObservation(text) could not carry it).
 * ------------------------------------------------------------------ */

const addChemicalWrapped = wrap(actions.addChemical, 'addChemical');
const filterByItself = wrap(actions.filter, null, 'filter');
const pourWrapped = wrap(actions.pour, 'pour');

/* ------------------------------------------------------------------ *
 * Undo, in Free Lab only (stage 2.6.4).
 *
 * Free Lab is for trying things, so taking the last step back should cost
 * nothing. Before each thing the student does, the whole bench is saved:
 * every vessel's own state (container.saveState), what actions.js
 * remembers, and this file's maps. Undo puts the last one back exactly.
 *
 * The notebook is NOT rolled back. It is a record of what was done, so it
 * gains an "Undone: ..." line instead of losing one.
 *
 * Guided mode has no undo, and stage 2.9's practical exam relies on that:
 * a real practical cannot be taken back, and a guided step judged right or
 * wrong must stay judged. Starting or stopping a guided run clears the
 * saved steps, so nothing from one carries into the other.
 * ------------------------------------------------------------------ */

const UNDO_LIMIT = 30;
const undoStack = [];
let undoDepth = 0;

// This file's own per-vessel memories, saved and put back with the bench.
const UNDO_MEMORIES = {
  standRoleByContainer, sootyContainers, thermometerIn, boilingNow, boiledSinceDraw,
  positionByContainer, standOnByContainer, clampedOverByContainer, dippingByContainer,
  stripByContainer, powerNoteByContainer, lastAnimatedReactionByContainer,
  lastAmountsByContainer, lastElectrolysisByContainer, vesselLookByContainer, madeFromUnknown,
};

function captureBench() {
  const memories = {};
  for (const [name, memory] of Object.entries(UNDO_MEMORIES)) {
    memories[name] = structuredClone(memory instanceof Map ? [...memory.entries()] : [...memory]);
  }
  return {
    containers: containers.map((c) => ({
      def: { id: c.id, name: c.name, type: c.type, capacityMl: c.capacityMl },
      state: c.saveState(),
    })),
    equipment: structuredClone(equipment),
    nextVesselNumber: { ...nextVesselNumber },
    nextEquipmentNumber: { ...nextEquipmentNumber },
    memories,
    actions: actions.saveState(),
    selectedVesselId,
    selectedEquipmentId,
    notebookLength: notebook.getEntries().length,
  };
}

function restoreBench(saved) {
  containers.length = 0;
  containersById.clear();
  for (const { def, state } of saved.containers) {
    const container = buildContainer(def);
    container.loadState(state);
    containers.push(container);
    containersById.set(container.id, container);
  }
  equipment.length = 0;
  equipment.push(...structuredClone(saved.equipment));
  nextVesselNumber = { ...saved.nextVesselNumber };
  nextEquipmentNumber = { ...saved.nextEquipmentNumber };
  for (const [name, memory] of Object.entries(UNDO_MEMORIES)) {
    memory.clear();
    for (const item of structuredClone(saved.memories[name] || [])) {
      if (memory instanceof Map) memory.set(item[0], item[1]);
      else memory.add(item);
    }
  }
  actions.loadState(saved.actions);
  selectedVesselId = containersById.has(saved.selectedVesselId) ? saved.selectedVesselId : null;
  selectedEquipmentId = saved.selectedEquipmentId;
  activeHazard = null;
}

const canUndo = () => undoStack.length > 0 && !experimentRunner.isRunning();

/** A dispatch function the student calls, made into an undo step. */
function undoPoint(fn) {
  return (...args) => {
    const outermost = undoDepth === 0 && !experimentRunner.isRunning();
    if (outermost) {
      undoStack.push(captureBench());
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    }
    undoDepth += 1;
    try {
      return fn(...args);
    } catch (error) {
      if (outermost) undoStack.pop();
      throw error;
    } finally {
      undoDepth -= 1;
    }
  };
}

function undo() {
  if (!canUndo()) return;
  const saved = undoStack.pop();
  // The step's own first sentence is enough to say which step it was.
  const undone = notebook.getEntries()[saved.notebookLength]?.text?.match(/^.*?[.!?](?=\s|$)/)?.[0];
  restoreBench(saved);
  notebook.logAction({
    text: undone ? `Undone: ${undone}` : 'The last step was undone.',
    containerId: null,
    action: 'undo',
  });
  notify();
}

function forgetUndo() {
  undoStack.length = 0;
}

const dispatch = {
  // Into a filter funnel clamped above a vessel, liquid runs straight
  // through the paper (stage 2.4): a pour carries the solid with it.
  addChemical: (containerId, ...rest) => {
    const result = addChemicalWrapped(containerId, ...rest);
    filterInto(containerId);
    return result;
  },
  pour: (fromId, toId, ...rest) => {
    const funnel = containersById.get(toId);
    const below = clampedOverByContainer.get(toId);
    if (funnel?.type === 'filter_funnel' && below && below !== fromId) {
      // The solid on the paper is the same solid: it keeps its look.
      const look = vesselLookByContainer.get(fromId);
      const result = dispatch.filter(fromId, below, { through: toId });
      carrySolidLook(look, toId);
      return result;
    }
    return pourWrapped(fromId, toId, ...rest);
  },
  setHeat: wrap(actions.setHeat, 'setHeat'),
  // Electrolysis, added with the requiresElectricity condition in engine.js.
  // Not one of UI.md section 1's original names - that list predates
  // electrolysis being modelled - but it behaves exactly like setHeat.
  setPower: wrap(actions.setPower, 'setPower'),
  // Called by the burner tick below, not by a control the student clicks.
  // Deliberately not in GUIDED_ACTION_NAMES: a step should never be
  // satisfied by the burner ticking a degree, only by something the
  // student actually did.
  warmTo: wrap(actions.warmTo, null, 'warmTo'),
  stir: wrap(actions.stir, 'stir'),
  dipTool: wrap(actions.dipTool, 'dipTool'),
  // The mouth of a vessel and a gas jar's set-up (stage 2.3.3).
  fitStopper: wrap(actions.fitStopper, null, 'fitStopper'),
  // Where a test tube held in the flame points (stage 2.6.2).
  pointMouth: wrap(actions.pointMouth, null, 'pointMouth'),
  fitDeliveryTube: wrap(actions.fitDeliveryTube, 'fitDeliveryTube'),
  setCollection: wrap(actions.setCollection, null, 'setCollection'),
  // Called by the clock below, never by a control: a portion of each gas
  // on the move leaves by the mouth. Through wrap so a gas meeting a liquid
  // no rule covers is logged, and a reaction it causes is remembered.
  passGas: wrap(actions.passGas, 'passGas', 'passGas'),
  // Separations (stage 2.4). Filtering and running off bring liquids into
  // another vessel, so a mixture no rule covers there is logged. boil is
  // the clock's, never a control's.
  filter: wrap(actions.filter, 'filter', 'filter'),
  runOff: wrap(actions.runOff, 'runOff', 'runOff'),
  readScale: wrap(actions.readScale, 'readScale', 'readScale'),
  fitCondenser: wrap(actions.fitCondenser, 'fitCondenser', 'fitCondenser'),
  boil: wrap(actions.boil, null, 'boil'),
  recordObservation: wrap(notebook.recordObservation, 'recordObservation'),
  // The student's calculated answer for a guided step that asks for one
  // (stage 2.2.5). Nothing happens on the bench: the runner compares it
  // with the true value and writes the comparison into the notebook.
  enterResult: wrap(() => null, 'enterResult'),
  revealReference: wrap(notebook.revealReference, null, 'revealReference'),

  selectTool: wrap((toolId) => {
    // Clicking the tool you are already holding puts it back down.
    selectedToolId = selectedToolId === toolId ? null : toolId;
  }, null, 'selectTool'),

  // Not one of UI.md section 1's dispatch names. Section 1 has no action for
  // clearing activeHazard, but section 6 requires the warning to be held on
  // screen rather than timed out, so something has to end that hold - this
  // is the student saying they have read it.
  dismissHazard: wrap(() => {
    activeHazard = null;
  }, null, 'dismissHazard'),

  // Also not a section 1 name: the in-app "Reduce animation" toggle section
  // 6 asks for. setReduceAnimation (effects.js) is called directly here
  // rather than through a container/notebook action, because there is
  // nothing for the engine to decide - it only ever affects how a change is
  // shown, never what happened.
  setReduceAnimation: wrap((enabled) => {
    reduceAnimationEnabled = Boolean(enabled);
    setReduceAnimation(reduceAnimationEnabled);
  }, null, 'setReduceAnimation'),

  // The top bar's Effects setting (UI.10.1): auto, full or low.
  setEffectsMode: wrap((mode) => {
    tierGovernor.setMode(mode);
    saveEffectsMode(tierGovernor.mode());
    useEffectsTier(tierGovernor.update(performance.now(), frameMeter.fps()));
  }, null, 'setEffectsMode'),

  // The top bar's Sound switch (UI.9) - interface only, like the one above.
  setSound: wrap((on) => {
    soundOn = Boolean(on);
    setSoundEnabled(soundOn);
  }, null, 'setSound'),

  // The DISPENSE strip and the "Contract trace" checkbox - both purely
  // interface state, following the same pattern as setReduceAnimation
  // above: nothing here is a chemistry decision.
  setDispenseMode: wrap((mode) => {
    dispenseMode = mode === 'quick' || mode === 'drop' ? mode : 'ask';
  }, null, 'setDispenseMode'),
  setQuickAmount: wrap((amount) => {
    quickAmount = Math.max(1, Number(amount) || quickAmount);
  }, null, 'setQuickAmount'),
  setTraceEnabled: wrap((enabled) => {
    traceEnabled = Boolean(enabled);
  }, null, 'setTraceEnabled'),

  // Also not a section 1 name: UI.md section 3 lists the properties card as
  // a modal overlay, and something has to open and close it. Opening does
  // not check the id is real - engine.getChemical already returns null for
  // an unknown one, and panels.js shows that honestly instead of guessing.
  viewProperties: wrap((chemicalId) => {
    viewingChemicalId = chemicalId;
  }, null, 'viewProperties'),
  closeProperties: wrap(() => {
    viewingChemicalId = null;
  }, null, 'closeProperties'),

  // The molecular view, CLAUDE.md section 8's Phase 6 deliverable. Like
  // viewProperties, this does not check the id resolves - molecular.js says
  // so honestly if there is no animation, rather than opening a blank stage.
  viewReactionAnimation: wrap((reactionId) => {
    viewingReactionId = reactionId;
  }, null, 'viewReactionAnimation'),
  closeReactionAnimation: wrap(() => {
    viewingReactionId = null;
  }, null, 'closeReactionAnimation'),

  // The 3D ball-and-stick view. Same honesty as viewReactionAnimation: does
  // not check the id resolves or that 3D data exists for it - molecular3d.js
  // says so plainly rather than opening an empty stage.
  view3DStructure: wrap((chemicalId) => {
    viewing3DChemicalId = chemicalId;
  }, null, 'view3DStructure'),
  close3DStructure: wrap(() => {
    viewing3DChemicalId = null;
  }, null, 'close3DStructure'),

  /**
   * Records a student's estimate, capturing what the instrument actually says
   * right now as the hidden true value. The comparison itself happens in
   * notebook.js; this only supplies the two numbers and the tool's precision.
   */
  recordEstimate: wrap(({ containerId, toolId, value }) => {
    const reading = currentReadingFor(containerId, toolId);
    const container = containersById.get(containerId);
    return notebook.recordEstimate({
      value,
      // hasReading is false for a mixture with no curated pH. Passing null
      // through means the student is told "no reference available" rather
      // than being marked wrong against a value that does not exist.
      expected: reading && reading.hasReading ? reading.value : null,
      quantity: reading ? reading.quantity : null,
      unit: reading ? reading.unit : null,
      tolerance: reading ? reading.tolerance : null,
      containerId,
      containerName: container ? container.name : null,
    });
  }, null, 'recordEstimate'),
  resetBench: wrap(() => {
    // An exam cannot be started over from the bench (stage 2.9.1): the
    // button is disabled, and this holds even if it were not.
    if (examRunning()) return;
    resetBenchState();
    writeToNotebook({
      text: 'The bench was reset. Every vessel went back to the tray; everything above happened before the reset.',
      containerId: null,
      action: 'resetBench',
      timestamp: Date.now(),
    });
    // Resetting mid-experiment restarts that experiment at step 1 rather
    // than silently leaving guided mode. Without this the step card would
    // go on asking for "step 4: dip the thermometer" over a bench that
    // Reset just emptied - a confusion this file has no business creating
    // when experiments.js already goes to such lengths to explain itself
    // honestly (see its file header).
    if (experimentRunner.getState().status !== EXPERIMENT_STATUS.NOT_STARTED) {
      experimentRunner.start(experimentRunner.getState().experimentId);
    }
    guidedFeedback = null;
    guidedSummaryDismissed = false;
  }, null, 'resetBench'),

  // Not one of UI.md section 1's names: the notebook is saved to disk now,
  // so starting over properly - a fresh notebook as well as a fresh bench,
  // for the next student at this computer - needs its own deliberate
  // action. panels.js asks "are you sure?" before dispatching it.
  newSession: wrap(() => {
    if (experimentRunner.isRunning()) experimentRunner.stop();
    exam = null;
    resetBenchState();
    notebook.clear();
    notebookEntryTags.clear();
    reportContextByEntry.clear();
    reportStatusByEntry.clear();
    openReportEntryId = null;
    markNotebookChanged();
    notebookExportMessage = null;
    guidedFeedback = null;
    guidedSummaryDismissed = false;
  }, null, 'newSession'),

  // "This looks wrong" (BUILD_PHASE_2.md 2.1.4). Opening and cancelling are
  // interface state; sending writes the report captured when the line was
  // written, plus the student's optional note, through the bridge. Like the
  // export, the answer arrives later and brings its own notify().
  openProblemReport: wrap((entryId) => {
    if (reportContextByEntry.has(entryId)) openReportEntryId = entryId;
  }, null, 'openProblemReport'),
  cancelProblemReport: wrap(() => {
    openReportEntryId = null;
  }, null, 'cancelProblemReport'),
  submitProblemReport: wrap((entryId, note) => {
    const context = reportContextByEntry.get(entryId);
    if (!context) return;
    openReportEntryId = null;
    reportStatusByEntry.set(entryId, { ok: true, message: 'Sending…', pending: true });
    sendProblemReport(withNote(context, note)).then((status) => {
      reportStatusByEntry.set(entryId, status);
      notify();
    });
  }, null, 'submitProblemReport'),

  // Opens the Save dialog for a plain-text copy of the notebook. The dialog
  // is asynchronous, so the result message arrives with a second notify()
  // once the student has chosen where to save (or cancelled).
  exportNotebook: wrap(() => {
    const text = formatNotebookForExport(getState().notebook, notebookTagLabel);
    exportNotebookText(text).then((message) => {
      notebookExportMessage = message;
      notify();
    });
  }, null, 'exportNotebook'),

  // Not one of UI.md section 1's fixed names - Phase 7's guided mode
  // (CLAUDE.md section 8) needs a way to start and leave a run, and to
  // dismiss the completion summary. All three follow the same
  // "does not validate, the thing underneath reports honestly" pattern as
  // viewProperties/viewReactionAnimation/view3DStructure above.
  startExperiment: wrap((experimentId) => {
    // A guided run begins from a clean, empty bench, the same way a real
    // experiment does - leftover chemicals or glassware from Free Lab or
    // an earlier attempt would make the very first step's instruction
    // either already satisfied by accident or flatly wrong.
    resetBenchState();
    // A fresh bottle of any unknown for every run, so a second attempt
    // cannot simply reuse the first answer.
    engine.pickUnknownConcentrations();
    // The bench itself starts with nothing on it (see BASE_CONTAINER_DEFS),
    // so a guided run has to put out whatever glassware it actually needs -
    // read straight from that experiment's own curated apparatus list in
    // experiments.json, the same list CLAUDE.md section 5's schema already
    // defines. Anything in that list that is not a bench object (pH paper,
    // a thermometer, a stirring rod - the tool tray and the Stir button
    // already cover those) is silently skipped rather than guessed at.
    const experiment = experimentRunner.getExperiment(experimentId);
    for (const item of experiment?.apparatus || []) {
      if (VESSEL_TYPES[item]) addVessel(item);
      else if (EQUIPMENT_TYPES[item]) addEquipment(item);
    }
    // A practical exam starts with its own mark sheet (stage 2.9.1).
    exam = null;
    if (examChosen && experiment) {
      const choices = observationChoices(experiment, engine, {
        reactionIds: engine.getAllReactions().map((reaction) => reaction.id),
        chemicals: engine.getAllChemicals(),
      });
      const entries = notebook.getEntries();
      exam = {
        sheet: createExamSheet(experiment, choices),
        firstEntryId: (entries.at(-1)?.id ?? 0) + 1,
        handedIn: false,
        marks: null,
      };
    }
    experimentRunner.start(experimentId);
    shownStepIndex = 0;
    guidedFeedback = null;
    guidedSummaryDismissed = false;
  }, null, 'startExperiment'),

  // Projector mode, kept on this PC (stage 2.9.3).
  setProjector: wrap((on) => {
    projectorOn = !!on;
    notebookOpen = false;
    try {
      globalThis.localStorage?.setItem(PROJECTOR_KEY, projectorOn ? 'on' : 'off');
    } catch {
      // A PC that keeps nothing starts without it next time.
    }
    applyProjector();
  }, null, 'setProjector'),

  setLockSteps: wrap((on) => {
    lockSteps = !!on;
    // Turning it on holds the class where the run is now.
    shownStepIndex = experimentRunner.getState().stepIndex;
  }, null, 'setLockSteps'),

  // The teacher moves the class on to the next step.
  nextShownStep: wrap(() => {
    shownStepIndex += 1;
  }, null, 'nextShownStep'),

  toggleNotebook: wrap(() => {
    notebookOpen = !notebookOpen;
    applyProjector();
  }, null, 'toggleNotebook'),

  // The guided bar's "Practical exam" switch: it applies to the next start.
  setExamChoice: wrap((on) => {
    examChosen = !!on;
  }, null, 'setExamChoice'),

  // The statement a student picks at an observation step; it can be
  // changed until the exam is handed in.
  chooseObservation: wrap((stepIndex, statementIndex) => {
    if (examRunning()) exam.sheet.choose(stepIndex, statementIndex);
  }, null, 'chooseObservation'),

  // Ends the exam, finished or not, and marks it. The notebook then shows
  // everything it recorded.
  handInExam: wrap(() => {
    if (!examRunning()) return;
    exam.marks = exam.sheet.mark();
    exam.handedIn = true;
    guidedSummaryDismissed = false;
    const { total, outOf, passed } = exam.marks;
    writeToNotebook({
      text: `Handed in the practical exam: ${experimentRunner.getState().title}. ${total} out of ${outOf}, ${passed ? 'a pass' : 'not yet a pass'}.`,
      containerId: null,
      action: 'examHandedIn',
      timestamp: Date.now(),
    });
  }, null, 'handInExam'),

  // Leaves the bench exactly as it is. Leaving guided mode is "let me
  // carry on freely from here", not "start over" - Reset stays the
  // separate, deliberate way to clear the bench.
  stopExperiment: wrap(() => {
    experimentRunner.stop();
    guidedFeedback = null;
    exam = null;
  }, null, 'stopExperiment'),

  dismissGuidedSummary: wrap(() => {
    guidedSummaryDismissed = true;
    // A handed-in exam is over: closing its results leaves guided mode.
    if (exam?.handedIn) {
      experimentRunner.stop();
      exam = null;
      guidedFeedback = null;
    }
  }, null, 'dismissGuidedSummary'),

  // The apparatus tray, UI.md section 7's inventory of shelf controls. None
  // of these four are one of section 1's fixed names - that list predates
  // there being more than a fixed pair of vessels - so each follows the
  // same pattern as viewProperties/startExperiment above: pure interface
  // state, plain function, not validated against anything the engine knows.
  // addVessel/addEquipment already call notify() themselves (see above);
  // standOn and setEquipmentLevel notify by way of the dispatch.setHeat
  // they call internally, which is the same action every vessel's own heat
  // buttons already use.
  addVessel,
  addEquipment,
  standOn,
  setEquipmentLevel,
  setAirHole,
  setThermometer,
  removeEquipment,

  // The bench canvas: moving things about, picking one to work with, and
  // the burette's clamp. All pure interface state - none of it decides any
  // chemistry, it only decides where things are and which one is selected.
  // The dip gesture. dipTool above is still the real read and is what
  // guided mode judges; this is what a student's click actually starts.
  beginDip,

  moveVessel,
  setDownOnBench,
  moveEquipment,
  removeVessel,
  emptyVessel,
  selectVessel,
  selectEquipment,
  clampOver,
  unclamp,
  placeTileOnStand,
  setBenchSize: (width, height) => {
    const narrower = width < benchSize.width;
    benchSize = { width, height };
    // Text made larger mid-session (View > Zoom In) narrows the bench;
    // nothing may be left off its right-hand edge (UI.10.3). After this
    // render, not inside it.
    if (narrower) setTimeout(keepEverythingOnBench, 0);
  },
};

// What the student does that Undo can take back (stage 2.6.4). Reading a
// scale, dipping a tool and choosing what is selected change nothing on
// the bench, and the clock's ticks are part of the step that started them.
const UNDO_STEPS = [
  'addChemical', 'pour', 'stir', 'setPower', 'fitStopper', 'pointMouth', 'fitDeliveryTube',
  'setCollection', 'filter', 'runOff', 'fitCondenser', 'addVessel', 'addEquipment', 'standOn',
  'setEquipmentLevel', 'setAirHole', 'setThermometer', 'removeEquipment', 'setDownOnBench',
  'removeVessel', 'emptyVessel', 'clampOver', 'unclamp', 'placeTileOnStand',
];
for (const name of UNDO_STEPS) dispatch[name] = undoPoint(dispatch[name]);
dispatch.undo = undo;

// The safety check (stage 2.6.3): done once when the lab opens.
dispatch.completeSafetyCheck = (kit) => {
  safetyKit = [...kit];
  notebook.logAction({ text: checkSentence(safetyKit), containerId: null, action: 'safetyCheck' });
  notify();
};
dispatch.setSafetyCheck = (on) => {
  safetyCheckOn = Boolean(on);
  setSafetyCheckEnabled(safetyCheckOn);
  notify();
};
// A fresh bench, a new session, and a guided run starting or stopping each
// begin with nothing to take back.
for (const name of ['resetBench', 'newSession', 'startExperiment', 'stopExperiment']) {
  const original = dispatch[name];
  dispatch[name] = (...args) => {
    forgetUndo();
    return original(...args);
  };
}

/* ------------------------------------------------------------------ *
 * Mount the zones and do the first paint.
 * ------------------------------------------------------------------ */

mountGuidedBar({ root: document.getElementById('guided-bar'), getState, dispatch, subscribe });
mountGuidedStepCard({ root: document.getElementById('guided-stepcard'), getState, dispatch, subscribe });
mountGuidedSummary({ root: document.getElementById('guided-summary'), getState, dispatch, subscribe });
// getState/subscribe are new here - the apparatus tray at the bottom of the
// shelf needs to grey out "+ Beaker" once the bench is full, which the
// static reagent list above it never needed to know about.
mountShelf({ root: document.getElementById('shelf'), getState, dispatch, subscribe });
mountBench({ root: document.getElementById('bench'), getState, dispatch, subscribe });
mountPanels({ root: document.getElementById('notebook'), getState, dispatch, subscribe });
mountHazardAlert({
  root: document.getElementById('hazard-alert'),
  getState,
  dispatch,
  subscribe,
  edgeEl: document.getElementById('hazard-edge'),
  // The bench is what shakes, not the whole window - see shakeElement in
  // effects.js for why the warning text is deliberately left still.
  shakeEl: document.getElementById('bench'),
});
mountPropertiesCard({
  root: document.getElementById('properties-card'),
  getState,
  dispatch,
  subscribe,
});
// The molecular viewers, and their half a megabyte of data, are not on the
// first screen: they load straight after it is drawn (lazy-viewers.js).
const viewerOptions = {
  molecular: {
    root: document.getElementById('molecular-view'),
    getState,
    dispatch,
    subscribe,
    // The same read-only engine access every other zone gets. molecular.js
    // needs the reaction to find its molecularAnimation id and its equation.
    getReaction: engine.getReaction,
  },
  molecular3d: {
    root: document.getElementById('molecular-3d-view'),
    getState,
    dispatch,
    subscribe,
    getChemical: engine.getChemical,
  },
  onLoaded: () => notify(),
};

/* ------------------------------------------------------------------ *
 * The burner tick.
 *
 * container.js records which position the burner knob is at but never
 * raises the temperature itself, and says so: turning "the burner is on"
 * into an actual temperature rise over time belongs outside it, the way it
 * does at a real bench. This is that clock.
 *
 * Without it every minTempC rule in reactions.json was unreachable - a
 * student could turn the burner to maximum and still be told the mixture
 * "needs to reach about 100 °C". Boiling temporary hardness out of hard
 * water and reacting magnesium with steam are both ordinary school
 * experiments that simply could not be performed.
 *
 * WHY THE NUMBERS ARE WHAT THEY ARE
 * A liquid on a burner climbs to its boiling point and then stays there,
 * however hard you heat it - the extra energy boils it away instead of
 * making it hotter. So anything holding liquid stops at that liquid's own
 * curated boiling point (chemicals.json boilingPointC; a mixture at its
 * lowest, as heat-look.js reads it) - water at 100 °C, ethanol at 78 °C,
 * glycerol at 290 °C - whichever position the knob is at. A liquid whose
 * boiling point is not on record stops at 100 °C, as every liquid did
 * before the curated values existed (owner's decision, 2026-11-19). A dry
 * tube has no such limit and a roaring flame takes it several hundred
 * degrees higher.
 *
 * That is also why an 801 °C melt and a 1500 °C lightning strike stay out
 * of reach, and should: those are a Downs cell and a thunderstorm, not a
 * Bunsen burner. The app already explains what is missing in those cases
 * rather than pretending.
 * ------------------------------------------------------------------ */

// A dry tube in a roaring blue flame genuinely reaches several hundred
// degrees - glass does not soften until about 700 °C. 250 was too timid and
// put magnesium carbonate's decomposition at 350 °C out of reach, which is
// an ordinary school experiment. Limestone at 900 °C stays unreachable, and
// should: that is a lime kiln, not a Bunsen burner.
const BURNER_TARGET_C = [ROOM_TEMPERATURE_C, 50, 80, 500];
const BURNER_RATE_C = [0, 2, 4, 8];
const COOLING_RATE_C = 3;
// Used only for a liquid with no boiling point on record.
const FALLBACK_BOILING_POINT_C = 100;
const BURNER_TICK_MS = 400;

// An ice bath. Not 0 °C: a beaker of melting ice and water sitting in a warm
// room settles a little above freezing, and a flask standing in it a little
// above that again. 2 °C is honest and still comfortably inside the window
// diazotisation needs.
//
// The rate is deliberately slower than the burner's. Ice cools by conduction
// through glass with no flame driving it, so a student who dips the flask in
// and immediately adds the reagent will find it has not got there yet - which
// is exactly the mistake the real procedure warns about.
const ICE_BATH_C = 2;
const ICE_RATE_C = 2.5;

// A water bath warms by conduction through the glass, at the same gentle
// rate the ice cools - no flame driving it (UI.4.5).
const WATER_BATH_RATE_C = 2.5;


// A luminous flame - air hole closed - is cooler and spends much of its
// heat as light and soot, so it warms a vessel more slowly (BUILD_UI.md
// UI.4.1). Half the rate, the same eventual temperature.
const LUMINOUS_RATE_FACTOR = 0.5;


let burnerTimer = null;

function burnerTick() {
  let stillBusy = false;

  for (const container of containers) {
    const level = container.getHeatLevel();
    const now = container.getTemperatureC();
    const holdsLiquid = container.getVolumeMl() > 0;

    // Ice bath: driven down towards the bath. Off: the glass simply gives its
    // heat back to the room. Burner: driven up, capped at boiling if there is
    // liquid in the way.
    const under = equipment.find((eq) => eq.id === standOnByContainer.get(container.id));
    const inWaterBath = level > 0 && under?.kind === 'water_bath';
    let target;
    if (level < 0) target = ICE_BATH_C;
    else if (level === 0) target = ROOM_TEMPERATURE_C;
    else if (inWaterBath) {
      const boilingPoint = holdsLiquid
        ? heatLookFor(container.snapshot(), engine).boilingPointC ?? FALLBACK_BOILING_POINT_C
        : null;
      target = waterBathTarget(WATER_BATH_C[under.level], boilingPoint);
    } else if (holdsLiquid) {
      const boilingPoint = heatLookFor(container.snapshot(), engine).boilingPointC ?? FALLBACK_BOILING_POINT_C;
      target = Math.min(BURNER_TARGET_C[level], boilingPoint);
    } else target = BURNER_TARGET_C[level];

    const luminous = level > 0 && under?.kind === 'burner' && under.airHole === 'closed';
    if (luminous && !sootyContainers.has(container.id)) {
      sootyContainers.add(container.id);
      stillBusy = true;
    }
    let rate = level < 0 ? ICE_RATE_C : level === 0 ? COOLING_RATE_C : inWaterBath ? WATER_BATH_RATE_C : BURNER_RATE_C[level];
    if (luminous) rate *= LUMINOUS_RATE_FACTOR;
    if (Math.abs(target - now) < 0.5) continue;

    const next = target > now ? Math.min(target, now + rate) : Math.max(target, now - rate);
    dispatch.warmTo(container.id, Math.round(next * 10) / 10);
    stillBusy = true;
  }

  // Gas on the move (stage 2.3.3): each tick a portion leaves every vessel
  // that has some, into the air, down a delivery tube, or - behind a
  // stopper with no tube - nowhere, which raises the pressure hazard once.
  // A sealed vessel keeps its gas, so it does not keep the clock running.
  for (const container of [...containers]) {
    if (container.getFreeGases().length === 0) continue;
    dispatch.passGas(container.id, BURNER_TICK_MS / 1000);
    if (container.getFreeGases().length > 0 && !container.isStoppered()) stillBusy = true;
    if (container.getFreeGases().length > 0 && container.getTubeTo()) stillBusy = true;
  }

  // Boiling (stage 2.4): an open vessel at its boiling point on a lit
  // burner or a boiling water bath loses liquid each tick - into the air,
  // or down a condenser into the receiver. The engine decides what boils.
  const wasBoiling = [...boilingNow].sort().join();
  const boiledNow = new Set();
  for (const container of [...containers]) {
    if (container.getHeatLevel() <= 0 || container.getVolumeMl() <= 0) continue;
    const result = dispatch.boil(container.id, BURNER_TICK_MS / 1000);
    if (result?.boiledMl > 0) {
      boiledNow.add(container.id);
      stillBusy = true;
    }
  }
  boilingNow.clear();
  for (const id of boiledNow) boilingNow.add(id);
  // The drops and the still-head reading follow which vessels are boiling;
  // a redraw during the tick may have come before this was known.
  if ([...boilingNow].sort().join() !== wasBoiling) notify();

  // Nothing left to warm or cool: stop the clock rather than leave a timer
  // running behind an idle bench (CLAUDE.md section 9's performance budget).
  if (!stillBusy) {
    clearInterval(burnerTimer);
    burnerTimer = null;
  }
}

function ensureBurnerTicking() {
  if (burnerTimer !== null) return;
  burnerTimer = setInterval(burnerTick, BURNER_TICK_MS);
}

// Any state change might have turned a burner on, stood a vessel in ice,
// or emptied a hot vessel that now needs to cool, so the clock is
// (re)started after every dispatch.
//
// The test is "level is not zero", NOT "level is above zero". An ice bath
// is level -1, so testing for > 0 meant standing a vessel in ice never
// started the clock at all and the temperature simply sat there - unless a
// burner happened to have run first and left it away from room
// temperature, which is what made this look intermittent rather than
// broken.
subscribe(() => {
  const needsClock = containers.some(
    (container) => container.getHeatLevel() !== 0
      || Math.abs(container.getTemperatureC() - ROOM_TEMPERATURE_C) >= 0.5
      // A reaction gave off a gas that still has to leave by the mouth.
      || container.getFreeGases().length > 0
      // Heated with liquid in it: it may be at its boiling point (2.4).
      || (container.getHeatLevel() > 0 && container.getVolumeMl() > 0)
  );
  if (needsClock) ensureBurnerTicking();
});

const resetBenchButton = document.getElementById('reset-bench');
resetBenchButton.addEventListener('click', () => dispatch.resetBench());
// No starting over in the middle of a practical exam (stage 2.9.1).
subscribe(() => {
  const locked = getState().examRunning;
  resetBenchButton.disabled = locked;
  resetBenchButton.title = locked ? 'A practical exam cannot be reset: hand it in first' : '';
});

// Undo (stage 2.6.4): the button and Ctrl+Z, Free Lab only.
const undoButton = document.getElementById('undo-step');
undoButton.addEventListener('click', () => dispatch.undo());
subscribe(() => {
  const state = getState();
  undoButton.disabled = !state.canUndo;
  undoButton.title = state.guided
    ? 'No undo in a guided experiment: a real practical cannot be taken back.'
    : 'Take back the last thing you did (Ctrl+Z). Free Lab only.';
});
document.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey && !event.shiftKey && (event.key === 'z' || event.key === 'Z'))) return;
  const target = event.target;
  if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
  event.preventDefault();
  dispatch.undo();
});

// The safety check (stage 2.6.3): the teacher's switch, and the check
// itself when the lab opens.
const projectorCheckbox = document.getElementById('projector-on');
const lockStepsCheckbox = document.getElementById('lock-steps');
const notebookToggle = document.getElementById('notebook-toggle');
projectorCheckbox.addEventListener('change', (event) => dispatch.setProjector(event.target.checked));
lockStepsCheckbox.addEventListener('change', (event) => dispatch.setLockSteps(event.target.checked));
notebookToggle.addEventListener('click', () => dispatch.toggleNotebook());
subscribe(() => {
  const state = getState();
  projectorCheckbox.checked = state.projectorOn;
  lockStepsCheckbox.checked = state.lockSteps;
  // Lock steps only means something on the projector.
  lockStepsCheckbox.disabled = !state.projectorOn;
  notebookToggle.hidden = !state.projectorOn;
  notebookToggle.textContent = state.notebookOpen ? 'Hide notebook' : 'Show notebook';
});
// The Teacher menu closes when the page is clicked elsewhere or Escape is pressed.
const teacherMenu = document.getElementById('teacher-menu');
document.addEventListener('click', (event) => {
  if (teacherMenu.open && !teacherMenu.contains(event.target)) teacherMenu.open = false;
});
teacherMenu.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && teacherMenu.open) {
    teacherMenu.open = false;
    teacherMenu.querySelector('summary').focus();
  }
});

const safetyCheckbox = document.getElementById('safety-check-on');
safetyCheckbox.addEventListener('change', (event) => dispatch.setSafetyCheck(event.target.checked));
subscribe(() => {
  safetyCheckbox.checked = getState().safetyCheckOn;
});
if (safetyCheckOn) {
  showSafetyCheck(document.getElementById('safety-check'), (kit) => dispatch.completeSafetyCheck(kit));
}

// Saving the notebook. A subscriber rather than a save inside each dispatch,
// so the save goes out after the whole change has landed - an automatic
// line's colour tag is added after the line itself, and saving in between
// would store the line without its tag.
const notebookSaver = createNotebookSaver({
  getSnapshot: () => ({
    entries: notebook.toJSON(),
    tags: Object.fromEntries(notebookEntryTags),
  }),
  onError: (message) => {
    if (message === notebookSaveError) return;
    notebookSaveError = message;
    notify();
  },
});
subscribe(() => {
  if (!notebookChanged) return;
  notebookChanged = false;
  notebookSaver.save();
});

/* ------------------------------------------------------------------ *
 * Measuring the frame rate (BUILD_UI.md UI.10.1).
 *
 * Every visible frame is timed. In Auto, two seconds below 30 fps drops
 * the effects to the low tier (perf.js). The first three seconds after
 * launch are not counted - loading is slow on every machine - and neither
 * is a hidden window, which the system slows on purpose.
 * ------------------------------------------------------------------ */

function useEffectsTier(tier) {
  if (tier === effectsTier) return;
  effectsTier = tier;
  setEffectsTier(tier);
  notify();
}

// A saved Full or Low applies from the first frame; Auto measures first.
useEffectsTier(tierGovernor.update(performance.now(), null));

const measureFrom = performance.now() + 3000;
const perfOverlay = document.createElement('div');
perfOverlay.className = 'perf-overlay';
perfOverlay.hidden = true;
perfOverlay.setAttribute('aria-hidden', 'true');
document.body.appendChild(perfOverlay);
let overlayUpdatedAt = 0;

function onFrame(now) {
  if (document.visibilityState === 'visible' && now >= measureFrom) {
    frameMeter.tick(now);
    useEffectsTier(tierGovernor.update(now, frameMeter.fps()));
  }
  if (!perfOverlay.hidden && now - overlayUpdatedAt > 250) {
    overlayUpdatedAt = now;
    const fps = frameMeter.fps();
    const ms = frameMeter.frameMs();
    // The page's JavaScript memory (stage 2.8.1). Chromium's own figure;
    // left out where a browser does not give it.
    const heapMb = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    perfOverlay.textContent = `${fps === null ? '--' : Math.round(fps)} fps · ${ms === null ? '--' : ms.toFixed(1)} ms · effects ${effectsTier}${tierGovernor.mode() === 'auto' ? ' (auto)' : ''}${heapMb === null ? '' : ` · JS memory ${heapMb} MB`}`;
  }
  requestAnimationFrame(onFrame);
}
requestAnimationFrame(onFrame);

document.addEventListener('visibilitychange', () => {
  frameMeter.reset();
  tierGovernor.pause();
});

// Ctrl+Shift+F: the frame-rate and memory overlay, for a teacher checking a machine.
document.addEventListener('keydown', (event) => {
  if (event.ctrlKey && event.shiftKey && (event.key === 'F' || event.key === 'f')) {
    event.preventDefault();
    perfOverlay.hidden = !perfOverlay.hidden;
  }
});

const effectsSelect = document.getElementById('effects-mode');
effectsSelect.addEventListener('change', (event) => {
  dispatch.setEffectsMode(event.target.value);
});
subscribe(() => {
  effectsSelect.value = getState().effectsMode;
});

const soundCheckbox = document.getElementById('sound-on');
soundCheckbox.addEventListener('change', (event) => {
  dispatch.setSound(event.target.checked);
});
subscribe(() => {
  soundCheckbox.checked = getState().soundOn;
});

const reduceAnimationCheckbox = document.getElementById('reduce-animation');
reduceAnimationCheckbox.addEventListener('change', (event) => {
  dispatch.setReduceAnimation(event.target.checked);
});
// Kept in sync on every render rather than only set once, the same way
// bench.js and panels.js re-read getState() rather than trusting their own
// last-known value - this is the one piece of topbar chrome that reflects
// state rather than being fire-and-forget like Reset.
subscribe(() => {
  reduceAnimationCheckbox.checked = getState().reduceAnimationEnabled;
});

const traceCheckbox = document.getElementById('contract-trace');
traceCheckbox.addEventListener('change', (event) => {
  dispatch.setTraceEnabled(event.target.checked);
});
subscribe(() => {
  traceCheckbox.checked = getState().traceEnabled;
});

notify();

// Start-up timing (stage 2.8.1): the lab is drawn and answers the mouse and
// keyboard once the frame after this first paint has gone. Read by
// scripts/measure-startup.mjs; it costs nothing and sends nothing anywhere.
requestAnimationFrame(() => requestAnimationFrame(() => {
  performance.mark('chemlab-interactive');
  // Then what the first screen did not need (stage 2.8.2).
  loadViewers(viewerOptions);
}));
