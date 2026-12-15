# Build Phase 2 — From "working lab" to "real lab"

> **What this file is.** `BUILD_PROMPTS.md` took the app from an empty folder to a shipped v1
> (Phases 0–10). This file is the plan for **v2**: making the lab more realistic, more accurate,
> more efficient and harder to get wrong — without breaking a single rule in `CLAUDE.md`.
>
> It works exactly like `BUILD_PROMPTS.md`: stages in order, each split into small sub-steps, a
> model suggested for each, a copy-paste prompt, and a **✅ Check** that must pass before moving on.
> Use the same **save routine** (git status → diff → commit → push) at the end of every sub-step
> that changes engine code, and at the end of every stage otherwise.

---

## Ground rules for all of Phase 2

These do not change just because we are improving things. Read them before every stage.

1. **`CLAUDE.md` still wins.** The engine never invents chemistry (§6), tools never change state
   (§7), the engine knows nothing about the UI (§4), offline-only, 30 fps on integrated graphics.
2. **"More realistic" never means "more made up".** Every new number a student sees — a
   temperature, a volume reading, a pH, a colour — is either curated in JSON with a `source`, or
   is plain arithmetic on curated numbers (e.g. moles = concentration × volume). Nothing is
   *predicted* from first principles.
3. **Every engine change needs the owner's approval first.** Phase 8 approved five engine changes
   one at a time; Phase 2 contains several more. Each stage below that touches `src/core/` lists
   its **decision needed** at the top — answer it in chat before Claude Code writes any code, and
   record the decision in `CLAUDE.md` §8 afterwards, the same way the Phase 8 note does.
4. **One stage at a time.** Do not start a stage until the previous one's ✅ Check has passed.
   Each stage leaves the app installable and working.
5. **Tests grow with the app.** Every sub-step adds tests for what it changes. `npm test` and
   `npm run validate` must both be green before every commit.

---

## Model choice (updated)

| Model | Use it for |
|---|---|
| **Opus 5.5** | Engine changes (amounts, gases, separation), schema design, accuracy audits, any chemistry content, anything that resisted one fix attempt |
| **Sonnet 5.5** | UI wiring, effects, apparatus drawings, IPC/preload plumbing, packaging, writing tests |
| **Haiku 5.5** | Renaming, reformatting existing JSON, moving files — no judgement involved |

The Phase 1 rule still overrides the table: **no cheap model writes chemistry content, ever.**

---

## The stages at a glance

| Stage | Theme | Main result | Engine change? |
|---|---|---|---|
| **2.0** | Foundation | Supported Electron, saved notebook, unknown-pair log on disk, CI | No (main/preload only) |
| **2.1** | Accuracy assurance | Every rule double-sourced, golden-text tests, teacher review loop | No |
| **2.2** | Amounts & stoichiometry | Limiting reagents, excess, partial reactions, real titration maths | **Yes** |
| **2.3** | Gases that travel | Delivery tubes, collecting gas, splint and limewater tests done properly | **Yes** |
| **2.4** | Separation techniques | Filtration, evaporation, crystallisation, distillation, separating funnel | **Yes** |
| **2.5** | Real technique & measurement | Dropwise burette, meniscus reading, instrument precision, sig. figs | Small |
| **2.6** | Mistakes & lab safety | Contamination, overfilling, wrong order, closed-vessel heating, PPE | **Yes** |
| **2.7** | Realistic effects | Now part of the UI realism track in `BUILD_UI.md` | No (UI only) |
| **2.8** | Efficiency & performance | Faster start-up, smaller installer, quality tiers, frame budget tests | No |
| **2.9** | Guided mode depth | Practical-exam mode, viva questions, teacher/projector mode, printable results | Small |
| **2.10** | Field test & ship v2 | Tested on real lab PCs with real students, v2.0.0 installer | No |

Stages 2.0 and 2.1 come first on purpose: everything after them is safer once mistakes are
caught automatically and the content has been audited.

---

## Stage 2.0 — Foundation and safety net

**Why:** before adding features, close the gaps v1 left in the plumbing. Right now the student's
notebook is lost when the app closes, the "unknown combinations" log that `CLAUDE.md` §6.3 calls
*the content roadmap* never reaches disk (`preload.js` exposes nothing yet), and the app runs on
Electron 33, which no longer receives security fixes.

**2.0.1 — Sonnet — Move the project out of OneDrive**
> The project lives inside OneDrive, which syncs node_modules and build output. Tell me the exact
> steps to move the repo to C:\chemlab, reinstall dependencies there, and confirm tests pass and
> the app starts. Don't delete the old copy — I'll do that once I've checked the new one.

**2.0.2 — Sonnet — Upgrade Electron**
> Upgrade Electron from 33 to the newest version that is still supported, and electron-builder to
> match. Read the breaking-changes notes for every major version in between and list anything that
> affects main.js or preload.js before changing code. Then run the tests, start the app, and build
> the installer.

✅ **Check:** the installer builds, installs and opens; every guided experiment still runs.

**2.0.3 — Opus — The preload bridge**
> Design a small contextBridge API in preload.js, backed by ipcMain handlers in main.js, for
> exactly three things: saving/loading the student's notebook, appending unknown combinations to
> a local log file, and saving a notebook export. Explain the API before writing it. Nothing in
> src/core/ changes — the engine already hands unknown pairs to its caller. No Node APIs leak to
> the renderer; validate every argument in main.js.

**2.0.4 — Sonnet — Wire it up**
> Connect src/ui/app.js to the bridge: the notebook survives closing and reopening the app, a
> "New session" button starts a fresh one, and every "isn't available in this version yet"
> result is appended to unknown-pairs.json in userData. Add a menu item that opens the userData
> folder so a teacher can copy that file onto a USB.

**2.0.5 — Sonnet — Continuous integration**
> Add a GitHub Actions workflow that runs npm test and npm run validate on every push, on
> windows-latest. This runs on GitHub only — it adds nothing to the app and makes no runtime
> network calls.

✅ **Check:** close the app mid-experiment, reopen it — the notebook is still there. Mix two
reagents with no rule, then find that pair in `unknown-pairs.json`. A deliberately broken test
turns the GitHub check red.

