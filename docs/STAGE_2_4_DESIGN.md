# Stage 2.4 — Separation techniques: design

Status: **approved by the owner, 2026-12-14.** Each of the four questions in section 6 was
answered with the recommended choice:
1. The separation family is approved as described, with a damp residue that washing cleans.
2. Any open vessel at its boiling point loses water by the clock.
3. Proper crystallisation, from curated solubility numbers.
4. In distillation the lower-boiling liquid comes over, with a sourced caveat.

## 1. The rule every separation keeps

A separation **moves** what is already in a vessel. It never makes or destroys a substance, and it
never runs a reaction. Every millimole and every millilitre that leaves one vessel arrives in
another, or (for water boiled off) is written down as gone into the air. What goes where is decided
only by curated data: a substance's `state`, its `boilingPointC`, a rule's `layers`, and one new
field (section 4).

The code goes in a new file, `src/core/separation.js`, beside `gas-transfer.js`, with four actions
in `actions.js`. Each writes one plain sentence to the notebook, like every other action.

## 2. The four techniques

### Filtration — `filter(fromId, toId)`
- **Through the paper:** everything in solution or liquid (`state` aqueous or liquid). It goes into
  the vessel under the funnel as the **filtrate**.
- **Left on the paper:** every solid (`state` solid), as the **residue**. The funnel and paper
  become a place on the bench that holds it.
- **The paper stays damp.** Real filter paper holds some of the solution, so the residue keeps a
  little of the filtrate, 0.5 mL. The notebook says the residue is "damp with the filtrate (it
  contains potassium nitrate)". This is what makes **washing** mean something.
- **Washing:** pouring distilled water through the residue takes the damp filtrate with it. Each
  wash leaves a tenth of what was there. After about three washes the notebook calls the residue
  clean. This gives the stage's check: lead iodide made, filtered, washed, and a clean yellow
  residue.
- **Nothing to filter out:** with no solid in the vessel, the notebook says so and nothing moves.

### Evaporation
- **How it happens:** an open vessel at its liquid's boiling point loses water a portion at a
  time, by the same app clock that heats it. This is the curated boiling point from UI.4, and a
  stoppered vessel loses nothing. (Question 2 is about this.)
- **What stays:** what was dissolved. When the water has all gone, each dissolved substance is
  left as its curated solid (`crystallisesAs`, section 4).
- **No curated solid:** a solution that has none is **not** evaporated to dryness. The notebook
  says "what is left when this solution dries is not available in this version of the lab yet".
  This matters because some solutes are volatile: hydrochloric acid and ammonia solution do not
  leave a solid at all, and the app must not pretend they do.
- **Crystals** are question 3.

### Simple distillation — `distil(fromId, toId)`
- **The apparatus:** a flask on a burner, a condenser, and a receiver. It runs on the clock, like
  evaporation, but what boils off is collected in the receiver.
- **What comes over:** the liquid with the lowest curated boiling point. The thermometer in the
  still head reads that boiling point while it comes over.
- **Salty water:** pure water comes over, and the salt stays in the flask (by `crystallisesAs`).
  This is the classic "distilled water from sea water".
- **Two liquids that mix**, such as ethanol and water, are question 4.

### Separating funnel — `runOff(funnelId, toId, ml)`
- **Which liquids:** only liquids a rule's curated `layers` says do not mix. Benzene on water and
  tetrachloromethane under water are already in reactions.json.
- **Which comes out first:** the lower layer, by curated `density`, the way a tap at the bottom
  works.
- **Taking it a little at a time:** the student opens the tap a millilitre at a time and stops at
  the boundary. If they run off too much, some of the upper layer goes too, as it would.

## 3. What a student sees (stage 2.4.3)

- **Filtration:** a funnel with folded filter paper, which can be stood in a conical flask or a
  beaker. Drops fall into the filtrate, and the residue is drawn on the paper in its curated colour
  and texture.
- **Evaporation:** an evaporating dish on a gauze over a burner. The level falls, and crystals form
  at the rim as it nears dryness.
- **Distillation:** a condenser with a receiving flask, a thermometer in the still head, and drops
  falling into the receiver.
- **Separating funnel:** a funnel in a ring on a retort stand, with two layers and a tap.

## 4. New curated data (stage 2.4.1)

- **`crystallisesAs`** on an aqueous chemical names the solid that is left when its water has gone.
  - For example, `nacl_1m` → `nacl_s`, and `cuso4_0_5m` → `cuso4_5h2o_s` (blue hydrated crystals).
  - It comes with a source, `covers` set to `crystallisesAs`.
  - No field means it is not evaporated to dryness (section 2).
- **Solubility as a number** — only if the owner chooses proper crystallisation (question 3):
  `solubilityG100mL` at 20 °C, and where a source gives it, at a higher temperature.
- **Boiling points** are already on every liquid (UI.4), and `layers` and `density` already exist.

BUILD_PHASE_2.md also asks for "soluble in water: yes / no / slightly". Nothing in the design needs
that field: whether a solid dissolves is already curated as rules ("salt + water → salt solution",
"sand + water → no reaction"). That is better, because it also says what the solution is. I would
leave it out unless the owner wants it.

## 5. Guided experiments (stage 2.4.4)

- **Separating sand and salt:** dissolve, filter, then evaporate the filtrate.
- **Preparing copper sulfate crystals:** copper(II) oxide and warm dilute sulfuric acid, filter off
  the excess oxide, concentrate the solution, and crystallise it. This needs a rule for CuO + H₂SO₄,
  which is checked first.
- **Distilling an ethanol–water mixture.**

## 6. Owner questions

1. **Approve** the separation family as described: moves only, never creates; filtration with a
   damp residue that washing cleans; evaporation; simple distillation; separating funnel.
2. **Evaporation:** any open vessel at its boiling point slowly loses water by the clock
   (realistic, and it means a beaker can boil dry) — or only an explicit "Evaporate" in an
   evaporating dish.
3. **Crystals:**
   - **(a)** Evaporate to dryness only. Simple, and needs only `crystallisesAs`.
   - **(b)** Proper crystallisation. Curated solubility numbers mean a hot, concentrated solution
     grows crystals as it cools, the way the copper sulfate practical is really done. It needs
     sourced numbers for the handful of salts the experiments use.
4. **Ethanol and water:**
   - **(a)** The lower-boiling liquid comes over, and the notebook adds a sourced caveat: simple
     distillation gives a distillate rich in it, not pure.
   - **(b)** Curated fractions for each pair: what the distillate really holds.
