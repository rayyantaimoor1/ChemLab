# Virtual Chemistry Lab — Project Specification

> This file is the source of truth for the project. Claude Code reads it automatically at the
> start of every session. Do not deviate from it without the project owner explicitly approving
> the change in chat, and update this file when a decision changes.

---

## 1. What we are building

An **offline desktop application** that simulates a chemistry laboratory for students in
Pakistani schools and colleges. It ships as a Windows `.exe` installer, runs with no internet
connection, and requires no login.

**Audience:** Matric (Class 9–10), FSc (1st/2nd year), and general BS-level chemistry students,
plus the teachers demonstrating to them.

**Two modes:**

1. **Free Lab (sandbox)** — the student picks apparatus and reagents freely, mixes, heats, tests,
   and observes what happens.
2. **Guided Experiments** — 15–20 classic experiments (titration, distillation, flame tests,
   salt analysis, etc.) where the app walks the student through the real procedure step by step.

**What "feels real" means here:** correct observable outcomes (colour, precipitate, gas,
temperature, pH), correct products, honest hazard warnings, and a lab notebook the student fills
in and then checks against reference data. It does **not** mean photorealistic 3D.

---

## 2. Non-negotiable constraints

| Constraint | Requirement |
|---|---|
| **Offline** | Zero network calls at runtime. No telemetry, no CDN fonts, no remote assets. Everything bundled. |
| **Hardware floor** | Must run at ≥30 fps on: Intel i5 5th gen (or i3 4th gen), 8 GB RAM, **integrated graphics only**, 1366×768 display. |
| **Distribution** | Single Windows `.exe` installer. Copy to a USB, install on a lab PC, it works. |
| **No accounts** | No login, no cloud, no user data leaving the machine. |
| **Scientific accuracy** | See §6. This is the highest-priority rule in the project. |

---

## 3. Tech stack

- **Electron** — desktop shell
- **Vanilla JavaScript (ES modules)** — no framework for now. Chosen deliberately: fewer moving
  parts, simpler to debug, and the owner is directing rather than coding. Do not introduce React,
  Vue, or a build toolchain without approval.
- **HTML + CSS** — UI layer (see `UI.md`)
- **JSON** — all chemistry content lives in data files, never hardcoded in logic
- **electron-builder** — packaging to `.exe`
- **Vitest** (or node:test) — unit tests for the engine

**Explicitly rejected:** Unity, Godot, C/C++, Python/PyQt, React Native, any game engine.
Rationale: the visual target is 2D/stylised, the maintainer is not a developer, and web tech has
the shortest path from "describe the change" to "working change."

---

## 4. Architecture

The single most important architectural rule:

> **The engine knows nothing about the UI. The UI is a thin render layer over engine state.**

The UI is being rebuilt stage by stage in the UI realism track (`BUILD_UI.md`, Phase 9). If UI
work requires touching engine files, the boundary has been violated — stop and fix the boundary
instead.