---

## Stage 2.1 — Accuracy assurance

**Why:** 389 reactions were each checked when written, but a single wrong colour is a wrong answer
in a practical exam. This stage builds machinery that catches errors *before* students see them,
and keeps catching them as content grows.

**2.1.1 — Opus — Second-source audit**
> Add an optional `sources` array (keeping `source`) and audit every reaction in batches of 25:
> confirm products, equation balance, colours, precipitate descriptions and hazard text against a
> second reference (Vogel, CRC, Housecroft & Sharpe, Clayden, or the Punjab/FBISE textbook). List
> every disagreement for me to decide — do not silently change anything. Record the audit in
> batch.md as a new section.

**2.1.2 — Opus — Equation and data checks in the validator**
> Extend scripts/validate-content.mjs to check: every equation is atom-balanced and
> charge-balanced (parse the formula text; flag anything it can't parse rather than skipping it);
> every colorToHex is visually consistent with its colour name (flag "blue" with a red hex);
> every hazard has GHS categories; every pH is within 0–14; every level tag is one of the three.
> Report warnings separately from errors.

**2.1.3 — Sonnet — Golden-text tests**
> For every reaction, generate a snapshot of the exact notebook sentence the student would read,
> stored under tests/golden/. A test fails if any sentence changes. Changing wording on purpose
> then means re-approving the snapshot — so no observation changes by accident.

**2.1.4 — Sonnet — "Report a problem" button**
> Add a small "This looks wrong" link to every reaction result. It writes the reaction id, the
> vessel's state and an optional note from the student to reports.json in userData (via the
> bridge from 2.0.3). Offline only — the teacher collects the file.

**2.1.5 — Opus — Self-review against web sources** *(changed 2026-11-10; was a teacher review)*
> The owner decided not to wait for teachers: Claude does the review itself, with the same method
> as the 2.1.1 audit — web pages actually opened, recorded in `sources`, nothing from memory. Work
> through the review pack's 30 most-used reactions (batch.md §14) and its 16 open questions: add an
> opened source to each reaction that has none, settle each question from an opened source or say
> plainly that none settles it, and put every disagreement through 2.1.1's process. The pack stays
> available if a teacher can review later; book references can still be added then.

✅ **Check:** the validator reports zero errors; golden tests pass; each of the 30 most-used
reactions has at least one opened web source; each open question is settled or recorded as
unsettled in batch.md.

> **Done (2026-12-15).** The record is in `batch.md` §14.
> - **The 30 reactions:** 17 had no opened web source and each now has one. Every one confirms the
>   products and the main observation. 149 of the 405 rules now carry an opened page.
> - **What the pages disagreed with,** six wordings in all, went to the owner, who approved every
>   change:
>   - soap scum is white;
>   - iron(III) hydroxide is orange-brown;
>   - carbon dioxide is dangerous only where it builds up;
>   - the azo dye is not called a direct dye;
>   - the nickel test is done with a little ammonia;
>   - boiling "does not remove" permanent hardness.
>
>   Five notebook sentences moved; they were read and re-approved.
> - **The 16 open questions:** 8 settled from an opened page (2 of them partly). The other 8 are
>   recorded as unsettled because no page that could be opened answers them.
> - Validator: no errors. Golden tests pass.

---

## Stage 2.2 — Amounts and stoichiometry

**Why:** batch.md §7 records the biggest honest gap in v1: **the engine has no amounts.** Excess
HCl on a solution holding both silver and lead ions precipitates only one; a reactant is used up
exactly once no matter how much was added; and a titration can't tell you an unknown
concentration. Real labs are all about *how much*.

> **Decision needed before 2.2.1:** approve adding amounts (moles) to the engine. This is the
> largest engine change the project has made. It stays inside the accuracy policy because it is
> **arithmetic on curated numbers** (concentration × volume, balanced coefficients), never a
> prediction of what reacts with what — that still comes only from `reactions.json`.
>
> **Second decision:** pH after partial neutralisation. Options: (a) curated pH points per
> titration pair, with the display interpolating between them; (b) compute pH from moles of excess
> H⁺/OH⁻ for strong acid/strong base only, curated for everything else. Option (a) is closest to
> §6.6.

> **Both decided (owner, 2026-11-22).**
> - **Amounts:** approved, using the schema in `docs/STAGE_2_2_SCHEMA.md`.
> - **pH:** option **(b+), "strong excess"**. When what a reaction leaves over is a curated
>   strong acid or strong base, the pH comes from its moles in the volume. Every other pH stays
>   curated.

**2.2.1 — Opus — Schema**
> Propose a schema change, without writing code yet: numeric `concentrationM` on chemicals,
> stoichiometric coefficients on reaction reactants and products, and how solids (grams) and gases
> fit in. It must be backwards-compatible — existing rules with no coefficients keep working
> exactly as they do now. Show me three real reactions converted as examples.

> **Done (2026-11-22), approved.** The proposal is `docs/STAGE_2_2_SCHEMA.md`. It adds three
> fields:
> - **`concentrationM` on chemicals:** curated, never read off the label's words.
> - **`acidBase` on chemicals:** strong acids and bases, for decision 2.
> - **`coefficients` on reactions:** a map by chemical id, checked against the equation.
>
> **Anything without an amount counts as "plenty"**, so old rules behave exactly as they do now.
>
> **Three reactions are worked through with numbers:**
> - marble chips with acid added in portions;
> - lead iodide, with iodide limiting (0.115 g);
> - NaOH left in excess: pH 13.4, where today's lab reads 7.

**2.2.2 — Opus — Engine**
> Implement amounts in container.js and engine.js per the approved schema: limiting reagent, the
> excess left behind, partial reaction when one reactant runs out, and the cascade (§7) re-checking
> with what remains. Add tests for the silver/lead excess-HCl case from batch.md §7, and for adding
> acid in small portions to a carbonate until it stops fizzing.

