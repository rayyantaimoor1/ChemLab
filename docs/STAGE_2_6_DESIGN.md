# Stage 2.6 — Mistakes and lab safety: design

Owner approved 2026-12-14, choosing the recommended option each time:

1. **Technique hazards are approved.** These are curated rules about *how* something was done
   (order of addition, heating a closed vessel, overfilling, where a tube points, too big a piece
   of metal), not *what* was mixed. They use the same alert as a hazard reaction: the danger and
   the right way, never a recipe for harm.
2. **An unrinsed vessel keeps a small real trace** of what it held. That is about 1 mL in a
   beaker or flask and 0.1 mL in a test tube, marked as an estimate because no source gives it.
   - The trace reacts with the next reagent only through reactions.json, and the notebook says
     the vessel was not rinsed.
   - Rinsing with water leaves a trace of water, which dilutes a solution added next (a
     burette's acid).
   - Rinsing with the reagent leaves only that reagent.
3. **Reactive metal: too big a piece is the hazard,** not a large amount of water. A large trough
   of water is the safe way. Sources give a pea-sized piece (about ¼ inch across) as the most to
   use, so `maxPieceG` is worked out from that size and the metal's density.
4. **A heated test tube's mouth is the student's choice.** A tube held in the flame offers
   "Mouth away from everyone" (the default) and "Mouth towards the person beside you". Heating it
   while it points at someone raises the hazard.

## What is curated

**`src/data/technique-hazards.json`** has one entry per hazard. Each entry has `severity`,
`type`, `title`, `warning`, `whatToDoInstead`, `protectedBy` (items from the safety check) and
`sources` (`covers` set to `hazard`), plus what sets it off:

| id | set off by | sources (opened 2026-12-14) |
|---|---|---|
| `water_into_concentrated_acid` | water added to a vessel holding a concentrated acid named in `into` | Illinois Division of Research Safety, Mineral Acids |
| `heating_closed_vessel` | heat under a vessel closed by a stopper with no tube or condenser | Cornell EHS, General Equipment Set Up; USC EHS, burner safety |
| `spill` | a liquid running over the rim of a vessel | Illinois DRS, Mineral Acids (clean spills at once); Geylang Methodist School, science laboratory rules (report spills) |
| `tube_pointed_at_someone` | heat under a test tube whose mouth points at the person beside you | USC EHS; University of Wisconsin, heating a test tube |
| `piece_too_big` | more than `maxPieceG` of a metal named in `metals` added to water | LibreTexts UC Davis demos, Reactivity of Alkali Metals; University of Colorado, demo X818 |

No page that could be opened says "do not fill a vessel past its brim". The spill hazard
therefore teaches what the pages do say: report a spill to the teacher, and clean it up at once.

**`src/data/safety-check.json`** lists the three things the student ticks before Free Lab:
goggles, a lab coat, and long hair tied back. Each has what it protects against, with sources
(Carolina, Lab safety dos and don'ts; UFT, lab safety rules for students).
`protectsAgainst` maps each reaction hazard `type` to the items that protect against it. A
hazard alert then says what in the student's kit protects against this one. A toxic gas is
protected against by none of the three, and the alert says so: it needs a fume hood.

**`src/data/contamination.json`** gives the trace each kind of vessel keeps when it is emptied
without rinsing. Every value is marked `estimate: true`.

## Engine (src/core/)

- **`contamination.js` (new, pure):**
  - `traceFor(contents, traceMl)`: the liquid share that clings to the glass;
  - `traceMlFor(type)`.
- **`technique.js` (new, pure):** the hazard checks. Each one takes what was done and the vessel,
  and returns a curated hazard or null. None of them changes anything.
- **`actions.js`:**
  - `emptyVessel(id, { rinse })`. `rinse` is null (emptied, not rinsed), `'water'`, or a
    reagent id. It records a pending trace and writes the notebook sentence.
  - When something is added or poured into a vessel with a pending trace:
    - a water trace dilutes the first solution added (its moles stay the same, its volume
      grows);
    - a trace of the same reagent simply joins it;
    - any other trace joins the vessel only if a real reaction rule uses it. Then it reacts,
      and the notebook says the vessel was not rinsed. A trace that no rule uses stays where it
      is. It is never mixed in to give "not available yet": a lab that does not know what a few
      drops do says nothing about them.
  - `pointMouth(id, towardsSomeone)` records where a held tube points.
  - The technique checks run in `addChemical`, `pour`, `setHeat`, `fitStopper` and
    `pointMouth`, and return `hazard`, as the sealed-vessel pressure hazard already does.
- **`container.js`:** `dilute(speciesId, ml)` adds water's volume to a solution and keeps its
  moles.

## Bench (src/ui/)

- **The vessel's controls:**
  - **Empty** drains the vessel and leaves the trace.
  - **Rinse** opens a short list: distilled water first, then the solutions on the shelf.
- **A held test tube** gets a "Mouth: away / towards the person beside you" control.
- **The amount panel** offers "A small piece" for the metals named in `piece_too_big`, at the
  largest safe size. The shelf's smallest step is otherwise 1 g, which no safe piece of sodium
  is.
- **The safety check** appears when the app opens, unless a teacher has turned it off. That
  choice is remembered on this PC. The student ticks goggles, coat and hair, then begins. A
  hazard alert then adds a line naming what protects against it.
- **Undo** is in Free Lab only. It puts the bench back as it was before the last action, and the
  notebook records the undo rather than losing the action: a notebook is a record. Guided mode
  has no undo, because a real practical cannot be taken back. Stage 2.9's exam mode relies on
  this.

## What is not done

- Pouring a vessel empty leaves no trace; only **Empty** does. Pouring every last drop is rare,
  and modelling it would put a trace into every titration flask.
- The tube's two directions are words, not drawn people: the bench has no people on it.