```
chemlab/
├── CLAUDE.md                 ← this file
├── UI.md                     ← UI/design spec
├── BUILD_PROMPTS.md          ← build sequence (v1)
├── BUILD_PHASE_2.md          ← v2 plan: accuracy, amounts, gases, separation, technique
├── BUILD_UI.md               ← UI realism track (Phase 9)
├── PERFORMANCE.md            ← the busy-bench frame-time baseline per machine (`npm run perf`), start-up, memory, installer size
├── package.json
├── main.js                   ← Electron main process (window, menu, file paths)
├── main/                     ← main-process helpers: IPC switchboard, argument checks, file writing, the menu and Help > About (about.js)
├── preload.cjs               ← contextBridge (6 functions on window.chemlab); sandboxed renderer
├── src/
│   ├── index.html
│   ├── core/                 ← PURE LOGIC. No DOM access anywhere in this folder.
│   │   ├── engine.js         ← reaction resolution
│   │   ├── amounts.js        ← moles, the limiting reagent, the pH of a strong excess (stage 2.2)
│   │   ├── amounts-notebook.js ← the notebook's words for what ran out and what was left over (2.2.4)
│   │   ├── indicators.js     ← an indicator's colour at the vessel's pH, and the notebook's words for its change (2.2.5)
│   │   ├── gas-transfer.js   ← where a gas goes from a vessel's mouth: air, a delivery tube, or nowhere (2.3)
│   │   ├── separation.js     ← filtering, boiling off, crystals from a solubility curve, distilling, layers (2.4)
│   │   ├── precision.js      ← what each instrument is read to, and checking a reading a student typed (2.5)
│   │   ├── contamination.js  ← the trace an unrinsed vessel keeps (2.6)
│   │   ├── technique.js      ← technique hazards: checks that only look at how something was done (2.6)
│   │   ├── exam.js           ← the practical exam: observation choices and the marks out of 30 (2.9)
│   │   ├── container.js      ← vessel state (contents, volume, temp, pH)
│   │   ├── actions.js        ← add / pour / heat / stir / dip
│   │   ├── tools.js          ← pH paper, thermometer, litmus, conductivity
│   │   ├── notebook.js       ← observation log + compare-with-reference
│   │   └── experiments.js    ← guided mode state machine
│   ├── data/                 ← ALL chemistry content. Editable without touching code.
│   │   ├── chemicals.json
│   │   ├── reactions.json
│   │   ├── equipment.json    ← each measuring instrument's division and what it is read to, sourced (2.5)
│   │   ├── technique-hazards.json ← dangers from how something was done, with the right method, sourced (2.6)
│   │   ├── safety-check.json ← goggles, coat, hair: what each protects against, sourced (2.6)
│   │   ├── contamination.json ← how much clings to each vessel unrinsed: estimates (2.6)
│   │   ├── experiments.json
│   │   ├── flame-tests.json  ← flame colour per element, read by tools.js
│   │   ├── ghs-hazards.json  ← GHS pictogram(s) for every hazard word; read by the validator
│   │   ├── gas-handling.json ← the sealed-vessel pressure hazard (2.3)
│   │   ├── gas-tests.json    ← what a lit splint, a glowing splint and damp litmus do with each gas (2.3.3)
│   │   ├── separation.json   ← the sourced caveat that a distillate of liquids that mix is not pure (2.4)
│   │   └── molecules/        ← .mol files + 2D structure PNGs
│   ├── ui/                   ← DOM, rendering, effects. Replaceable.
│   │   ├── app.js            ← wires core to the zones; holds interface state; the burner clock
│   │   ├── bench.js          ← the bench canvas: vessels, apparatus, dragging, the control strip
│   │   ├── shelf.js          ← reagent shelf and apparatus tray
│   │   ├── panels.js         ← notebook, hazard alert, properties card
│   │   ├── guided.js         ← guided-mode bar, step card and summary
│   │   ├── effects.js        ← animations (transform and opacity only)
│   │   ├── appearance.js     ← what a vessel looks like; never disagrees with the notebook
│   │   ├── amounts-look.js   ← the close look's mL, g and mmol, and which reagent ran out (2.2.4)
│   │   ├── glassware.js      ← each vessel's real shape, printed scale, and liquid height
│   │   ├── liquid-colour.js  ← how a liquid is painted: clarity, and depth through the glass
│   │   ├── solid-shapes.js   ← shelf solids drawn as what they are: ribbon, granules, chips…
│   │   ├── precipitate-shapes.js ← a reaction's solid drawn by texture, placed by kind
│   │   ├── heat-look.js      ← what heat visibly does: convection, bubbles, boil, steam, droplets
│   │   ├── thermometer.js    ← a thermometer standing in a vessel, read against its scale
│   │   ├── gas-bubbles.js    ← where a gas's bubbles start, and how fast, from curated data
│   │   ├── gas-look.js       ← coloured gases above the liquid, and where smoke forms
│   │   ├── stand.js          ← the retort stand: where the clamped vessel and the one on its base go
│   │   ├── held-tube.js      ← a tube heated in the flame: held at 45°, which way it leans, its liquid kept level
│   │   ├── pour-path.js      ← how a pour looks: lip, tilt, stream arc, splash
│   │   ├── dropwise.js       ← one drop (0.05 mL), and which vessels are swirled rather than stirred
│   │   ├── meniscus.js       ← reading a scale at eye level, parallax, and the reading lens
│   │   ├── endpoint-flash.js ← the patch a drop makes near a titration's end point, from curated colours (2.5)
│   │   ├── bottles.js        ← reagents as bottles, jars and cylinders with printed labels and GHS pictograms
│   │   ├── sound.js          ← the lab's sounds, synthesised in the app, off until switched on
│   │   ├── perf.js           ← frame-rate meter, and when to drop to the low effects tier
│   │   ├── molecular.js      ← 2D reaction animations
│   │   ├── molecular3d.js    ← 3D ball-and-stick viewer
│   │   ├── lazy-viewers.js   ← loads both molecular viewers just after the first screen is drawn (2.8)
│   │   ├── notebook-storage.js ← the page's side of the save/load/report bridge
│   │   ├── notebook-export.js  ← the notebook as plain text for Export
│   │   ├── problem-report.js   ← builds a "This looks wrong" report
│   │   ├── keep-focus.js       ← keyboard focus that survives a part of the screen being redrawn
│   │   └── safety-check.js     ← the check before Free Lab, and the hazard alert's line about kit (2.6)
│   ├── styles/
│   └── assets/               ← bundled fonts, icons, sounds; room/ holds the drawn wall and bench textures
├── scripts/
│   ├── validate-content.mjs  ← `npm run validate`: schema, equation balance, colour names, GHS, pH, levels
│   ├── update-golden.mjs     ← `npm run golden:update`: re-approves the golden notebook sentences
│   ├── capture-ui.mjs        ← screenshots of the reference benches at 1366×768 (BUILD_UI.md)
│   ├── make-room-images.mjs  ← draws the wall-tile and bench-resin textures into src/assets/room/
│   ├── perf-bench.mjs        ← `npm run perf`: times a busy bench, fails if 20% slower than PERFORMANCE.md
│   ├── check-access.mjs      ← `npm run access`: keyboard, focus rings, contrast, 125% text, Reduce animation, 40×40 click targets
│   ├── smoke-packaged.mjs    ← `npm run smoke`: runs the BUILT app (after `npm run dist`) and checks it opens, reacts, and stays offline
│   ├── measure-startup.mjs   ← `npm run startup`: the BUILT app's cold start and its memory after a session of use (2.8)
│   └── lib/                  ← the checkers these use, the golden-sentence builder, and bench-helpers.mjs (a student's mouse, for the capture and perf scripts)
├── tests/
│   └── golden/               ← notebook-sentences.json: the approved sentence for every reaction
├── docs/ui-progress/         ← before-and-after screenshots for each UI stage
├── docs/PROJECT_REVIEW.md    ← the Phase 10.3 review: what falls short of this spec
├── docs/STAGE_2_2_SCHEMA.md  ← the approved schema for amounts (stage 2.2)
├── docs/STAGE_2_9_DESIGN.md  ← the practical exam's marking scheme, viva, projector mode and printing (stage 2.9)
└── build/                    ← electron-builder output (gitignored)
```

---

## 5. Data schemas

These are contracts. Adding content must never require changing engine code.

### `chemicals.json`

```json
{
  "id": "hcl_1m",
  "name": "Hydrochloric acid",
  "formula": "HCl",
  "concentration": "1 M",
  "state": "aqueous",
  "colorHex": "#EEF3F5",
  "colorName": "colourless",
  "pH": 1.0,
  "molarMass": 36.46,
  "density": 1.18,
  "solubility": "miscible",
  "hazards": ["corrosive"],
  "levels": ["matric", "fsc"],
  "category": "acid",
  "structure": "molecules/hcl.png",
  "description": "Strong monoprotic acid. Common laboratory reagent.",
  "source": "CRC Handbook 97th ed."
}
```

`category` is which drawer of the shelf a reagent belongs in, for the
shelf's "kind" filter: one of **acid, base, salt, oxide, element, organic,
complex** (coordination compounds), **reagent** (indicators and test
reagents), **material** (alloys, plastics, ceramics, plated articles) or
**other**.