> **Done (2026-11-22).** Built as the approved schema says, in five places:
> - **`src/core/amounts.js` (new):** all the arithmetic in one small file:
>   - moles from curated fields;
>   - how far a reaction goes, and its limiting reagent;
>   - the temperature change scaled from the rule's stated basis;
>   - the pH of a strong excess.
> - **`container.js`:** each substance keeps its moles alongside its mL or grams, and pouring
>   carries them across. A reaction uses up only what reacted. A precipitate is weighed.
> - **`engine.js`:**
>   - only the limiting reagent runs out, and the cascade re-checks with what is left;
>   - a finished reaction plus its own excess is "settled", not "not available yet";
>   - rules with no coefficients work exactly as before.
> - **`actions.js`:** passes the moles to the engine. When acid is added past an end point, the pH
>   still follows from the strong excess.
> - **Validator:**
>   - `concentrationM` must match a plain "0.1 M" label, or else carry a source;
>   - `acidBase` must be sourced;
>   - `coefficients` must cover every reactant and product, and agree with the equation wherever
>     a formula can be found in it.
>   - Checked by planting five errors in a copy of the data: all five caught.
>
> **Tests** (`tests/amounts.test.js` 8 and `tests/engine-amounts.test.js` 8, with the fields added
> inside the tests):
> - excess HCl precipitates **both** silver and lead chloride;
> - acid added to marble in 10 mL portions fizzes twice and then stops;
> - lead iodide is weighed, and the excess reacts again;
> - uneven acid and alkali reads pH 13.4, the end point reads 7, and past it reads 1.0;
> - the warming scales with how much reacted;
> - pouring carries the moles across.
>
> **Results:** 911 tests pass, and the validator finds no errors. The packaged-app smoke test
> passes on the rebuilt installer.
>
> **The shipped data has no coefficients yet, so the app behaves exactly as before.** Stage 2.2.3
> adds them in batches of 30.

**2.2.3 — Opus — Convert content**
> Add coefficients to the existing reactions in batches of 30, starting with the ones guided
> experiments use. Each batch: tests green, validator green, commit, push.

> **Batch 1 done (2026-11-22).** The record is in `batch.md` §20.
> - **Coefficients:** 30 rules, the guided experiments' ones first.
> - **`concentrationM`:** the 35 solutions labelled with a plain molarity.
> - **`acidBase`:** HCl, HNO₃ and NaOH, from opened chemguide pages.
> - **Left out on purpose, each with its reason:** the titration's HCl + NaOH (it goes in with
>   2.2.5), equilibria, bubbled-in gases, and equations written in words.
> - **The notebook now reports the scaled warming,** so it agrees with the thermometer.
> - **Checked:** guided experiments give identical notebook text before and after; 912 tests
>   pass.

> **Batch 2 done (2026-11-22).** 30 more rules, so **60 rules now have coefficients.** Each number
> was read straight from its equation by the validator's own reader.
> - **Covered:** metals with water; more precipitations; halogen displacements; metals
>   displacing silver, lead and iron; heat decompositions; iron(III) with iodide; three analysis
>   tests.
> - **`acidBase`** is now also on NaOH and KOH solution as reactions make them.
> - **Left out, with reasons in `batch.md` §20:** chlorine with iodide, water on the anhydrous
>   salts, and the amphoteric hydroxides.
> - **Still open:** a solid's warming does not scale with how much is added. It needs a sourced
>   enthalpy per rule.

> **Batch 3 done (2026-11-22).** **90 rules now have coefficients.**
> - **Covered:** halides with concentrated sulfuric acid, organic reactions (benzene, halogenoalkanes,
>   acyl chlorides, hydrolysis), materials (cement, glass, plaster, thermite), two analysis
>   tests.
> - **Fixed:** a pure liquid a reaction makes, such as an ester, now has the moles it was made
>   with. Before, it was 30% too many.
> - **Left out, with reasons in `batch.md` §20:** the Grignard rules and concentrated nitric acid,
>   which have the wrong moles as liquids, and PCl₅ with aqueous ethanoic acid.

> **Batch 4 done (2026-11-22).** **113 rules now have coefficients.** That is every rule whose
> numbers read straight from its equation.
> - **What remains:** each needs a content fix or a decision first, listed in `batch.md` §20,
>   "What is left of stage 2.2.3".
> - **The titration's HCl + NaOH** goes in with 2.2.5 (done 2026-12-09).
> - **The bulk conversion is finished,** so 2.2.4 can start.

**2.2.4 — Sonnet — Show amounts in the UI**
> In the properties card, show what a vessel contains in mL and mmol, and say which reagent was
> limiting when a reaction stops. In the notebook, record "excess HCl remains" type observations.

> **Done (2026-11-22).**
> - **The vessel's card is its "Look closely" panel.** The properties card describes one chemical,
>   not a vessel. The close look now lists every substance with its mL or grams and its
>   millimoles. Under it, "Last reaction" says which reagent ran out first and what was left over.
> - **The notebook** adds one sentence after a reaction that left something over, for example:
>   "Potassium iodide solution was used up (the limiting reagent); lead(II) nitrate solution was in
>   excess, and 0.25 mmol of it is left."
>   - A solid left over is given in grams, a pure liquid in mL, and anything else in mmol, to three
>     significant figures.
>   - It is said once for a whole cascade.
>   - Nothing is said when everything reacted exactly, or when the rule counts no amounts.
> - **Where it lives:** the wording is `src/core/amounts-notebook.js`, and the close look's rows
>   are `src/ui/amounts-look.js`. Both read the engine's own summary (`react().amounts`), so the
>   panel and the notebook never disagree.
> - **Golden sentences are unchanged.** They are built without amounts. Guided experiments gain
>   the new sentence in five places (lead iodide, zinc with acid, zinc with copper sulfate, silver
>   chloride, iodoform); nothing else in their text moved.
> - **Tests:** `tests/amounts-notebook.test.js` (9).

**2.2.5 — Opus — A real quantitative titration**
> Rebuild exp_acid_base_titration so the student titrates a genuinely unknown NaOH (concentration
> chosen per session from a curated list), reads the titre, and calculates the concentration. The
> notebook compares their calculation with the true value using a stated tolerance.

✅ **Check:** the batch.md §7 silver/lead case now behaves correctly; three titrations in a row
give consistent titres that lead to the right concentration; every old test still passes.

