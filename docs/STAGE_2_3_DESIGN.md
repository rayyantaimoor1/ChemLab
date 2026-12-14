# Stage 2.3 — Gases that travel: the design

BUILD_PHASE_2.md stage 2.3.1. Written 2026-12-09.

**Approved by the owner, 2026-12-14**, with all four recommended choices:
1. Gases leave through an open mouth, a delivery tube or into a gas jar; a stoppered vessel with
   no outlet raises a pressure hazard. The engine changes in §8 are approved.
2. Gas arrives a portion at a time, at the pace of the rule's `gasRate` (§2).
3. Gas jars use curated collection methods, `collectedBy` on each gas (§4).
4. A gas bubbled into a liquid no rule covers is "not available yet" and logged; sourced
   `noReaction` rules cover the common teaching pairs (§3).

## The problem

Today a gas a reaction makes stays in its vessel forever, as one more substance in the list.
So the only way to test carbon dioxide with limewater is to tip the limewater into the acid and
marble. That is exactly what a student must never do. In the real practical the gas leaves the
flask through a delivery tube and bubbles through limewater in a separate tube.

## What stays the same

- **What a gas does still comes only from `reactions.json`.** Carbon dioxide turns limewater
  milky because a rule says so. Moving a gas never invents a reaction.
- **Amounts are kept exactly.** Every millimole of gas a reaction makes ends up somewhere you can
  name: still in the flask, in the receiving tube, in a gas jar, or out into the room.
- **The engine still has no clock.** The app's existing clock (the one that runs the burner)
  sets the pace. The engine is only ever told "pass this much gas from here to there".

## 1. Where a gas is in a vessel

A gas a reaction makes goes into the space above the liquid, the **headspace**. It is the same
counted substance it is now, held with its millimoles. It stays there only while it has nowhere
to go. That depends on the vessel's **mouth**, which is one of three things:

| Mouth | What happens to the gas |
|---|---|
| **Open** (as now) | It drifts out into the room, a portion at a time. |
| **Stoppered, with a delivery tube** to another vessel | It goes down the tube, a portion at a time. |
| **Stoppered, no outlet** | It stays, and the pressure builds. This raises a hazard (§5). |

A gas that dissolves or reacts with the liquid it is made in does so only if a rule says so, as
now. Carbon dioxide in water making a weak acid is already a rule.

## 2. The pace: a portion at a time

The engine makes the gas all at once, as it makes everything. The gas then **leaves the
headspace in portions**, one each tick of the app's clock.

- The size of a portion follows the rule's curated `gasRate`: slow, steady or vigorous.
- **A gas whose amount is not known counts as plenty**, as everywhere else since stage 2.2. It
  keeps coming for as long as the student watches, and whatever it meets reacts as if it were in
  excess. The rules the three textbook tests use will be given amounts so this does not happen
  there. Hydrogen peroxide with manganese(IV) oxide needs a concentration for the peroxide first.
- This is a display pace, not chemistry: it never changes how much gas there is, only how
  quickly the student sees it arrive.
- **Why it matters:** with a portion at a time, limewater goes **milky first and clears later**
  as more carbon dioxide arrives, as it really does. If the whole amount arrived at once, the
  student would see only the end state, and the milky stage, the test itself, would never show.

## 3. The delivery tube: into another vessel

The student drags a delivery tube from one vessel's mouth to another vessel. That stoppers the
first one and dips the tube's end into the second.

- Each portion is added to the receiving vessel as a counted substance.
- Then the receiving vessel is checked for reactions in the usual way, with the three outcomes
  of CLAUDE.md §6.2:
  - **A rule exists:** it runs. Carbon dioxide into limewater gives white calcium carbonate.
  - **A `noReaction` rule exists:** the gas bubbles through and out, "No observable change".
  - **No rule at all:** "This combination isn't available in this version of the lab yet", and
    the pair is logged, as for any other unknown mix. The gas still bubbles through and out.
- A gas that does not react bubbles up through the liquid and leaves through the receiver's
  open mouth.

### Excess carbon dioxide clears the limewater

This needs one new rule, with its sources, and amounts on the old one:

- **New:** calcium carbonate + carbon dioxide + water → calcium hydrogencarbonate solution
  (CaCO₃ + CO₂ + H₂O → Ca(HCO₃)₂). The solution `cahco3_aq` already exists, for hard water.
- **Coefficients** on the limewater rule, Ca(OH)₂ + CO₂ → CaCO₃ + H₂O.
- **A concentration for limewater.** It is a saturated solution, about 0.02 M. That needs a
  source that gives the solubility of calcium hydroxide.

With those, the first carbon dioxide uses up the calcium hydroxide and the limewater goes milky.
The carbon dioxide after that dissolves the calcium carbonate again, and it clears.

## 4. The gas jar: collecting a gas

A gas jar collects the gas instead of bubbling it through a liquid. A textbook shows three ways,
and which is right depends on the gas:

| Method | Right for | Why |
|---|---|---|
| **Over water** (jar upside down in a trough of water) | hydrogen, oxygen, nitrogen | they hardly dissolve in water |
| **Upward delivery** (jar upside down, tube up into it) | hydrogen, ammonia | lighter than air |
| **Downward delivery** (jar upright, tube down into it) | carbon dioxide, chlorine, hydrogen chloride | heavier than air |

The proposal is a curated field on each gas, `collectedBy`, listing the right methods, with a
source. Collecting by a wrong method says so plainly. Ammonia over water dissolves in the water
and the jar stays empty of it; a light gas by downward delivery escapes past the jar. The
student sees why the textbook picks each method.

A full gas jar can be covered, lifted out and tested. It holds a counted amount of the gas.

## 5. A stoppered vessel with no outlet

Making a gas in a stoppered vessel with no tube raises a hazard alert, in the existing hazard
panel:

> **Pressure building.** Gas is being made in a closed vessel. The stopper can be forced out, or
> the glass can burst. Never make or heat a gas in a sealed vessel: always give it a way out,
> through a delivery tube or an open mouth.

The gas stays in the headspace. Taking the stopper out, or fitting a delivery tube, lets it go.
Like every hazard entry, this teaches what not to do and gives no amounts or procedures.

## 6. The gas tests: tools, not reactions

Three new tools, as in stage 2.3.3:

- a **glowing splint**;
- a **lit splint**;
- **damp litmus paper**, held at the mouth.

Like pH paper and the flame test wire, they **read what is at the mouth and change nothing**
(CLAUDE.md §7). That is the same reasoning that made the flame test a tool, already approved.

What each test shows is **curated, never worked out**, in a new data file, `gas-tests.json`, with
sources. Some examples:

| Gas | Lit splint | Glowing splint | Damp litmus |
|---|---|---|---|
| Hydrogen | burns with a squeaky **pop** | goes out | no change |
| Oxygen | burns more brightly | **relights** | no change |
| Carbon dioxide | **goes out** | goes out | blue turns faintly red |
| Chlorine | goes out | goes out | turns red, then **bleached white** |
| Ammonia | goes out | goes out | red turns **blue** |

- **Where the tool reads:** the gas at the mouth, which is the headspace of an open or stoppered
  vessel, or the inside of a gas jar.
- **No gas there:** the splint behaves as it does in air. The lit splint keeps burning; the
  glowing splint keeps glowing, and does not relight.
- **Two gases at once:** the tool reports each. It does not guess which one wins.
- **A gas with no entry** in `gas-tests.json` gives no reading, and says so. It never guesses.

The hydrogen pop uses up a tiny sample in reality, but the tool still changes nothing. A splint
burns too little to matter, and the rule `rxn_combustion_hydrogen` stays for mixing hydrogen and
oxygen deliberately.

## 7. The three textbook tests, step by step

**Carbon dioxide (limewater):**
1. Marble chips and dilute hydrochloric acid in a boiling tube. A delivery tube leads into
   limewater in a test tube.
2. The acid reacts: calcium chloride, water and carbon dioxide. The carbon dioxide goes into the
   headspace.
3. Each portion goes down the tube into the limewater. The limewater rule runs, and the
   limewater turns **milky**.
4. Keep going: the calcium hydroxide is used up, the new rule runs, and the limewater **clears**.

**Hydrogen (the pop):**
1. Zinc and dilute sulfuric acid in a test tube. The hydrogen collects over water in a gas jar,
   or upward in an upside-down tube.
2. Hold a lit splint at the mouth of the jar. The tool reads hydrogen there: **squeaky pop**.

**Oxygen (the glowing splint):**
1. Hydrogen peroxide with manganese(IV) oxide in a flask. The oxygen collects over water.
2. Put a glowing splint into the jar. The tool reads oxygen: the splint **relights**.

## 8. What changes in the code

The engine changes need the owner's approval:

- **`src/core/gas-transfer.js` (new):** the mouths and the delivery tubes, and "pass this portion
  of gas from here to there". It is pure logic, with no screen code.
- **`src/core/container.js`:** gases kept apart as the headspace; a vessel's mouth.
- **`src/core/actions.js`:** fit a stopper, fit a delivery tube, fill a gas jar, and pass gas,
  each with its notebook sentence.
- **`src/core/tools.js`:** the three gas tests, reading `gas-tests.json`.

New data, all curated with sources:
- `gas-tests.json`;
- `collectedBy` on each gas;
- the hydrogencarbonate rule;
- limewater's concentration;
- `noReaction` rules for the common gases through limewater, such as hydrogen and oxygen.

The screen gets a delivery tube to drag, a stopper, a gas jar and a trough, and the three tools
(stage 2.3.3).

## 9. The tests that prove it (stage 2.3.2)

- Carbon dioxide from marble and acid turns limewater milky **in a separate tube**.
- More carbon dioxide clears it again, and the millimoles add up.
- A stoppered vessel with no outlet raises the pressure hazard.
- An open vessel loses its gas to the room, and the notebook says where it went.
- A gas with no rule in the receiver is "not available yet", and is logged.
- Hydrogen pops, oxygen relights a glowing splint, and carbon dioxide puts out a lit splint.
- Every old test still passes.