It is a shelf label rather than a claim about chemistry — ethanoic acid is
both organic and an acid, and it is filed under acid because that is the
drawer a student would open. But it is still **curated, not deduced**:
working out "is this an acid" from a formula is the guessing §6.1 forbids,
and a first attempt at deriving it put every sulfate in the organic drawer
because "sulfate" contains "fat". A test and the validator both check that
every reagent carries one of the ten values.

The shelf offers only the drawers it actually stocks, so a category with no
reagent in it never appears as an empty option. Most complexes, for example,
are things a student **makes** rather than takes off a shelf.

**Appearance: `clarity`, `form`, `texture`** (BUILD_UI.md stage UI.3, owner
approved 2026-11-17). These say what a substance looks like, so the bench
can draw it:
- `clarity` goes on solutions and liquids: clear, cloudy, milky or opaque.
- `form` goes on solids on the shelf: ribbon, granules, powder, chips,
  crystals, pellets, lump, wire, filings, turnings, foil or cloth.
- `texture` goes on solids a reaction makes: fine, crystalline,
  gelatinous, curdy, metallic, flaky, lumpy or fibrous.

Like `category` they are **curated, never deduced**. A formula says
nothing about whether a precipitate is gelatinous. A chemical may carry a
`sources` list in the same shape as a reaction's, with `covers` set to
the field it confirms. Progress and the sourcing rule are in `batch.md`
§15.

**`boilingPointC` and `meltingPointC`** (BUILD_UI.md stage UI.4, owner
approved 2026-11-19): when a liquid boils and a solid melts, in whole °C at
normal air pressure, so the bench boils a liquid at the right temperature
and not a guessed one.
- Every liquid and solution has a `boilingPointC`.
- Only the solids the app actually melts have a `meltingPointC`.
- Both are curated with sources, with `covers` set to `boilingPoint` or
  `meltingPoint`.
- Dilute water-based solutions are covered by one general reference: a
  dissolved substance raises the boiling point by about 0.5 °C per mole
  per kg.
- `boilingPointC: null` means no boiling point at normal pressure is on
  record. Hexanedioyl dichloride is known only under vacuum, and the bench
  never draws it boiling.
- A missing boiling point fails the build. Progress is in `batch.md` §16.

**`fumes`** on a chemical (BUILD_UI.md stage UI.5.3, owner approved
2026-11-20): a liquid or solid that fumes in moist air.
- `"mist"` is the white fog where its vapour meets the water in the air,
  as with concentrated hydrochloric acid or silicon tetrachloride.
- `"vapour"` is its own coloured vapour, drawn in its own curated colour,
  as with bromine.
- Curated with a source, `covers` set to `fumes`. Never read off a
  description: one that says "fumes in air" does nothing without the field.
- No field means nothing is drawn at the mouth. Progress is in `batch.md` §18.

**`storage: "amber"`** on a chemical (BUILD_UI.md stage UI.8.2, owner
approved 2026-11-21): a reagent that light breaks down, kept in amber
glass. The shelf and the properties card draw it in an amber bottle.
Curated with a source, `covers` set to `storage`; no field means clear
glass. Which container a reagent comes in - cylinder, jar, dropper bottle
or reagent bottle - follows from its curated state and shelf drawer.
Progress is in `batch.md` §19.

**`effects.gasRate`** on a reaction (BUILD_UI.md stage UI.5, owner approved
2026-11-20): how fast its gas comes off - `slow`, `steady` or
`vigorous` - so magnesium in acid fizzes harder than iron.
- It goes on every rule with `bubbles: true` and a `gas`, and only
  those. A gas-only reaction with nothing bubbling gets none.
- It is judged for the reagents as labelled, at room temperature or heated
  as the rule requires.
- Curated with sources, `covers` set to `gasRate`. Never inferred: a
  formula says nothing about how hard something fizzes.
- `gasRate: null` means no rate is on record: no page that could be
  opened gives one (owner approved 2026-11-20). The bench draws it at the
  middle pace, and the validator lists every null so a source can upgrade
  it later.
- Two general rules stand in for per-rule pages, both owner approved: in
  electrolysis the rate is set by the current, so steady (pure water slow);
  a solid broken down by heat gives gas only while heated, so steady.
- Every rule with bubbles of a gas has one, and a missing one fails the
  build. The record is in `batch.md` §17.

**Amounts: `concentrationM`, `acidBase`, and `coefficients` on a reaction** (BUILD_PHASE_2.md
stage 2.2, owner approved 2026-11-22). The full schema is `docs/STAGE_2_2_SCHEMA.md`.
- **`concentrationM`** is the label's molarity as a number. It is curated: concentrated
  reagents carry a source, and it is never read off the `concentration` words.
- **`acidBase`** marks a curated strong acid or strong base:
  `{ "kind": "strong_acid" | "strong_base", "perFormula": n }`. When strong acids, or strong
  bases, are left in excess, the pH is worked out from their moles together. Every other pH stays
  curated (§6.6).
- **Curating a rule's `coefficients` also asserts something:** whatever is left of either
  reactant does nothing further with the products, unless another rule says it does. The engine
  then calls such a vessel "settled", not "not available yet".
- **A reaction's `coefficients`** map each reactant and product id to its number in the
  equation. The validator checks them against the equation.
- **Anything whose amount is not known counts as plenty.** A rule with no `coefficients` behaves
  exactly as before.

**Indicators and unknowns** (BUILD_PHASE_2.md stage 2.2.5, owner approved 2026-12-09).
- **`indicator.bands`** on a chemical makes it an indicator. Each band has a `colorName` and
  `colorHex`, and every band but the last has a `belowPH`, rising:
  ```json
  "indicator": { "bands": [
    { "belowPH": 8.3, "colorName": "colourless", "colorHex": "#EEF3F5" },
    { "belowPH": 10, "colorName": "pale pink", "colorHex": "#F6C1DD" },
    { "colorName": "pink", "colorHex": "#E0479E" } ] }
  ```
  - An indicator takes no part in reactions: the engine leaves it out when matching rules, and
    adding one does not change the vessel's pH.
  - Its colour comes only from the vessel's pH and these curated bands. No pH, no colour.
  - The notebook says when the colour changes; the bench draws it.
  - Curated with a source, `covers` set to `indicator`.