> **Done (2026-12-09).** Owner decisions, 2026-12-09: indicator colour follows pH; the unknown is
> hidden and picked per run; the answer must be within 2%; the old demo is kept, renamed.
> - **Two experiments now.**
>   - "Neutralisation with pH paper" (Matric, `exp_neutralisation_ph_paper`) is the old demo.
>     Both steps are now exactly 25 mL, because with amounts unequal volumes no longer read pH 7.
>   - "Acid–base titration" (FSc, `exp_acid_base_titration`) is the real one, in 14 steps:
>     - fill a burette with 0.1 M standard HCl;
>     - pipette 25 mL of the unknown NaOH into a conical flask and add phenolphthalein;
>     - titrate until the pink just disappears, and record the titre;
>     - repeat for three titres;
>     - enter the concentration.
> - **The unknown.**
>   - `naoh_unknown`, "Sodium hydroxide, unknown concentration", carries a curated list:
>     0.080, 0.090, 0.100, 0.110 and 0.120 M.
>   - The engine picks one when the app opens and again each time a guided run starts.
>   - The notebook, the close look and the shelf never show its molarity or its mmol. The summary
>     shows the true value after the student has answered.
> - **The indicator.**
>   - Phenolphthalein carries curated colour bands: colourless below pH 8.3, pale pink to 10,
>     pink above.
>   - An indicator never takes part in a reaction and does not disturb the pH (`src/core/indicators.js`).
>   - The flask is drawn in the band's colour.
>   - The notebook says "The phenolphthalein indicator turned pink." and "The pink colour of the
>     phenolphthalein indicator disappeared." These replace "no visible change", which would
>     contradict them.
> - **The answer.**
>   - The last step has a number box on the step card.
>   - The notebook and the summary say how far the answer is from the truth, within or outside
>     the 2% allowed.
>   - Answers are never marked wrong as a step: the comparison is the result.
> - **A step's minimum counts the vessel's total**, so filling the burette in two pours of 25 mL
>   meets "at least 30 mL".
> - **Checked:**
>   - The §7 silver/lead case passes (`tests/engine-amounts.test.js`).
>   - Three titrations in a row give identical titres at every listed concentration, each within
>     2% of the truth (`tests/titration.test.js`, 11 tests).
>   - In the real app, three titrations through the burette's own buttons gave three equal titres,
>     and the right answer was judged within 2%.
>   - Every other guided experiment's notebook text is unchanged.

---

## Stage 2.3 — Gases that travel

**Why:** `later discussins.txt` and batch.md §7 both note it: gases can't move between vessels, so
the limewater test only works if everything is tipped into one container — which is exactly what a
student must never do in a real practical.

> **Decision needed:** approve gases as species that can leave a vessel through a delivery tube
> and enter another, or be collected over water or in a gas jar.

**2.3.1 — Opus — Design**
> Design how a gas leaves a vessel (only if a tube or open mouth allows it), travels through a
> delivery tube, bubbles into another vessel, or collects in an inverted gas jar. Gas identity and
> what it does in the receiving vessel still come only from reactions.json. Show me the
> limewater, hydrogen "pop" and oxygen "relights a glowing splint" tests in your design.

> **Done (2026-12-14).** The design is `docs/STAGE_2_3_DESIGN.md`. The owner approved it with
> four decisions:
> - gases travel, and a sealed vessel raises a pressure hazard;
> - gas arrives a portion at a time, so limewater goes milky before it clears;
> - gas jars use curated collection methods;
> - a gas meeting a liquid no rule covers is "not available yet".