- **`unknownConcentrationM`** on an aqueous chemical is a curated list of molarities, in place
  of `concentrationM`. The engine picks one when the app opens and when a guided run starts.
  Nothing a student reads shows the molarity or the mmol until they have given their answer.
- **A guided step `{ "type": "enterResult", ... }`** asks for the student's calculated number.
  It names the `chemicalId` and `quantity` it is compared with, a `unit`, a `label` and a curated
  `tolerancePct`. Any positive number completes the step; the notebook says how close it was.

### `reactions.json`

```json
{
  "id": "rxn_neutralisation_hcl_naoh",
  "reactants": ["hcl_1m", "naoh_1m"],
  "conditions": { "requiresHeat": false, "minTempC": null, "catalyst": null },
  "products": ["nacl_aq", "water"],
  "equation": "HCl + NaOH → NaCl + H₂O",
  "type": "neutralisation",
  "effects": {
    "colorToHex": "#EEF3F5",
    "precipitate": null,
    "dissolves": null,
    "gas": null,
    "bubbles": false,
    "smoke": false,
    "tempDeltaC": 12,
    "resultPH": 7.0
  },
  "hazard": null,
  "molecularAnimation": "anim_neutralisation",
  "explanation": "H⁺ from the acid combines with OH⁻ from the base to form water. Na⁺ and Cl⁻ remain in solution as spectator ions.",
  "levels": ["matric", "fsc"],
  "source": "Punjab Textbook Board Chemistry 10, Ch. 5"
}
```

**Four notes on `effects`, because all four are easy to get wrong.**

`colorToHex` must be a colour some chemical record is actually named by. The
notebook reports colour changes in words, and it gets the words by looking that
hex up in `chemicals.json` — the rule's own products first, then anything else.
A hex nothing is named by leaves the notebook silent about the very change the
entry exists to show, so a test fails the build for it. "Colourless" is skipped
as an observation; it is true of most neutralisations and teaches nothing.

`dissolves` is the mirror image of `precipitate` — a short description of a
solid going into solution, used when that disappearance is the observation
worth recording. It is **curated, never inferred.** The engine could easily
notice that a solid reactant left no solid product and announce a dissolution,
and it would be wrong: sulfur burning in oxygen fits that description exactly,
and so does sodium skidding about on water. Whether a vanishing solid is worth
writing down is a judgement about the chemistry, so it belongs here.

`precipitate` describes whatever solid a reaction leaves — the UI draws them
all the same way — but in the notebook *precipitate* is a technical word: a
solid forming **out of a solution**. Molten sodium, copper on a cathode and
the residue left after heating are not precipitates, so the optional
`solidKind` picks the notebook's opening words: `precipitate` (the default
when it is absent), `deposit` (metal laid down on a surface — displacement,
a cathode, a silver mirror), `coating` (rust, tarnish, an oxide bloom),
`liquid` (a molten metal, condensing mercury), `smoke` (solid particles in
the air) or `solid` ("Left in the vessel:" — residues after heating,
polymers, ceramics, slags). Like `dissolves`, it is **curated, never
inferred**, and the validator rejects any other value.

`colourFades` records a colour **disappearing**, which "turned colourless"
cannot, because "colourless" is never written as a colour change. The
notebook writes "The colour faded: …" with it: the orange of bromine water
going with an alkene, the blue leaving copper sulfate as zinc takes the
copper out, iodine vanishing at a titration's end point. Curated, never
inferred: a coloured reactant giving a colourless result is not always the
point (bleach with acid fits that pattern, and its lesson is the chlorine).

**`tempDeltaC` has a fixed basis**, because the engine has no amounts and a
temperature rise means nothing without one (agreed during the
second-source audit, `batch.md` §10):

- **Two solutions:** equal volumes of the solutions as labelled.
- **A solid in water:** 10 g of the solid in 100 mL of water.
- **A gas into a solution:** enough gas to use up the solution's reagent.
- **A solid reacting with a solution** (a metal in acid, a metal displacing
  another): **deliberately left open.** Any fixed basis gives numbers that
  are only true for one amount of solid — magnesium using up all of a 1 M
  acid would warm it by about 56 °C, a small ribbon in excess acid by far
  less. These values stay as they are until stage 2.2, when the engine
  knows how much was added and can work them out.

Work the value out from standard enthalpies on that basis, and say in the
explanation when the number assumes something a student might not do.

### `sources` — the second-source audit

`source` says where a rule came from. The optional `sources` array records
references somebody **actually consulted** to check it (BUILD_PHASE_2.md
stage 2.1.1):

```json
"sources": [
  { "ref": "Jim Clark, chemguide — Reactions of the Group 2 elements with water",
    "url": "https://www.chemguide.co.uk/inorganic/group2/reacth2o.html",
    "checked": "2026-11-02",
    "covers": ["products", "precipitate", "gas"] }
]
```

`covers` says which parts of the rule that reference confirms, using fixed
words the validator knows. A web page carries its `url`. A printed book is
entered only by a person who had it open, with no `url` — a book citation
that nobody checked is exactly what this field exists to replace. Claude
cannot open printed books, so Claude adds web references only.

### Temperature conditions

`conditions.minTempC` and `conditions.maxTempC` are a floor and a ceiling, and
a rule may carry either or both. A rule with both describes a temperature
**window**, and the floor is reported first when a vessel is below it.

A maximum is not a stylistic mirror of a minimum — it exists because some
reactions are **stopped** by heat rather than started by it. Diazotisation is
the case that forced it: above about 5 °C the diazonium salt decomposes faster
than it forms, so the ice bath is not a refinement of the method, it *is* the
method. Modelling it any other way teaches a student the ice is optional.

The vessel's heat setting runs from **−1 to 3**: −1 is an ice bath, 0 is
nothing under it, 1–3 are burner levels. One value rather than two flags,
because a flask cannot stand in ice and over a flame at once, and a single
setting makes that impossible to express by accident. An ice bath is *not*
heating, so `requiresHeat` rules stay correctly blocked while one is in use.

### Gases on the move — `onlyWhenAbsent` and `bubbledThrough` (stage 2.3)

A gas a reaction gives off leaves by the vessel's mouth, a portion each tick of the app's clock.
From an open mouth it goes into the air. Down a delivery tube it goes into another vessel, where
reactions.json decides what it does. Behind a stopper with no tube it stays, and the sealed-vessel
hazard is raised (owner approved 2026-12-14, `docs/STAGE_2_3_DESIGN.md`). Two curated
conditions let a rule say what the limewater test needs:

- **`conditions.onlyWhenAbsent: [ids]`:** the rule does not run while any of these is in the
  vessel. Excess carbon dioxide dissolves calcium carbonate only once the calcium hydroxide is
  used up.
- **`conditions.bubbledThrough: true`:** the rule runs only on its gas arriving down a delivery
  tube. Carbon dioxide made in a flask of marble and acid bubbles away; it does not stay and
  dissolve the marble.

Both are curated with sources, never worked out.

**Gas jars and gas tests** (stage 2.3.3):
- **`collectedBy` and `notCollectedBy` on a gas** say whether a gas jar collects it over water,
  upside down (upward delivery) or upright (downward delivery). `notCollectedBy` gives, in words,
  what happens instead.
- **`src/data/gas-tests.json`** says what a lit splint, a glowing splint and damp litmus do with a
  gas, as tools that read and change nothing.
- **Both are curated with sources**, `covers` set to `collection` or to the test's name. They are
  never worked out from a density or a solubility. With no record, nothing is collected or read,
  and the lab says so.

### Separations — `crystallisesAs`, `solubilityCurve` and `solvent` (stage 2.4)

Filtering, boiling off, distilling and the separating funnel only **move** what is in a vessel;
they never make or destroy a substance (owner approved 2026-12-14, `docs/STAGE_2_4_DESIGN.md`).
Three curated fields say what moves:

- **`crystallisesAs`** on an aqueous chemical names the solid its water leaves behind. A
  solution without it is never boiled down, because its solute may leave with the steam
  (hydrochloric acid does).
- **`solubilityCurve`** on that solid: `[{ "tempC": 20, "g": 36.09 }, ...]`, in grams per 100 g of
  water, rising from 0 to 100 °C. More dissolved than the curve allows comes out as crystals, and
  crystals redissolve when there is room. Without a curve, crystals form only when the water has
  gone.
- **`solvent`** on a dissolving rule names the liquid it dissolves in. That liquid is not counted
  in `coefficients`: all of it becomes the solution's water, and the dissolved solid is counted.
- **Which liquid boils first** comes from `boilingPointC`. Two different liquids are distilled
  only when a `noReaction` rule with no `layers` says they mix, and the notebook then adds the
  sourced caveat from `separation.json`.
- **A separating funnel** parts only `layers` whose liquids look like themselves.

All of it is curated with sources (`covers` set to `crystallisesAs` or `solubilityCurve`), and
never worked out from a formula.

### Instrument precision — `equipment.json` (stage 2.5)

Each measuring instrument has a curated `division` (its finest mark) and `readTo` (what a
reading is recorded to), with sources whose `covers` is `precision`. For example, a burette is
marked in 0.1 mL and read to 0.05 mL. Owner approved 2026-12-14, `docs/STAGE_2_5_DESIGN.md`:

- **Readings carry no random variation.** A reading is the true value rounded to `readTo`.
  Every error a student meets comes from their own technique: parallax, running past the end
  point, or recording to the wrong precision.
- **The student reads a burette or cylinder and types the value.** The lab checks it against the
  truth and against the instrument's precision: "10.1" on a burette is recorded too coarsely,
  and "10.10" is right.
- **A guided `{ "type": "enterReading", "containerType": ... }` step** asks for such a reading.
- **Nothing gives a titration's answer away.** A vessel holding the hidden unknown, or anything
  made from it, shows only a rough volume ("about 50 mL") and no amounts. No notebook sentence
  states an amount from a reaction that used up the unknown or left it over.

### Mistakes and lab safety — technique hazards and traces (stage 2.6)

Owner approved 2026-12-14, `docs/STAGE_2_6_DESIGN.md`:

- **Technique hazards** (`technique-hazards.json`) are about *how* something was done, not
  *what* was mixed:
  - water added to concentrated acid;
  - heating a closed vessel;
  - liquid run over the brim;
  - a heated tube pointed at someone;
  - too big a piece of sodium or potassium in water.

  Each has a warning, the right method, `protectedBy` and sources (`covers` set to `hazard`). A
  check only looks; the chemistry stays exactly what reactions.json says.
- **An emptied, unrinsed vessel keeps a trace** (`contamination.json`, estimates). The trace
  joins the vessel only when a real reaction rule uses it, and never makes a "not available
  yet". A water rinse dilutes the next solution, and the notebook says so for a burette or
  cylinder. Rinsing with the reagent leaves only that reagent.
- **The safety check** (`safety-check.json`): goggles, coat and hair, with what each protects
  against. `protectsAgainst` maps every hazard `type` to the kit that protects against it, or
  to a note when none does. The validator fails a hazard type with no entry.
- **Undo is in Free Lab only.** Guided mode, and so stage 2.9's exam, cannot take a step back.

### The practical exam and the viva — `observe` and `viva` on an experiment (stage 2.9)

Owner approved 2026-12-15, `docs/STAGE_2_9_DESIGN.md`:

- **The exam is marked out of 30, a pass at 10.** Procedure 12, observations 9, calculation 9
  (with no calculation, 15 and 15). `src/core/exam.js` does the marking; it only reads.
- **`observe` on a `recordObservation` step** names what the student should have seen:
  `{ "reaction": id }` or `{ "chemical": id }`. In an exam the student picks it from statements
  the notebook really writes for other reactions. Curated, never guessed: a step without
  `observe` is recorded but not marked.