**2.3.2 — Opus — Engine + tests**
> Implement it. Tests: CO₂ from marble + acid turns limewater milky in a *separate* tube; too much
> CO₂ clears it again (needs 2.2's amounts); a sealed vessel with no outlet builds pressure and
> raises a hazard.

> **Done (2026-12-14), headless: the screen comes with 2.3.3.**
> - **`src/core/gas-transfer.js`** holds the pace and the three kinds of mouth: open, a delivery
>   tube, or sealed. `container.js` keeps the mouth, and which gases are "on the move": given off
>   by a reaction, or arriving down a tube. A gas the student puts in from the shelf stays put.
> - **Three new actions:** `fitStopper`, `fitDeliveryTube` and `passGas`. The app's clock will
>   call `passGas`.
>   - Gas leaves at 0.005, 0.01 or 0.02 mmol per second, by the rule's `gasRate`. This is a pace to
>     watch, not a measured rate; no millimole is lost.
>   - The notebook is told only what is new: the gas starting to flow, a different result in the
>     receiving vessel, and the gas running out.
> - **Two curated conditions, both needed for the limewater test:**
>   - `onlyWhenAbsent`: excess CO₂ dissolves the calcium carbonate only once the calcium
>     hydroxide has gone.
>   - `bubbledThrough`: the clearing rule runs only on gas arriving down a tube. Otherwise the
>     CO₂ made in a flask of marble and acid dissolved its own marble.
> - **New data:**
>   - the clearing rule, `rxn_limewater_clears_excess_co2`;
>   - limewater at 0.023 M;
>   - amounts on the limewater rule;
>   - the sealed-vessel hazard, in `src/data/gas-handling.json`.
>   Sources are in `batch.md` §22.
> - **A stage-2.2 gap fixed on the way:** when a rule used up all of a solution and made nothing
>   that dissolves, the solution's water disappeared, and limewater shrank to a smear. That water
>   now stays.
> - **Tests:** `tests/gas-transfer.test.js` (11).
>   - CO₂ from marble and acid turns limewater milky in a separate tube.
>   - It clears again, with made = reacted + escaped + still around.
>   - A stoppered vessel warns once and keeps its gas.
>   - Open vessels lose their gas to the air.
>   - Hydrogen into copper sulfate is "not available yet" and is logged.
>   - Every other guided experiment's notebook text is unchanged.

**2.3.3 — Sonnet — Apparatus and tools**
> Add a delivery tube (drag from one vessel's mouth to another), a gas jar, and three gas-test
> tools — a glowing splint, a lit splint, and damp litmus held at the mouth — which read the gas
> above the liquid without changing it, like the other tools.

✅ **Check:** the full "test for CO₂" practical runs in two vessels, exactly as a textbook draws it.

> **Done (2026-12-14).** In the real app: marble and acid in a boiling tube, and a delivery tube
> into limewater in a test tube. The limewater turned white within 1.5 s and was colourless again
> by about 28 s.
> - **On the bench:**
>   - "Put stopper in" and "Delivery tube to…" on every vessel but a burette or dish, and "Take
>     the tube out" once one is fitted. They are buttons, not a drag, so the keyboard can do it too.
>   - The tube is drawn from the stopper over into the other vessel, down to near its floor, with
>     bubbles at its end while gas comes through.
>   - The app's clock calls `passGas` every 400 ms. A tick with nothing new to say redraws nothing.
> - **A gas jar** on the apparatus tray, set up **Over water** (in a trough), **Upside down**
>   (upward delivery) or **Upright** (downward delivery).
>   - Whether a gas collects is curated on the gas: `collectedBy` and `notCollectedBy`, from
>     chemguide, for hydrogen, oxygen, carbon dioxide, ammonia, chlorine and nitrogen.
>   - The wrong way says why, for example "it is lighter than air, so it rises out of an upright
>     jar".
>   - A gas with no record is not collected, and the lab says it has no record.
> - **Three gas tests** in the tool tray: **Lit splint**, **Glowing splint**, **Damp litmus
>   paper**. They are held at the mouth (the button reads "Hold … at the mouth"), and they only
>   read.
>   - What each does is curated in `src/data/gas-tests.json` with sources: hydrogen's squeaky
>     pop, oxygen relighting the splint, ammonia turning red litmus blue, chlorine bleaching it.
>   - A gas with no entry gives no reading and says so. An empty jar tests as air.
> - **Tests:** 7 more in `tests/gas-transfer.test.js` (18 in all).
> - **Checks:** 955 tests, validate 0 errors, keyboard, contrast, click targets, the packaged app.
>   `npm run access` still fails one check, at 125% text, and the 2.2.5 commit fails it the same
>   way, so this stage did not cause it: an electrolysis ion label ("Cl⁻") is cut by the bench's
>   edge. Sources and gaps are in `batch.md` §23.

---

## Stage 2.4 — Separation techniques

**Why:** `CLAUDE.md` §1 names **distillation** as a guided experiment, yet the bench has no way to
separate anything. Filtering off a precipitate, evaporating to get crystals and distilling are
core Matric and FSc practicals.

> **Decision needed:** approve a "separate" action family in the engine. It moves species between
> vessels by *physical state and curated boiling point* — it never creates or destroys a substance.

> **Approved (2026-12-14)**, as `docs/STAGE_2_4_DESIGN.md`:
> - a separation family that only moves substances, with a damp filter residue that washing
>   cleans;
> - any open vessel at its boiling point loses water by the clock;
> - proper crystallisation, from curated solubility numbers;
> - in distillation the lower boiler comes over, with a sourced caveat that it is not pure.

**2.4.1 — Opus — Curated physical data**
> Add boiling point and "soluble in water: yes/no/slightly" to chemicals that need them, with
> sources. List the ones you can't source with confidence instead of guessing.

> **Done (2026-12-14).** The approved design replaced "soluble: yes/no/slightly" with numbers
> the engine can use. Each is curated with a web source, and `batch.md` §24 has the record:
> - `crystallisesAs` on the solutions that leave a solid: salt, potassium chloride, potassium
>   nitrate and copper(II) sulfate;
> - `solubilityCurve` (grams per 100 g of water, 0–100 °C) on their solids;
> - a curated `solvent` on the dissolving rules, so a dissolved solid is counted and diluting it
>   is known;
> - copper oxide in sulfuric acid, the blue crystals dissolving, sand doing nothing in salt
>   water, and ethanol mixing with water.
>
> Boiling points were already curated in UI.4.

**2.4.2 — Opus — Engine**
> Implement filtration (precipitate stays as residue, solution passes as filtrate), evaporation
> (water leaves, dissolved solid remains, crystals when curated), simple distillation (the
> lower-boiling liquid moves to the receiver), and a separating funnel (two immiscible layers
> taken off one at a time). Tests for each.

> **Done (2026-12-14).** The engine part is `src/core/separation.js`, with four actions in
> `actions.js`:
> - `filter`: a damp residue, which washing cleans;
> - `boil`, on the clock: water leaves, crystals settle from the curve, and the vessel is
>   left dry;
> - `fitCondenser`: what boils off is collected in the receiver, the lower boiler first, with the
>   sourced caveat;
> - `runOff`: the denser layer first.
>
> `tests/separation.test.js` has 19 tests, including the stage's check.

**2.4.3 — Sonnet — Apparatus**
> Draw and wire: funnel + filter paper, separating funnel, condenser with a receiving flask, and a
> thermometer in the still head. Animations: drops in the receiver, crystals forming at the rim of
> the evaporating dish.

> **Done (2026-12-14).** On the apparatus tray:
> - **Filter funnel with paper** (60 mL) and **separating funnel** (100 mL, with a tap). Both are
>   clamped above a vessel, as a burette is. Pouring into the clamped filter funnel filters at
>   once, and water added to it washes the residue. The residue is drawn in the paper cone in its
>   reaction's look.
> - **Round-bottomed flask** (250 mL). "Condenser to…" fits a still head and condenser into a
>   receiver. The still-head thermometer reads the boiling point of what is coming over, and
>   drops fall into the receiver while it distils.
> - **The clock** boils any open heated vessel at its boiling point.
> - **Crystals** appear at an evaporating dish's rim as they form.
> - **The separating funnel** offers "Run off the lower layer" and 1 or 5 mL from its tap.
>
> Checked in the real app: lead iodide filtered and washed clean, salt water distilled, a dish
> boiled dry to crystals, and two layers run off.

**2.4.4 — Opus — Guided experiments**
> Add guided experiments for: separating sand and salt, preparing copper sulfate crystals, and
> distilling an ethanol–water mixture.

> **Done (2026-12-14).** Three experiments, all checked in `tests/guided-separation.test.js` by
> doing every step against the real engine:
> - `exp_separate_sand_salt` (Matric): the sand stays on the paper, and the salt comes back.
> - `exp_copper_sulfate_crystals` (Matric): the excess oxide is filtered off, and blue crystals
>   grow. Overheating the dry crystals turns them white, as the curated dehydration at 200 °C
>   says.
> - `exp_distil_ethanol_water` (FSc): ethanol comes over at 78 °C in a water bath, and the water
>   stays behind.
>
> Guided mode judges three new actions: `filter`, `fitCondenser` and `runOff`.

✅ **Check:** a student can make lead iodide, filter it, wash it and see a clean yellow residue.

---

## Stage 2.5 — Real technique and real measurement

**Why:** in a real practical, marks come from technique — reading a burette at eye level,
adding dropwise near the endpoint, recording 23.45 mL rather than 23.4523. The bench should reward
the same habits.

**2.5.1 — Sonnet — Dropwise control**
> Give the burette a stopcock: a fast-flow position, a slow position and single-drop clicks. Near
> the endpoint, the colour flashes and fades on each drop before it persists — the colour data
> still comes from the curated indicator rule.

**2.5.2 — Opus — Instrument precision**
> Add a curated precision for each instrument in equipment.json (currently empty): burette
> ±0.05 mL, measuring cylinder ±0.5 mL, thermometer ±0.5 °C, pH paper to the nearest whole unit,
> and so on, with sources. Readings are displayed to that precision. Decide with me whether
> readings should also carry small, seeded, repeatable variation — and if so, record why in
> CLAUDE.md.

**2.5.3 — Sonnet — Meniscus reading**
> Add a zoom-in "read the scale" view for the burette and measuring cylinder, where the student
> reads the bottom of the meniscus themselves and types the value into the notebook.

**2.5.4 — Sonnet — Notebook checks significant figures**
> When comparing a student's reading with the reference, also say whether it was recorded to the
> right precision for that instrument.

✅ **Check:** a titration done carefully matches the reference; one done carelessly (fast flow to
the end, reading the top of the meniscus) is marked as a near-miss with the reason given.

> **Done (2026-12-14).** The owner chose no random variation (`docs/STAGE_2_5_DESIGN.md`).
> - **2.5.1:** the burette has a three-position tap (closed, slow, fast) plus a single drop. Each
>   drop near the end point flashes the indicator's curated colour at the titrant's pH, and the
>   flash lingers longer the nearer the end point is (`src/ui/endpoint-flash.js`).
> - **2.5.2:** `equipment.json` gives sourced precision for the burette (0.05 mL), measuring
>   cylinder (0.5 mL), thermometer (1 °C, per its sourced ±1 °C accuracy) and pH paper (whole
>   units). `src/core/precision.js` reads it, and the thermometer and pH paper report to it.
> - **2.5.3:** the close look has "Your reading (mL)" and "Record reading", and the true reading
>   is shown only after the student records theirs. A burette or cylinder no longer shows its
>   volume on its label.
> - **2.5.4:** a reading is checked against the scale and the instrument's precision, so "10.1"
>   on a burette is too coarse. Parallax is named when it explains a misreading.
> - **The titration** takes a checked start and final reading for each run.
> - **The check:** in `tests/titration.test.js`, a careful run is within 2% with nothing to
>   improve. A careless run (1.5 mL at a time to the end, read from above, one decimal place) is
>   "a near-miss" that names all three faults.

---

## Stage 2.6 — Mistakes and lab safety

**Why:** the most valuable thing a virtual lab can do is let students make the mistakes that are
dangerous or expensive in a real one, and explain them. Right now the bench is too forgiving: the
glassware is always clean, nothing overflows, and order of addition never matters.

> **Decision needed:** approve "technique hazards" — curated rules about *how* something was done
> (order, rate, closed vessel), not *what* was mixed. Same rules as hazard reactions: show the
> danger and the right way, never a recipe for harm.

**2.6.1 — Opus — Contamination**
> Vessels keep a trace of what they last held until rinsed. Unrinsed glassware can trigger the
> previous reagent's reaction with the new one (only via reactions.json), and the notebook says
> why. Add rinse with water / rinse with the reagent as actions.

**2.6.2 — Opus — Technique hazards**
> Curate and implement: water added to concentrated acid (splattering — "always add acid to
> water"), heating a stoppered vessel (pressure), overfilling past capacity (spill on the bench),
> heating a test tube pointed at someone, dropping a reactive metal into a large amount of water.
> Each with a sourced explanation and the correct technique.

**2.6.3 — Sonnet — PPE and the safety check**
> Before Free Lab starts, a short visual check — goggles, lab coat, hair tied back — that the
> student ticks. Hazard alerts then reference it ("goggles would have protected you here"). Keep
> it quick; a teacher can turn it off.

**2.6.4 — Sonnet — Undo, in the right places**
> Free Lab: an undo for the last action, so experimenting is cheap. Guided practical-exam mode
> (2.9): no undo, as in a real exam. Explain in the code why the two differ.

✅ **Check:** each technique hazard triggers, explains itself and states the correct method; none
of them reads as a reward for doing the wrong thing (UI.md §6).

> **Done (2026-12-15).** The owner's decisions are in `docs/STAGE_2_6_DESIGN.md`.
> - **2.6.1:** **Empty** leaves a trace of what the vessel held, and **Rinse…** rinses it with
>   water or with a solution. The trace reacts only through reactions.json, and the notebook
>   says the vessel was not rinsed. A water-rinsed burette dilutes its acid.
> - **2.6.2:** five sourced technique hazards (`technique-hazards.json`). The plan's "a large
>   amount of water" became "too big a piece", because a wide trough of water is the safe way.
>   A small piece is offered in the amount panel.
> - **2.6.3:** the safety check when the lab opens. A teacher can turn it off from the top bar,
>   and the choice is kept on the PC. Each hazard alert names the kit that protects against it.
> - **2.6.4:** Undo, in the bench's heading and on Ctrl+Z, in Free Lab only. The notebook
>   records "Undone: …" rather than losing the step.

---

## Stage 2.7 — Realistic effects

> **Moved (2026-11-10).** The owner asked for a full UI realism track, written up in `BUILD_UI.md`.
> All five steps below are included there (UI.3–UI.9), with more detail and the checks that go with
> them. They are kept here only as the original record; build from `BUILD_UI.md`.

**Why:** the reaction should be the brightest, most alive thing on screen (UI.md §4). Everything
here is **UI only** — `src/core/` is not touched, and the 30 fps / transform-and-opacity rule
still applies.

**2.7.1 — Sonnet — Mixing**
> When a reagent is poured in without stirring, show the colour starting at the point of entry
> and spreading; stirring finishes the mix. Purely visual — the engine's resolved state is the
> final one either way.

> **Done (2026-11-18)** as BUILD_UI.md stage UI.3.5.

**2.7.2 — Sonnet — Heat you can see**
> Gentle convection shimmer when warm, small bubbles forming on the glass before boiling, a
> rolling boil at the curated boiling point, steam at the mouth, and condensation droplets on a
> cold surface above. A luminous yellow flame when the burner's air hole is closed and a roaring
> blue one when it's open, with the correct teaching note.

**2.7.3 — Sonnet — Precipitates that behave**
> Precipitates differ by curated `density`: fine ones (BaSO₄) cloud the whole liquid and settle
> slowly; heavy ones (PbI₂) settle fast; gelatinous ones (Al(OH)₃, Fe(OH)₃) float in flocs. Shaking
> re-suspends them.

**2.7.4 — Sonnet — Sound (optional)**
> Bundled offline sound effects — pour, fizz, boil, glass clink, hazard tone — with a mute switch
> in the top bar that defaults to OFF on school machines. Check every file's licence before
> bundling. State the size added to the installer.

> **Done as BUILD_UI.md UI.9 (2026-11-21).** The sounds are synthesised in the app rather than
> bundled as files, so there are no files to licence and nothing is added to the installer. The
> switch is off by default.

**2.7.5 — Sonnet — Liquid feel**
> A visible meniscus on every vessel, a gentle slosh when a vessel is dragged, and drips that
> follow the pour stream. All transform/opacity.

✅ **Check:** on the reference low-end PC (or Intel HD integrated graphics), a busy bench — four
vessels, boiling, bubbling and precipitating at once — stays at or above 30 fps.

---

## Stage 2.8 — Efficiency and performance

**Why:** lab PCs are slow, shared and sometimes years old. Start-up time and installer size matter
as much as frame rate.

**2.8.1 — Sonnet — Measure first**
> Add a developer-only performance overlay (hidden behind a keyboard shortcut) showing fps,
> frame-time and memory. Measure cold start-up time, time to first interaction, and memory after
> 10 minutes of use. Write the numbers into a new PERFORMANCE.md as the baseline.

**2.8.2 — Sonnet — Faster start-up**
> Load the molecular and 3D viewers only when opened; build the reaction lookup index once at
> start; defer anything not needed for the first screen. Re-measure against the baseline.

**2.8.3 — Sonnet — Smaller installer**
> Ship only the en-US Chromium locale (electronLanguages), exclude anything in src/ that is not
> loaded at runtime, and report the before/after installer size.

**2.8.4 — Sonnet — Quality tiers**
> Automatically drop to a "low" effects tier (fewer particles, no slosh, no shimmer) if fps falls
> under 30 for two seconds, and let a teacher force a tier in settings. The chemistry shown is
> identical in every tier — only decoration changes.

**2.8.5 — Sonnet — Performance tests**
> Add an automated test that runs a scripted busy-bench scenario and fails if the average frame
> time regresses by more than 20% against PERFORMANCE.md.

✅ **Check:** start-up and installer size are both measurably smaller than the baseline; a busy
bench holds 30 fps on the reference hardware.

> **Done (2026-12-15), with one part of the check not met.** The numbers are in PERFORMANCE.md.
> - **2.8.1:** `npm run startup` times the built app's cold start and its memory after ten
>   minutes of use. The Ctrl+Shift+F overlay now shows memory too.
> - **2.8.2:** three changes took work off the first screen:
>   - the molecular viewers load just after it is drawn;
>   - main.js opens the window before reading its id lists;
>   - off-screen shelf and notebook rows are not laid out.
>
>   Start-up went from 522 ms to 511 ms, within the noise, so it is **not measurably
>   smaller** on the development PC. About 200 ms is Electron starting and the app's own
>   JavaScript is about 50 ms. A reaction index was not needed: a look-up takes 2 µs.
> - **2.8.3:** installer 116.6 → 108.3 MB, installed folder 361 → 313 MB.
> - **2.8.4 and 2.8.5:** done earlier as BUILD_UI.md UI.10. A teacher's Effects choice is now
>   remembered on the PC.
> - **Not done:** 30 fps on the reference hardware needs the lab PC (Phase 10, the owner's step).

---

## Stage 2.9 — Guided mode depth

**Why:** 18 guided experiments teach procedures. Students also need to be *assessed* the way their
board practical exam will assess them, and teachers need a mode for a projector.

**2.9.1 — Opus — Practical-exam mode**
> A mode where hints are hidden, no undo is allowed, and the student is scored on procedure
> (right order, right technique, from 2.5/2.6), observations (from the notebook comparison) and
> calculation (from 2.2). Show the marking scheme for my approval before building it.

**2.9.2 — Opus — Viva questions**
> After each guided experiment, 3–5 short questions of the kind an examiner asks in the viva,
> written per experiment in experiments.json with sources. Multiple choice or short answer; the
> answer is explained either way.

**2.9.3 — Sonnet — Teacher / projector mode**
> Larger text and controls, the notebook collapsed, the current step shown in large type, and a
> "lock steps" switch so the class follows together.

**2.9.4 — Sonnet — Printable results**
> Export the notebook and score as a PDF (offline, using Electron's built-in print-to-PDF) through
> the bridge from 2.0.3.

**2.9.5 — Opus — More experiments**
> Using the new capabilities, add guided experiments for: titration with a calculation, gas
> preparation and testing (CO₂, H₂, O₂), salt analysis start to finish (anion + cation), and
> preparation of a pure dry salt. Each one checked against the Punjab/FBISE practical notebook.

✅ **Check:** a teacher runs a whole class period in projector mode; a student completes a scored
practical-exam run and prints the result.

> **Done (2026-12-15), with the class period left to the owner.** The design and the owner's five
> decisions are in `docs/STAGE_2_9_DESIGN.md`.
> - **2.9.1:** an "Exam" switch on the guided bar starts any experiment as a practical exam: no
>   hints, no undo, no Reset, neutral feedback, and the notebook shows only what was done until
>   hand-in. The marks are out of 30 (`src/core/exam.js`). Observations are marked by picking from
>   curated statements, set by an `observe` field on 30 observation steps.
> - **2.9.2:** 64 viva questions across all 22 experiments, plus 14 for the five new ones. They
>   are multiple choice, follow the result and are not scored. Each has a web source opened on
>   2026-12-15, and every one says it is not yet checked against the practical notebook.
> - **2.9.3:** a Teacher menu with projector mode (larger, notebook folded away, the step in large
>   type) and lock steps (a finished step waits for the teacher's Next step).
> - **2.9.4:** the result page saves as an A4 PDF through a sixth bridge function, `printResults`.
> - **2.9.5:** five new experiments: preparing and testing hydrogen, oxygen and carbon dioxide;
>   salt analysis of sodium carbonate; a pure salt, sodium chloride. All use reactions already
>   in reactions.json. The titration with a calculation already existed.
> - **Not done here:** a whole class period in projector mode is the owner's to run. Checking the
>   viva and the new experiments against the Punjab/FBISE practical notebook needs the book.

---

## Stage 2.10 — Field test and ship v2

**2.10.1 — Owner — Hardware test**
> Install the v2 build on at least two real lab PCs at the hardware floor (i5 5th gen / i3 4th gen,
> 8 GB, integrated graphics, 1366×768). Run every guided experiment. Note anything slow or broken.

**2.10.2 — Owner — Student sessions**
> Watch 5–10 students use it without help for 20 minutes. Write down every moment they get stuck.
> Collect `unknown-pairs.json` and `reports.json` from the machines afterwards.

**2.10.3 — Opus — Act on the field data**
> Here are the unknown pairs, problem reports and my notes from the school. Group them, propose
> what to fix and what content to add, most common first. Content goes through the batch process
> in batch.md.

**2.10.4 — Sonnet — Release**
> Bump to 2.0.0, update CLAUDE.md §8 with every Phase 2 decision, update batch.md's snapshot line,
> build the installer and tell me its size and where it is.

✅ **Check:** the v2 installer installs and runs from a USB stick on a lab PC that has never seen
the app, with no internet connection.

---

## Decisions log

Fill this in as each decision is made, then copy it into `CLAUDE.md` §8.

| Stage | Decision | Answer | Date |
|---|---|---|---|
| 2.1.5 | Replace the teacher review with a self-review against opened web sources | Yes (owner) | 2026-11-10 |
| 2.7 | Fold realistic effects into a full UI realism track (`BUILD_UI.md`) | Yes (owner) | 2026-11-10 |
| 2.2 | Add amounts (moles) to the engine: `concentrationM`, `acidBase` and a reaction's `coefficients` (`docs/STAGE_2_2_SCHEMA.md`) | Yes (owner) | 2026-11-22 |
| 2.2 | How pH after partial neutralisation is found: worked out from the moles of a curated strong acid or base left in excess; every other pH stays curated | Yes (owner) | 2026-11-22 |
| 2.2.5 | An indicator's colour follows the vessel's pH through curated bands; a titration's unknown is picked from curated molarities and hidden until the answer is given | Yes (owner) | 2026-12-09 |
| 2.3 | Gases can leave a vessel and travel: out of an open mouth into the air, down a delivery tube into another vessel, or held behind a stopper with the sealed-vessel hazard (`docs/STAGE_2_3_DESIGN.md`) | Yes (owner) | 2026-12-14 |
| 2.4 | "Separate" action family | Yes (owner) | 2026-12-14 |
| 2.5 | Seeded variation in instrument readings: none; any error comes from technique (`docs/STAGE_2_5_DESIGN.md`) | No (owner) | 2026-12-14 |
| 2.5 | The student reads the meniscus and types it; the titration's titres become checked burette readings | Yes (owner) | 2026-12-14 |
| 2.6 | Technique hazards: curated rules about how something was done, shown like hazard reactions (`docs/STAGE_2_6_DESIGN.md`) | Yes (owner) | 2026-12-14 |
| 2.6 | An unrinsed vessel keeps a small estimated trace that reacts only through reactions.json; the reactive-metal hazard is too big a piece; a held tube's mouth is the student's choice | Yes (owner) | 2026-12-14 |
| 2.7 | Sound in the app: yes, synthesised with Web Audio rather than bundled files, off by default (decided with BUILD_UI.md UI.9) | Yes (owner) | 2026-11-21 |
| 2.9 | Practical-exam marking scheme: out of 30, pass 33%; procedure 12, observations 9, calculation 9; viva not scored (`docs/STAGE_2_9_DESIGN.md`) | Yes (owner) | 2026-12-15 |
| 2.9 | Exam observations are marked by picking from curated statements; "lock steps" means the teacher moves the step on; viva questions and new experiments are sourced from web pages and await a check against the practical notebook | Yes (owner) | 2026-12-15 |
| 2.9 | During an exam the notebook shows only what was done, and Compare with reference waits, until the exam is handed in | Yes (owner) | 2026-12-15 |
| 2.1.5 | Six wordings changed where opened pages disagreed: soap scum is white; iron(III) hydroxide is orange-brown; carbon dioxide is dangerous where it builds up; the azo dye is not called a direct dye; the nickel test adds a little ammonia; boiling does not remove permanent hardness (`batch.md` §14) | Yes (owner) | 2026-12-15 |
| 2.10 | The v2 installer is built (2.10.4) before the field test, because the hardware test (2.10.1) installs it; acting on the field data (2.10.3) waits for the school's notes | Claude, from the plan's order | 2026-12-15 |

---

## Still out of scope in Phase 2

Unchanged from `CLAUDE.md` §10: photorealistic 3D, fluid simulation, a general reaction predictor,
accounts/cloud/analytics, spectroscopy, multiple languages. Quantum chemistry and rate laws (batch.md
§8) also stay out — they need a different kind of module, not a better bench.