- **During an exam the notebook holds back what was seen** until the student hands in.
- **`viva` on an experiment** is a list of multiple-choice questions:
  `{ question, choices, answer, explanation, sources, notebookChecked }`. `answer` is the text of
  the right choice, each source has `covers: ["viva"]`, and `notebookChecked` stays false until
  a person has checked the question against the printed practical notebook. Shown after the
  result, never scored.

### Electrolysis (variant)

`conditions.requiresElectricity` gates a rule on the power supply being
switched on, exactly the way `requiresHeat` gates one on the burner. It is a
condition in its own right and **not** a catalyst: a catalyst speeds up a
reaction that would happen anyway, while a current *drives* one that
otherwise will not go at all.

A rule may carry both. Molten sodium chloride needs `minTempC: 801` **and**
`requiresElectricity: true`, so a cold vessel is told to melt the salt first
and only then asked for the current.

Every electrolysis rule must also carry an `electrodes` block. Which ion
travels to which electrode is curated chemistry that lives here — the UI
reads it to draw the ions drifting across the vessel, and never works it out
for itself.

```json
{
  "id": "rxn_electrolysis_brine",
  "reactants": ["nacl_1m"],
  "conditions": { "requiresHeat": false, "minTempC": null, "catalyst": null, "requiresElectricity": true },
  "products": ["naoh_aq", "h2_g", "cl2_g"],
  "equation": "2NaCl + 2H₂O → 2NaOH + H₂ + Cl₂",
  "type": "electrolysis",
  "electrodes": {
    "cathode": {
      "sign": "negative",
      "attracts": "H⁺",
      "attractsName": "hydrogen ions from the water",
      "halfEquation": "2H⁺ + 2e⁻ → H₂",
      "product": "h2_g",
      "observation": "Hydrogen, not sodium — the water is discharged in preference to the more reactive metal."
    },
    "anode": {
      "sign": "positive",
      "attracts": "Cl⁻",
      "attractsName": "chloride ions",
      "halfEquation": "2Cl⁻ → Cl₂ + 2e⁻",
      "product": "cl2_g",
      "observation": "Choking pale green chlorine, which bleaches damp litmus paper."
    }
  }
}
```

Each side's `product` must be one the rule actually makes — there is a test
for that, and for both signs being the right way round.

### Hazardous reaction (variant)

```json
{
  "id": "rxn_hazard_bleach_ammonia",
  "reactants": ["bleach", "ammonia_solution"],
  "products": ["chloramine_vapour"],
  "equation": "NaOCl + NH₃ → NH₂Cl + NaOH",
  "hazard": {
    "severity": "high",
    "type": "toxic_gas",
    "title": "Toxic gas released",
    "warning": "This combination releases chloramine vapour, which is toxic to inhale. In a real laboratory this must never be done outside a fume hood.",
    "visualEffect": "toxic_cloud",
    "whatToDoInstead": "Never mix chlorine bleach with ammonia-based cleaners. Ventilate and evacuate if it happens accidentally."
  },
  "levels": ["matric", "fsc", "bs"]
}
```

Hazard entries exist to **teach students what not to do**. They present the danger and the
correct response — never quantities, procedures, or anything that would help someone cause harm.

### Explicit "nothing happens"

```json
{
  "id": "rxn_none_nacl_kno3",
  "reactants": ["nacl_aq", "kno3_aq"],
  "noReaction": true,
  "explanation": "Both salts stay fully dissolved as ions. No precipitate forms because all possible products are soluble.",
  "levels": ["matric", "fsc"]
}
```

### Liquids that do not mix — `layers` on a rule

Some liquids sit one on top of the other instead of mixing. The optional
`layers` list on a rule says which liquids form separate layers, and the
bench draws them that way (BUILD_UI.md UI.3.6, owner approved 2026-11-19):

```json
"layers": [
  { "liquid": "c6h6_l", "looksLike": "br2_aq" },
  { "liquid": "br2_aq", "looksLike": "water_distilled" }
]
```

- **`liquid`** is the substance forming the layer. It must be one of the
  rule's reactants or products.
- **`looksLike`** names the chemical whose curated colour, colour name and
  clarity the layer shows, when a solute has moved between layers.
  Bromine leaves the water for the benzene, so the benzene layer is orange
  and the water layer colourless. Without `looksLike`, a layer looks like
  its own liquid.

Which layer is on top comes from the curated `density` of each liquid,
not from the order of the list. It is **curated, never inferred**:
"insoluble in water" in a `solubility` field is not enough, because two
liquids that are each insoluble in water can mix perfectly well with each
other. The validator checks every name and density.

### Flame tests — `flame-tests.json`, and `flameElements` on a chemical

A flame test is **a tool, not a reaction.** It reads what is in a vessel and
reports a colour; it does not change anything, which is exactly §7's rule for
tools. So it lives in `tools.js` beside the pH paper, not in `reactions.json`.

Two curated pieces, because the tool is forbidden from working anything out
for itself:

```json
// flame-tests.json — what each element does to a flame
"sodium": {
  "element": "sodium", "symbol": "Na",
  "colorName": "golden yellow", "colorHex": "#F4B41A",
  "note": "Intense, persistent, and the reason flame tests need care...",
  "source": "Vogel's Textbook of Qualitative Inorganic Analysis, 5th ed."
}

// chemicals.json — which of those an individual substance contains
"flameElements": ["sodium"]
```

`flameElements` is an array because some substances carry two — soda-lime
glass is sodium *and* calcium, Fehling's is copper *and* sodium.

It would be very easy to read `"NaCl"` and deduce sodium. **The tool must
never do this.** Guessing from a formula is inventing chemistry (§6.1), and
it would go wrong the moment a formula was written unusually. No
`flameElements`, no reading — the same contract as `conductivity`.

Absence of a reading is a real result and is worded as one: most cations
colour no flame at all, so the tool says the flame stayed blue and states
plainly that this only rules out the seven elements it knows.

Sodium is reported as **masking** other cations rather than silently winning.
That is the whole reason cobalt-blue glass exists, and hiding it would remove
the lesson.

### `experiments.json` (guided mode)

```json
{
  "id": "exp_acid_base_titration",
  "title": "Acid–base titration",
  "level": "fsc",
  "objective": "Determine the concentration of an unknown NaOH solution using standard HCl.",
  "apparatus": ["burette", "conical_flask", "pipette", "stand"],
  "reagents": ["hcl_0_1m", "naoh_unknown", "phenolphthalein"],
  "steps": [
    {
      "n": 1,
      "instruction": "Rinse the burette with the standard HCl solution.",
      "requiredAction": { "type": "rinse", "target": "burette", "with": "hcl_0_1m" },
      "hint": "Rinsing prevents dilution of the titrant by leftover water.",
      "onWrongAction": "Rinse the burette with the acid you will fill it with, not with water."
    }
  ],
  "expectedResult": { "endpointPH": 8.2, "indicatorColour": "faint pink" },
  "theory": "..."
}
```

---

## 6. Scientific accuracy policy — highest priority rule

This app will be used to teach. A confidently wrong result is worse than no result.

1. **The engine never invents chemistry.** Outcomes come only from `reactions.json`.
2. **Three distinct outcomes** when the student mixes things — never blur them:
   - A matching rule exists → run it.
   - A rule exists with `noReaction: true` → *"No observable change."* (This is real chemistry
     and should be taught.)
   - **No rule exists at all** → *"This combination isn't available in this version of the lab
     yet."* Never guess, never approximate, never produce a plausible-looking fake result.
3. **Log unknown pairs** to a local file. That log is the content roadmap — it tells you exactly
   what students are trying to do that the app can't yet handle.
4. **Every reaction entry carries a `source` field.** No entry ships without one.
5. **Do not let a fast/cheap model bulk-generate chemistry data unreviewed.** Content must be
   authored carefully and checked against a textbook or reference. See `BUILD_PROMPTS.md` §Model
   choice.
6. **pH and temperature values are curated, not computed.** A simplified simulation that outputs
   a wrong pH to two decimal places is worse than one that outputs a correct approximate value.

---

## 7. Engine behaviour rules

- **Reactant matching is set-based and order-independent.** Sort reactant IDs before lookup, so
  `[A, B]` and `[B, A]` resolve identically.
- **Cascading reactions:** after a reaction resolves, re-check the container for further possible
  reactions. Hard-cap the loop (e.g. 10 iterations) to prevent infinite cycles.
- **Containers hold a set of species with amounts**, not a single "current liquid". Volume,
  temperature, and pH are properties of the container.
- **A `noReaction` rule only decides when it accounts for everything in the vessel**
  (owner approved 2026-11-22, Phase 10.3). "NaCl and KI do nothing" says nothing about lead(II)
  nitrate in the same beaker. Otherwise a real reaction among the substances runs, and if
  nothing explains the rest it is the third outcome, "not available yet", and is logged.
  `tests/engine-three-substances.test.js` sweeps every three-substance case.
- **Conditions gate reactions.** A rule requiring heat must not fire at room temperature.
- **Tools read state, never modify it.** Dipping pH paper is a read operation.
- **Every action produces a notebook entry** in plain English, automatically.

---

## 8. Build phases

Build **one phase at a time**. Do not start the next phase until the current one runs and the
owner has confirmed it. Each phase must leave the app in a working state.

| Phase | Deliverable | Done when |
|---|---|---|
| **0** | Electron shell + `electron-builder` producing a working `.exe` | A near-empty window installs and opens from the `.exe` on a second PC |
| **1** | Data schemas + 10 chemicals + 5 reactions + engine core, headless | Unit tests pass; mixing resolves correctly with no UI at all |
| **2** | Containers, actions (add/pour/heat/stir), notebook logging | Actions work and log correctly, still via tests/console |
| **3** | Placeholder UI — deliberately plain | Student can drag a reagent into a beaker and see a result on screen |
| **4** | Measurement tools: pH paper, thermometer, litmus, conductivity | Dipping a tool shows a correct reading and logs it |
| **5** | Effects layer: colour transitions, bubbles, precipitate, smoke, hazard visuals | Reactions look convincing at 30+ fps on integrated graphics |
| **6** | Molecular view: 2D structure images first, 3D ball-and-stick after | Student can view structure and a reaction animation for a formed product |
| **7** | Guided mode: experiment runner, step validation, hints | Two full experiments (titration + one precipitation) run end to end |
| **8** | Content scale-up by level (Matric → FSc → BS) | Content added purely as JSON, zero engine changes needed |

> **Phase 8 note — five approved engine changes.** Content has otherwise gone
> in as pure JSON with `src/core/` untouched, exactly as the criterion asks.
> Five exceptions were approved by the project owner, and all five share a
> shape: the data could not express something true, and faking it would have
> taught something false.
>
> 1. **`conditions.requiresElectricity`.** The engine gated reactions on heat,
>    temperature and catalyst only, so electrolysis had no honest expression.
>    Modelling a current as a catalyst would have taught wrong chemistry — a
>    catalyst speeds up a reaction that would happen anyway, a current drives
>    one that otherwise will not go at all. See §5's electrolysis variant.
>
> 2. **Colour in the notebook.** `describeEffects` reported precipitates,
>    gases, smoke and temperature and never colour, so any reaction whose only
>    observable was a colour change was written up as *"there was no visible
>    change"* — the opposite of the truth for the blood-red thiocyanate test,
>    the blue-black starch test and the violet biuret test. The colour name is
>    looked up in curated data and never invented.
>
> 3. **`effects.dissolves`.** The mirror image of `precipitate`, and missing
>    for the same reason: a solid visibly going into solution had no field to
>    record it, so hot water separating lead chloride from silver chloride
>    also read as *"no visible change"*. Curated, never inferred — see §5.
>
> 4. **`conditions.maxTempC`, and the ice bath that makes it reachable.** The
>    engine could say a reaction needed heat and never that heat would stop
>    one. Diazotisation needs 0–5 °C because above that the product decomposes
>    faster than it forms; leaving the condition out would have taught that
>    the ice bath is a nicety. The vessel's heat setting therefore extends to
>    −1, an ice bath — see §5. It is still one setting, so ice and flame
>    cannot both be on.
>
> 5. **The flame test wire, in `tools.js`.** Group V ends with calcium,
>    strontium and barium as three white carbonates that no solution test
>    separates — the scheme genuinely cannot finish without a flame test.
>    It went in as a **tool rather than a reaction**, because it reads a
>    sample and changes nothing, which is §7's definition of a tool. Adding
>    it as reactions would have been the wrong shape: a "reaction" that
>    consumes nothing and produces nothing. Colours are curated in
>    `flame-tests.json` and membership in `flameElements` per chemical; the
>    tool never reads a cation off a formula. See §5.
>
> Each is a one-time capability addition. Content written after each one is
> pure JSON again.
| **9** | Real UI — built by Claude Code as the UI realism track in `BUILD_UI.md` (owner's decision, 2026-11-10; replaces the Claude Design plan) | Visual redesign required no changes inside `src/core/`; the bench never disagrees with the notebook. One owner-approved exception (2026-11-20, BUILD_UI.md UI.4.5): `setHeat` can be told what is under the vessel - a burner, an ice bath, a water bath - for the notebook sentence only; nothing about the chemistry changed. Phase 2 stage 2.2.5 (owner approved 2026-12-09) added indicators and hidden unknowns to `src/core/` for the titration; stage 2.3 (owner approved 2026-12-14) added gases that leave a vessel by its mouth (`gas-transfer.js`); stage 2.4 (owner approved 2026-12-14) added separations that only move substances (`separation.js`); stage 2.5 (owner approved 2026-12-14) added instrument precision and checked readings (`precision.js`), with no random variation; stage 2.6 (owner approved 2026-12-14) added traces in unrinsed glassware (`contamination.js`) and technique hazards (`technique.js`); stage 2.9 (owner approved 2026-12-15) added the practical exam's marking (`exam.js`) and a read-only `engine.observationFor`; see §5 |
| **10** | Packaging, installer polish, testing on target hardware | Installs and runs on a real 8 GB / i5 5th gen lab PC |

### Phase 2 (v2.0.0) decisions

Phase 2 is planned in `BUILD_PHASE_2.md`, and its decisions log is copied here (stage 2.10.4).
Each was approved by the owner on the date shown; the design notes in `docs/` give the detail.

| Stage | Decision | Date |
|---|---|---|
| 2.1.5 | The teacher review became a self-review against web pages actually opened; the review pack stays ready for a teacher | 2026-11-10 |
| 2.1.5 | Six wordings changed where opened pages disagreed: soap scum white, iron(III) hydroxide orange-brown, carbon dioxide dangerous where it builds up, the azo dye not a direct dye, ammonia in the nickel test, boiling does not remove permanent hardness | 2026-12-15 |
| 2.2 | Amounts: `concentrationM`, `acidBase` and `coefficients`; the pH of a strong acid or base left in excess is worked out from moles, every other pH stays curated (`docs/STAGE_2_2_SCHEMA.md`) | 2026-11-22 |
| 2.2.5 | Indicators colour by pH through curated bands; a titration's unknown is hidden until the student answers | 2026-12-09 |
| 2.3 | Gases leave by the vessel's mouth: into the air, down a delivery tube, or held behind a stopper with the sealed-vessel hazard (`docs/STAGE_2_3_DESIGN.md`) | 2026-12-14 |
| 2.4 | Separations only move what is in a vessel: filter, boil down, crystallise, distil, separating funnel (`docs/STAGE_2_4_DESIGN.md`) | 2026-12-14 |
| 2.5 | No random variation in readings; the student reads a burette or cylinder and types it, checked against the instrument's precision (`docs/STAGE_2_5_DESIGN.md`) | 2026-12-14 |
| 2.6 | Technique hazards, traces in unrinsed glassware, the safety check, and undo in Free Lab only (`docs/STAGE_2_6_DESIGN.md`) | 2026-12-14 |
| 2.7 | Realistic effects became the UI realism track (`BUILD_UI.md`); sound is synthesised in the app and off by default | 2026-11-10, 2026-11-21 |
| 2.9 | The practical exam out of 30 (pass 10), observations picked from curated statements, the notebook held back until hand-in; viva questions not scored; lock steps means the teacher moves the class on (`docs/STAGE_2_9_DESIGN.md`) | 2026-12-15 |

**Still the owner's, before v2 is called finished:** the hardware test and student sessions
(2.10.1, 2.10.2), acting on what they find (2.10.3), and checking the viva questions and the
unsettled audit questions (`batch.md` §14) against the printed textbook and practical notebook.

---

## 9. Working conventions for Claude Code

- **Stop and confirm at each phase boundary.** Do not sprint ahead into later phases.
- **Do not refactor across the engine/UI boundary** without flagging it first.
- **Prefer many small files** over few large ones — easier for a non-developer to describe
  problems ("the pH paper file") and easier to review.
- **Comment for a non-developer.** Explain *why* in plain English at the top of each module.
- **When something is ambiguous, ask** rather than assuming — especially for chemistry content.
- **Never add a dependency** without stating what it is, why it's needed, and its install size.
- **Test the `.exe` build early and often**, not once at the end.
- **What students read is frozen by the golden tests.** `tests/golden/notebook-sentences.json`
  holds the approved notebook sentence for every reaction, and `npm test` fails on any change.
  When a change to a sentence is intended, read the differences the test prints, run
  `npm run golden:update`, and commit the updated golden file in the same commit as the change.
  Never run the update just to make a failing test pass without reading what moved.
- **Performance budget:** no CSS `filter: blur()`, no large box-shadows, no WebGL in the main
  bench view. Animate `transform` and `opacity` only.

---

## 10. Out of scope (do not build)

- Photorealistic 3D or a first-person lab environment
- Real-time fluid dynamics or physics-based liquid simulation
- A general-purpose chemistry solver that predicts arbitrary reactions from first principles
- Multiplayer, cloud sync, accounts, analytics, licensing/DRM
- Spectroscopy/instrumental analysis simulation (NMR, HPLC) — reconsider after Phase 8
- Multi-language UI — reconsider after v1 ships
