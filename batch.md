# Content batch log

> Phase 8 of `CLAUDE.md` ("Content scale-up by level") is worked in batches of
> ~10 reactions at a time, each one reviewed against a textbook, committed on
> its own, and pushed before the next one starts. This file is the running
> log of that work: what has shipped, in what order, and what is still left
> to do. Update it at the end of every batch — do not let it drift out of
> date the way a comment would.
>
> Snapshot as of 2026-12-15 (v2.0.0): **382 chemicals, 405 reactions
> (78 of them `noReaction`, 149 with an opened `sources` entry), 27 guided
> experiments with 78 viva questions, 1,032 tests passing.**

---

## 1. Matric (Class 9–10)

| # | Commit | Topic |
|---|---|---|
| 1 | `404d160` | Metal reactivity series |
| 2 | `f1c4ecc` | Acids, bases and salts |
| 3 | `75be489` | Precipitation, solubility rules and tests for ions |
| 4 | `0800965` | Electrochemistry and redox |
| 5 | `02145a2` | The atmosphere, acid rain and water hardness |

Electrolysis was added as an engine capability partway through this run
(`2db9220`) rather than as a content batch — see §4.

## 2. FSc 1st year

| # | Commit | Topic |
|---|---|---|
| 1 | `6f457a6` | Catalysis and the industrial processes |
| 2 | `fa08039` | Thermochemistry and water of crystallisation |
| 3 | `da7332a` | The electrochemical series and cells |
| 4 | `298ee87` | The s-block, Groups IA and IIA |
| 5 | `ca108a0` | Group VIIA, the halogens in depth |
| 6 | `7167f7a` | The transition metals |

## 3. FSc 2nd year (organic + applied)

| # | Commit | Topic |
|---|---|---|
| 1 | `5567a71` | Organic chemistry, the hydrocarbons |
| 2 | `fbf81a1` | Benzene and the alkyl halides |
| 3 | `7c465fd` | Alcohols, aldehydes, ketones and acids |
| 4 | `81738d5` | Acid derivatives, soap and detergent |
| 5 | `6e834fd` | Carbohydrates and proteins |
| 6 | `e3b480a` | Industry, and what acid rain does when it lands |

## 4. BS (university-level)

Chosen deliberately for topics that fit the engine's set-based,
condition-gated, no-arithmetic model — see §6 for the topics that were
*not* forced in and why.

| # | Commit | Topic |
|---|---|---|
| 1 | `a345dfe` | Coordination chemistry and ligand exchange |
| 2 | `025461f` | The qualitative analysis cation scheme |
| 3 | `4c7ae13` | Grignard chemistry and selective reduction |
| 4 | `a8fa3af` | Aromatic substitution and directing effects |
| 5 | `5835be2` | Variable oxidation states and their colours (vanadium, chromium, iron, manganese; iodine/thiosulfate) |
| 6 | `942622a` | Periodicity across Period 3 (oxides and chlorides, Na → P) |
| 7 | `6e02cb8` | Diazonium salts and azo dyes |
| 8 | `ec8b73e` | Polymers — addition and condensation, and why one kind persists |
| 9 | `dc1eee3` | Rubber and cross-linking — thermoplastic against thermoset |
| 10 | `714eb98` | Silicones, and glass — an inorganic backbone |
| 11 | `c010161` | Ceramics, refractories and plaster |
| 12 | `0725610` | Metallurgy — why each metal is won by the method it is |
| 13 | `12c4662` | Steelmaking, alloys and passivation — protecting metals |
| 14 | `6fbfca7` | Electroplating and surface finishing |
| 15 | `0f3635b` | Anion analysis — the confirmatory tests |
| 16 | `b6b2941` | The remaining cation groups, and why the scheme is ordered as it is |
| 17 | `0704e0a` | Flame tests — built as a **tool**, not reactions (see §6) |
| 18 | `957e1de` | Lipids, enzymes and the biological tests |
| 19 | `32e1359` | Nucleic acids — DNA against RNA |
| 20 | `e877cd5` | The d-block in depth — chelation, geometry and catalysis |
| 21 | `89f7139` | Group trends — the inert pair, and two trends that oppose |

## 5. Guided experiments (Phase 7)

| Commit | What |
|---|---|
| `1787f50` | The original two: acid–base titration, and the lead iodide precipitation |
| `a077a3d` | 16 more — 7 matric, 6 fsc, 5 bs, bringing the total to 18 |

Six of the sixteen are deliberately built as positive/negative pairs in the
bench's two default vessels (beaker + test tube), reusing a `noReaction`
rule that was already in the data so a negative result is taught *beside*
its positive twin rather than alone: zinc vs copper with acid, iron rusting
wet vs dry, starch vs glucose with iodine, Fehling's on glucose vs starch,
soap vs detergent in hard water, bromine water on ethene vs ethane. One
(cobalt chloride) runs a genuine equilibrium both directions in a single
vessel, depending on the engine's own cascading re-resolution — verified,
not assumed.

## 6. Engine capability additions

Per `CLAUDE.md` §8's Phase 8 note: content goes in as pure JSON, and an
engine change is only made when the data could not express something true
and faking it would have taught something false. In commit order:

1. **`requiresElectricity`** (`2db9220`) — electrolysis needed a condition
   that drives a reaction rather than merely catalysing it.
2. **Burner actually heats the vessel** (`9dd9378`) — `setHeat` recorded the
   knob position; nothing turned that into a temperature change over time,
   which left every `minTempC` rule unreachable.
3. **`settledOutcomes`** (`25af655`) — the app was calling its own reaction
   products "not available in this version yet" once cascading stopped.
4. **Colour in the notebook** (`14c038b`) — `describeEffects` never
   mentioned a colour change, so reactions whose only observable was colour
   (the thiocyanate test, starch–iodine, biuret) read as "no visible
   change". Fixed by looking the colour name up in curated chemical data,
   never inventing one.
5. **`effects.dissolves`** (`c161467`) — the mirror image of `precipitate`;
   a solid visibly going into solution had no field to record it.
6. **`conditions.maxTempC`, and the ice bath** (`dc0e60f`) — the engine
   could say a reaction needed heat and never that heat would stop one.
   Diazotisation forced this: above ~5 °C the diazonium salt decomposes
   faster than it forms. The vessel's heat setting now runs −1 (ice) to 3.
7. **The flame test wire** (batch BS-17) — Group V ends with three white
   carbonates that no solution test separates, so the scheme could not be
   finished without one. Built as a TOOL rather than as reactions: it
   reads a sample and changes nothing, which is §7's definition of a tool,
   and modelling it as a reaction would have meant a "reaction" that
   consumes nothing and produces nothing. Colours are curated in
   `flame-tests.json`, membership in `flameElements` per chemical, and the
   tool never reads a cation off a formula.

One TEST was also tightened, in batch BS-15 — not an engine change, but
worth recording next to these. "No two reactions claim the same set of
reactants" was a flat uniqueness check; nitrous acid genuinely has two
outcomes on the same reagents depending on temperature, so the test now
allows a shared reactant set only when the temperature windows are
provably disjoint.

Each of these is recorded in `CLAUDE.md` §8's Phase 8 note as well — that
is the authoritative copy; this list exists so the *order* and *reason* are
visible without reading commit-by-commit.

## 7. Known, accepted gaps

Flagged rather than fixed, because fixing them is a real engine change that
has not been asked for yet:

- **Gases cannot be poured between vessels.** A limewater test for CO₂
  produced elsewhere only works if both are mixed in the same container.
- **The engine has no amounts.** Adding excess HCl to a solution containing
  both silver and lead precipitates only one, because a reactant is
  consumed exactly once per resolution rather than by concentration. Same
  root cause blocks a real quantitative titration (§8 below).
*(The dilute-acid audit that used to sit here is finished — see §9.)*

## 8. Remaining / planned batches

Good fits for this engine, not yet written:

*(Nothing outstanding. Every topic identified as a good fit for this engine
has now been written — batches BS-1 to BS-21. Further BS content is
possible but would be extension rather than filling a known gap.)*

Deliberately **not** forced into this engine — different tooling needed,
not a content-writing problem:

- **Quantitative physical chemistry** (thermodynamics beyond simple ΔH,
  kinetics/rate laws, Nernst-equation electrochemistry). The engine
  tracks a *set* of species, never an amount, a rate, or a time — CLAUDE.md
  §6.6's "curated, not computed" rule for pH is the right call for an
  observable colour, but a rate constant is not an observable, it is a
  calculation. Needs a separate module, not reaction rules.
- **Quantum chemistry / bonding theory** (orbitals, hybridisation, MO
  theory, crystal field splitting). There is no reaction to run — the
  subject is *why*, not *what happens*. Closer to the molecular viewer than
  the bench.
- **Spectroscopy** (NMR, IR, MS, UV-Vis). Already out of scope per
  `CLAUDE.md` §10. The output is a spectrum, not a bench observation.
- **Quantitative titration** (calculating an unknown concentration from a
  titre). Reachable only once the engine tracks amounts — see §7's known
  gap.

---

*Add a new row (or a new `##` section for a new level/phase) at the end of
each batch, and update the snapshot line under the title.*

## 9. The dilute/concentrated acid audit

Adding concentrated sulfuric acid (batch BS-15) and concentrated nitric
acid (batch BS-18) exposed a set of older rules that named the dilute
reagents because the concentrated ones did not exist when they were
written. In several the *prose was already correct* — the benzene
nitration hazard block has always said "the concentrated acid mixture" —
so only the reagent ids disagreed with what the rules were teaching.

Switched, on the owner's instruction:

| Rule | Why concentrated is required |
|---|---|
| `rxn_nitration_benzene` | generating NO₂⁺ gives off water, so dilute acid never produces the electrophile |
| `rxn_nitration_toluene` | same |
| `rxn_nitration_nitrobenzene` | same |
| `rxn_halide_nacl_h2so4` | HCl only leaves as a gas if there is little water to dissolve it |
| `rxn_halide_nabr_h2so4` | **the trend depends on it** — only concentrated acid oxidises |
| `rxn_halide_nai_h2so4` | same, and most dramatically |
| `rxn_sulfonation_benzene` | needs concentrated or fuming acid |
| `rxn_dehydration_ethanol` | needs concentrated acid at ~170 °C |
| `rxn_esterification` (catalyst) | it removes water; supplying protons is a different job |

Switching these left a student who reaches for the wrong bottle with an
"isn't available in this version yet" dead end, so four `noReaction` rules
were added to answer that properly — `rxn_none_nacl_dilute_h2so4`,
`rxn_none_nabr_dilute_h2so4`, `rxn_none_nai_dilute_h2so4` and
`rxn_none_esterification_dilute`. Each explains that the concentrated
reagent is the one to use and why, which is the lesson the switch exists
to teach.

Deliberately **not** switched, because dilute is correct for them:
neutralisations, zinc displacement, acid rain on marble, liming, the
dichromate and permanganate oxidations of iron(II), ethanol oxidation to
ethanal, dissolving vanadium(V) oxide, and the ammonium fertilisers.

## 10. The second-source audit (BUILD_PHASE_2.md stage 2.1.1)

**Status: complete (2026-11-07).** All 389 original reactions were checked
in 16 batches — 315 sound as written, 74 corrected, with rules, chemicals
and one guided experiment added where the checking showed a gap. 83 of the
394 reactions now carry a `sources` entry. What could not be settled from
an opened page is listed under "Noted but not changed" in each batch, for
the teacher review in stage 2.1.5.

Every reaction was re-checked, 25 at a time in file order, for
products, equation balance, conditions, colours, precipitates, temperature,
pH and hazard text. Disagreements go to the project owner to decide;
nothing is changed silently.

**What counts as a second source.** Only a reference somebody actually
consulted, recorded in the reaction's `sources` array with what it confirms
(see `CLAUDE.md` §5). Claude cannot open printed books, so Claude records
web references with their links; book references are added by a person
who checked the book (stage 2.1.5). The existing `source` fields were
written alongside the content and have not been checked against the books
they name — `sources` is the evidence, `source` is the claim.

**Equation balance** is checked mechanically for every equation that can be
parsed (210 of 318 confirmed balanced at the start of the audit). The rest
contain words ("polymer", "starch") or unusual notation and are balanced by
hand as their batch comes up. That checker becomes part of the validator in
stage 2.1.2.

**One rule for temperatures**, agreed during batch 1: `tempDeltaC` assumes
equal volumes of the solutions as labelled. Values that disagree with
standard enthalpy data on that basis are corrected; the full set is
re-checked in stage 2.2, once the engine tracks amounts.

### Batch 1 — reactions 1–25

20 sound as written, 5 corrected (plus 1 found elsewhere). Owner approved
all recommendations on 2026-11-02.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_oxidation_mg_steam` | A vessel at 100 °C is boiling water, not steam: magnesium gives the hydroxide with water and burns to the oxide only in steam (chemguide). The rule showed the steam result. | Products → `mgoh2_s` + `h2_g`; equation, effects, hazard and explanation rewritten to teach water → hydroxide, steam → oxide. Id kept so nothing that refers to it breaks. |
| `rxn_gastest_co2_limewater` | "Nothing else in ordinary school chemistry does this" — false: sulfur dioxide also turns limewater milky. | Explanation now says so, and how the two gases are told apart. |
| `rxn_reaction_ca_water` | Explanation described a cloudy white suspension; effects had no precipitate, so the vessel looked clear. | `effects.precipitate` and a white colour added. Done in effects rather than with a new `caoh2_s` chemical, which would have created new "not available yet" combinations for no visible gain. |
| `rxn_precipitation_pbno3_ki` | Called plain mixing "the golden rain experiment"; golden rain is recrystallising the precipitate from hot water. | One sentence reworded. |
| `rxn_carbonate_na2co3_hcl`, `rxn_carbonate_caco3_hcl`, `rxn_neutralisation_naoh_h2so4` | Temperature rises of +5, +6 and +14 °C. Standard enthalpies give ≈ −2 kJ/mol for carbonate + acid, and for equal volumes of 1 M H₂SO₄ and NaOH the alkali runs out first. | +1, +1 and +7 °C. The H₂SO₄ explanation now says why the per-molecule doubling does not show up in the tube. |
| `rxn_reduction_nabh4_ethanal` *(outside batch 1)* | `CH₃CHO + [H] → C₂H₅OH` is unbalanced. | `+ 2[H]`. |

Confirmed and left alone: `rxn_neutralisation_hcl_naoh` (+7 °C) and
`rxn_neutralisation_cuo_hcl` (+8 °C) both match standard enthalpies; the
endothermic `rxn_carbonate_nahco3_hcl` matches in sign. Noted but not
changed: magnesium in copper(II) sulfate usually fizzes a little too, and
copper(II) oxide dissolves faster in warm acid.

Deferred for the owner: the four Grignard equations (`rxn_grignard_*`) are
written as net "after work-up" equations without the magnesium salt — a
common textbook shorthand, kept as it is.

Reactions with a `sources` entry after batch 1: 10 of 389.

### Batch 2 — reactions 26–50

19 sound as written, 6 corrected. Owner approved all recommendations on
2026-11-02.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_reduction_cuo_h2` | **Safety procedure in the wrong order.** Said to keep heating until the hydrogen is stopped; the correct procedure is to remove the burner and keep the hydrogen flowing until the tube cools, or air re-oxidises the hot copper. | `whatToDoInstead` rewritten. **No `sources` entry:** the evidence is an RSC practical sheet ("Reduction of copper(II) oxide by hydrogen") quoted in search results and a Purdue demonstration sheet, but neither page could be opened to check. A teacher should confirm against a printed practical guide in stage 2.1.5. |
| `rxn_electrolysis_molten_nacl` | "Down's cell" — it is the Downs cell, after James Cloyd Downs. The hazard said the cell runs "at over 800 °C"; the industrial cell adds calcium chloride and runs at about 600 °C. Pure NaCl does melt at 801 °C, so the vessel's `minTempC` is unchanged. | Hazard title, warning, `whatToDoInstead` and explanation corrected. The `source` string is left as written, since that is how the cited textbook may spell it. |
| `rxn_electrolysis_cuso4` | Called this "the reaction behind electroplating and refining", which use a copper anode that dissolves (the blue stays); this rule has an inert anode (oxygen forms, the blue fades). | Explanation now says the cathode half is shared and explains the difference. |
| `rxn_oxidation_cu_o2` | "Will not touch oxygen at room temperature" — copper reacts slowly, tarnishing and eventually forming a green patina. | Softened to "reacts only very slowly". |
| `rxn_precipitation_cacl2_na2co3` | Solubility rule omitted ammonium carbonate as an exception. | "Group 1 and ammonium". |
| `rxn_precipitation_agno3_ki` | Called comparing colours side by side "the only reliable way"; the confirmatory test is ammonia, which the lab already models. | Explanation now gives the ammonia test. |

Rusting (`rxn_corrosion_iron_rusting`) was balanced by hand — the checker
cannot read `·xH₂O`. Noted but not changed: brine electrolysis uses 1 M
salt; much more dilute solutions give some oxygen with the chlorine, but at
1 M chlorine is the main product.

Reactions with a `sources` entry after batch 2: 14 of 389.

### Batch 3 — reactions 51–75

19 sound as written, 6 corrected, 1 rule added. Owner approved all
recommendations on 2026-11-03.

**Second temperature rule**, agreed in this batch: a solid dissolving in
water assumes **10 g of solid in 100 mL of water**; a gas into a solution
assumes enough gas to use up the solution's reagent. All three rules now
live in `CLAUDE.md` §5. On the solid basis, four existing values were
already right — potassium nitrate −8, ammonium chloride −6, calcium
chloride +18, sodium hydroxide +25 °C — which suggests this is the basis
they were originally written on.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_dissolution_kno3`, and `kno3_s`'s description | Said potassium nitrate cools "less sharply than ammonium nitrate", contradicting the enthalpies quoted in the same entries: +34.9 against +25.7 kJ/mol, so it is the MORE endothermic per mole and about equal per gram. Ammonium nitrate gets colder only because far more of it dissolves. | Both texts now give the true reason. |
| `rxn_smoke_nh3_hcl` | The white smoke needs hydrogen chloride as a GAS; the rule used 1 M hydrochloric acid solution, in which ammonia simply dissolves and is neutralised — and the explanation itself said "no water involved anywhere". | Reactant changed from `hcl_1m` to `hcl_g` (made in the lab from salt and concentrated sulfuric acid); explanation says why both must be gases. |
| *(new)* `rxn_neutralisation_nh3_hcl_aq` | Without it, ammonia into dilute acid would have become an "isn't available yet" dead end. | Added: NH₃ + 1 M HCl → ammonium chloride solution, +21 °C (ΔH −86.6 kJ/mol from OpenStax, on the gas basis above), pH 4.6, no smoke. Engine checked: dilute acid neutralises; two gases smoke, including after the salt + concentrated sulfuric acid route. |
| `rxn_dissolution_cacl2` | "The chemistry inside a reusable hand warmer" — calcium chloride is used in single-use hot packs; reusable warmers crystallise sodium acetate. | Corrected; the road-salt sentence softened to "helps". |
| `rxn_slaking_quicklime` | Showed clear liquid, though most of the calcium hydroxide stays as a white paste (the same gap as calcium + water in batch 1); +40 °C. | White paste added as the precipitate; +27 °C on the solid basis (ΔH −64.5 kJ/mol from OpenStax). |
| `rxn_dissolution_nh4no3` | −15 °C is about double the value for 10 g in 100 mL. | −8 °C; explanation now says cold packs use it because it is so soluble. |
| `rxn_decomposition_nahco3` | "Turns baking soda into washing soda" — washing soda is the decahydrate; heating leaves anhydrous sodium carbonate. | Reworded. |

Noted but not changed: the temporary-hardness rule shows limescale forming
only at 100 °C, while real kettles and hot-water pipes scale up below
boiling. The sources that could be opened did not settle a temperature, so
the condition is left as it is. "Carbon dioxide itself is not poisonous"
(`rxn_combustion_carbon`) is kept as a fair school-level statement.

Reactions with a `sources` entry after batch 3: 21 of 390.

### Batch 4 — originally reactions 76–100 (file positions 77–101)

18 sound as written, 7 corrected, 1 chemical and 1 rule added. Owner
approved all recommendations on 2026-11-03.

**Temperatures of a solid reacting with a solution — deferred.** No basis
gives honest numbers here without amounts: magnesium using up all of a 1 M
acid would warm it by about 56 °C, a small ribbon in excess acid by far
less. Agreed: leave every such value as it is (including batch 1's metal +
acid and displacement reactions) and work them out in stage 2.2. Recorded
in `CLAUDE.md` §5.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_displacement_zn_agno3`, `rxn_displacement_zn_pbno3`, `rxn_displacement_zn_feso4`, `rxn_displacement_mg_feso4` | Taught that a bigger electrode-potential gap means a FASTER reaction ("a set of visible speeds"). E° says whether a reaction can go and how much energy it releases, never how fast (chemguide). | All four reworded to teach feasibility and energy, with rate named as a separate question. |
| `rxn_prep_chlorine_mno2` | Used 1 M hydrochloric acid; the preparation needs concentrated acid, as the rule's own hazard text already said. | **New chemical `hcl_conc`** (about 36%, 12 M, density 1.18 — Wikipedia), on the shelf for FSc/BS; the rule now uses it. **New rule `rxn_none_mno2_dilute_hcl`** answers the dilute acid honestly, mirroring §9's sulfuric acid rules. Its `source` says plainly it is awaiting a printed-source check. Engine checked: concentrated + heat → chlorine; cold → "needs heating"; dilute → no change. |
| `rxn_dehydration_cuso4` | Turned white at 100 °C; the last water leaves at about 200 °C. | `minTempC` 100 → 200 (the burner reaches 500 °C for a dry solid, so it stays reachable); explanation gives the three steps. |
| `rxn_dehydration_cocl2`, `rxn_hydration_cocl2` | Said cobalt chloride paper is reusable "in a way copper sulfate is not". Both are reusable; cobalt chloride needs only gentle warmth. | Reworded. |
| `rxn_displacement_mg_feso4` | Magnesium "bolted to ships' hulls" — ships at sea use zinc or aluminium; magnesium protects buried pipelines and fresh-water boats. | Corrected (Wikipedia, Galvanic anode). |
| `rxn_group2_caco3_decomposition` | "A Bunsen burner will not manage it however long you leave it" — strongly heating a chip in a roaring Bunsen flame is a standard class practical; only a glass tube cannot reach 900 °C. | Reworded. **No `sources` entry:** the RSC practical page would not open, so the evidence is search results only — for a teacher to confirm. |
| `rxn_electrolysis_agno3` | Promised "a bright, even layer" of silver; real silver plating uses a cyanide-complex bath, and plain silver nitrate tends to give loose crystals. | Explanation and cathode observation softened. Lowest-confidence change in the batch: Wikipedia confirms cyanide baths, but the "loose crystals" detail rests on practitioners' accounts found by search. |

Not adding, though it came up: a rule for concentrated ammonia with
concentrated hydrochloric acid. Mixing the two solutions in one vessel is a
violent neutralisation, not the two-gases-meet smoke demonstration; that
needs gases moving between vessels (stage 2.3).

Reactions with a `sources` entry after batch 4: 29 of 391.

### Batch 5 — originally reactions 101–125 (file positions 103–127)

22 sound as written, 3 corrected, 1 chemical added. Owner approved all
recommendations on 2026-11-03.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_decomposition_kmno4` | **Could never fire.** It heated the 0.02 M solution to 240 °C, but a vessel holding liquid cannot pass 100 °C — and chemically it is the dry solid that decomposes. | **New chemical `kmno4_s`** (purplish-black crystals, 158.03 g/mol, density 2.7 — Wikipedia), on the shelf for FSc/BS; the rule now uses it. Engine checked: decomposes at 250 °C, "needs about 240 °C" at 150 °C, and the solution no longer offers a reaction it cannot reach. |
| `rxn_addition_ethene_bromine` | With bromine WATER, most of the product is 2-bromoethanol rather than 1,2-dibromoethane; the orange still disappears (chemguide). | One sentence added; the simple equation is kept, as chemguide says it can be quoted at this level and the guided experiment depends on it. |
| `rxn_prep_ethyne_carbide` | Showed clear liquid; the calcium hydroxide left is mostly a white sludge — the same gap as batches 1 and 3. | White suspension added to the effects. |

Noted but not changed: at the end of the permanganate titration
(`rxn_permanganate_oxidises_iron2`) the app shows "very pale pink", while
the iron(III) formed probably makes the solution look pale yellow. No
opened source settled it — left for the teacher review in stage 2.1.5.

Reactions with a `sources` entry after batch 5: 32 of 391.

### Batch 6 — originally reactions 126–150 (file positions 128–152)

20 sound as written, 5 corrected, 1 small clause removed, 1 chemical and
1 rule added. Owner approved all recommendations on 2026-11-03.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_bromination_benzene` | **Wrong reagent.** Used bromine WATER with an iron(III) bromide catalyst; benzene is brominated by bromine itself with an iron catalyst (chemguide), and water destroys the catalyst — so adding iron(III) bromide to bromine water and benzene gave bromobenzene, which would not happen. | **New chemical `br2_l`** (liquid bromine: dark red-brown, density 3.10 — Wikipedia), on the shelf for FSc/BS; the rule now uses it, and its explanation says why bromine water will not do. **New rule `rxn_none_benzene_bromine_water`**: no reaction, the orange just moves into the benzene layer, with or without the catalyst. Engine checked all four combinations, and ethene still decolourises bromine water. Medium confidence on the water-destroys-the-catalyst point, which rests on search results; the new rule's `source` says so. |
| `rxn_hydrogenation_benzene` | Called the harsher conditions "the best measure" of benzene's stability; the measure is the enthalpy of hydrogenation (−208 against an expected −360 kJ/mol, about 150 kJ/mol delocalisation energy — chemguide). Also said ethene hydrogenates over nickel "at ordinary temperatures", contradicting the lab's own heated ethene rule. | Rewritten around the enthalpy figures. |
| `rxn_elimination_bromoethane_naoh` | "Nothing about the reagents predicts which — only the solvent does." The type of halogenoalkane matters most, and a primary one like bromoethane gives mainly substitution even in ethanol (chemguide). | Rule kept (the syllabus example, and some ethene does form); explanation now names all four factors and says the ethene is only part of the product. |
| `rxn_sulfonation_benzene` | Called benzenesulfonic acid "precisely the structure of a detergent"; real detergents are sulfonated LONG-CHAIN alkylbenzenes (Wikipedia). | Reworded. |
| `rxn_hydration_ethene` | "This is how most industrial ethanol is made — not by fermentation." Most ethanol today comes from fermentation; the US no longer uses the ethene route (Wikipedia). | Reworded: which route is cheaper depends on oil and crop prices. |
| `rxn_hydrogenation_ethyne` | Linked stopping at the alkene to "how partially hydrogenated fats came about" — those come from oils, not alkynes. | Clause removed. |

Left as they are for now, by agreement: phenol is "about five orders of
magnitude" more acidic than ethanol (nearer six — change once a source for
ethanol's pKa has been opened), and Tollens' "only an aldehyde does this"
(fructose also gives a mirror — better handled in the sugars batch).

Reactions with a `sources` entry after batch 6: 38 of 392.

### Batch 7 — originally reactions 151–175 (file positions 154–178)

20 sound as written, 5 corrected (one of them in `chemicals.json`). Owner
approved all recommendations on 2026-11-04.

| Reaction / chemical | Finding | Resolution |
|---|---|---|
| `rxn_urea_synthesis` | Repeated the "Wöhler myth": that making urea from "two lifeless minerals" ended vitalism. Wöhler made urea from ammonium cyanate, not CO₂ + NH₃, and the claim that it ended vitalism is a textbook myth (Wikipedia). | History sentence rewritten. The industrial chemistry was already right. |
| `fat_l` (chemical), `rxn_saponification_fat` | Glyceryl tristearate was recorded as a pale yellow LIQUID; it is a white solid melting at 54–72.5 °C (Wikipedia), and the lab's own `rxn_none_bromine_saturated_fat` already says "the fat is solid at room temperature". Saponification also called itself "the oldest deliberate chemical reaction there is". | State → solid, colour → white, pH → none (a solid); description and source updated; id kept so the five rules that use it are untouched. "One of the oldest". Engine checked: saponification and the bromine test behave as before. |
| `rxn_anhydride_from_acyl_chloride` | Used sodium ethanoate SOLUTION; ethanoyl chloride and the anhydride are both destroyed by water, so the real preparation is done dry (Wikipedia). | Honest note added, in the same style as the PCl₅ entry, rather than a new chemical. |
| `rxn_hydrolysis_starch` | Called the links between sugars "ester-like"; they are glycosidic links, an ether-type bond (Wikipedia). | Reworded; the point that water splits them stands. |
| `rxn_solvay_precipitation` | "Into washing soda" — the process makes sodium carbonate (soda ash); washing soda is its hydrate. | Reworded, matching batch 5's fix to `rxn_decomposition_nahco3`. |

Reactions with a `sources` entry after batch 7: 41 of 392.

### Batch 8 — originally reactions 176–200 (file positions 179–203)

20 sound as written, 3 corrected, 2 rules added, 1 guided experiment
corrected. Owner approved all recommendations on 2026-11-05.

| Reaction / experiment | Finding | Resolution |
|---|---|---|
| `rxn_ligand_exchange_cobalt_to_blue`, and **`exp_cobalt_chloride_equilibrium`** | Used 1 M HCl. The blue tetrachloro complex needs CONCENTRATED hydrochloric acid, because only that supplies enough chloride (chemguide); dilute acid just dissolves the crystals pink. The guided experiment's objective, expected result and safety note already said "concentrated", but its reagent list and step 2 used the 1 M acid — so the step "worked" in a way a real tube would not. | Rule switched to `hcl_conc`. Experiment reagent list, step 2's chemical, instruction, hint and wrong-action text switched to match. **New rule `rxn_dissolution_cocl2_dilute_hcl`**: dilute acid dissolves the crystals to a pale pink solution. Checked by running the experiment's own sequence through the real actions code: pink crystals → deep blue with concentrated acid → pale pink with water. |
| `rxn_ligand_exchange_cu_chloride` | The same, and its own explanation said "this needs concentrated hydrochloric acid". | Switched to `hcl_conc`. **New rule `rxn_none_cuso4_dilute_hcl`**: the solution stays blue in dilute acid. |
| `rxn_acidrain_attacks_marble` | Said marble "fizzes away in exactly the same manner" in sulfuric acid. It starts and then almost immediately stops, because the sparingly soluble calcium sulfate coats the chips (chemguide; Wikipedia). | Explanation rewritten; the coating is also what flakes the stone on a building. |

Noted but not changed:
- `rxn_test_nickel_dmg`: the standard test usually adds a little ammonia to take up the acid released. The page opened (Wikipedia, Dimethylglyoxime) did not state the conditions, so this waits for the teacher review.
- `rxn_soap_temporary_hard_water` lists sodium hydrogencarbonate as a solid product, though it stays dissolved; fixing it would need a new chemical for little gain.
- Adding water to most solutions (for example `nacl_aq` + `water_distilled`) gives "not available yet", because dilution is not modelled as a reaction. This is app-wide, not a data error; it belongs with stage 2.2's amounts.

Reactions with a `sources` entry after batch 8: 47 of 394.

### Batch 9 — originally reactions 201–225 (file positions 206–230)

19 sound as written, 6 corrected, 1 chemical added, 1 "no reaction" rule
turned into a reaction. Owner approved all recommendations on 2026-11-05.

| Reaction / chemical | Finding | Resolution |
|---|---|---|
| `rxn_nitration_phenol` | Used DILUTE nitric acid to make 2,4,6-trinitrophenol. Dilute acid gives 2- and 4-nitrophenol; more nitro groups need concentrated acid (Wikipedia, Phenol). Also called the product "thousands of times" more acidic than phenol; the pKa values (0.38 against 9.95) make it billions of times. | Reactant → `hno3_conc`; explanation now says what dilute acid gives and corrects the acidity. Phenol + dilute nitric acid is now an honest "not available yet", logged as an unknown pair, until a nitrophenol chemical is written in a later content batch. |
| `rxn_none_nabh4_ethanoic_acid` → **`rxn_nabh4_destroyed_by_acid`** | A "no reaction" rule, so the app said "No observable change" — but an acid destroys sodium borohydride and hydrogen fizzes off (Wikipedia). What does hold is that the acid is not reduced. | Turned into a reaction: NaBH₄ + CH₃COOH + 3H₂O → CH₃COONa + H₃BO₃ + 4H₂ (balanced by hand), with a flammable-gas hazard; the chemoselectivity lesson is kept. **New chemical `h3bo3_aq`** (boric acid solution, with a structure drawing and 3D model). `nabh4_aq`'s description now says the acid is not reduced, rather than "left completely alone". The id changed because the rule is no longer a "none"; nothing else referred to it. |
| `rxn_reduction_nitrobenzene_aniline` | Used 1 M HCl; the method is tin with CONCENTRATED hydrochloric acid under reflux, then sodium hydroxide to free the amine from its salt (chemguide). | Reactant → `hcl_conc`; explanation gives both stages. |
| `rxn_reduction_lialh4_acid` | Reacted lithium aluminium hydride with aqueous ethanoic acid; LiAlH₄ reacts violently with water, and the real reduction is done in dry ether (Wikipedia). | Honest note added, in the style of the PCl₅ entry. |
| `rxn_bromination_phenol_water` | Said benzene will not touch bromine water "without iron(III) bromide to help" — since batch 6 the lab correctly says it needs pure bromine, catalyst or not. | Sentence updated. |
| `rxn_vanadium_v_to_iv` | Said any vanadium solution drifts back to blue in air "whatever you did to it"; only the reduced +2 and +3 states are re-oxidised (chemguide). | Narrowed. |

A web search on the phenol point was refused (it named an explosive); the
fact was confirmed instead from Wikipedia's article text, fetched directly.

Reactions with a `sources` entry after batch 9: 52 of 394.

### Batch 10 — originally reactions 226–250 (file positions 231–255)

20 sound as written, 5 corrected (one of them also in `chemicals.json`,
`molecules3d.json` and a structure drawing). Owner approved all
recommendations on 2026-11-05.

| Reaction / chemical | Finding | Resolution |
|---|---|---|
| `rxn_azo_coupling_aniline`, `azo_dye_red_s` | **Wrong colour.** 4-aminoazobenzene was shown and described as deep red; it is Aniline Yellow — a yellow azo dye (an orange powder) and the first azo dye ever made, in 1861 (Wikipedia). | Colour → yellow in the chemical record, the reaction's colour and precipitate, the explanation, the structure drawing's label and the 3D model's note; the explanation now names the dye and its history. The id keeps "red" so nothing that refers to it breaks. |
| `rxn_diazonium_ki` | Said chloride, bromide and cyanide "all work the same way" as iodide; they need copper(I) salts — the Sandmeyer reaction (Wikipedia). | Corrected, with the reaction named. |
| `rxn_period3_sio2_naoh` | Put phosphorus "two places along" from silicon — it is the next element. Dissolved sand in 1 M alkali, though its own hazard says hot concentrated alkali is needed (Wikipedia). | "The very next element"; honest note that 1 M alkali attacks sand only very slowly. |
| `rxn_permanganate_alkaline_fe2` | Said "every one of those half-equations needs" hydrogen ions; the step to +6 (MnO₄⁻ + e⁻ → MnO₄²⁻) needs none. | Reworded: the deeper reductions are the ones that need hydrogen ions or water. |
| `rxn_diazotisation_aniline` | Called the product "an amine with two nitrogens on the ring"; it is a diazonium ion. | Reworded. |

Ionic equations for the vanadium, chromium and permanganate reductions in
this batch were balanced by hand, since the checker cannot read them.

Reactions with a `sources` entry after batch 10: 55 of 394.

### Batch 11 — originally reactions 251–275 (file positions 256–280)

22 sound as written, 3 corrected (four rules touched). Owner approved all
recommendations on 2026-11-07.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_polymerisation_chloroethene`, `rxn_polymerisation_phenylethene`, `rxn_polymerisation_tetrafluoroethene` | All three used a Ziegler–Natta catalyst, which is for polymers of 1-alkenes such as ethene and propene. PVC, polystyrene and PTFE are made by FREE-RADICAL polymerisation, started by an initiator (Wikipedia, on each polymer and on Ziegler–Natta). | Condition switched to `na2s2o8_aq` (sodium persulfate, a radical initiator — Wikipedia — already on the BS shelf, the same level as these rules); each explanation now says so and notes that an initiator, strictly, is used up in a trace. `na2s2o8_aq`'s description gains one sentence on this use. Ethene and isoprene keep Ziegler–Natta, which is right for them. Engine checked. |
| `rxn_hydrolysis_polyester` | Used 1 M alkali although its own hazard says hot concentrated alkali is needed (the same pattern as sand in batch 10). | Honest note added. |

Side effect worth knowing: vinyl chloride, styrene or tetrafluoroethene
with the Ziegler–Natta catalyst now give "not available yet" and are logged,
rather than wrongly polymerising. A "no reaction" rule could teach that
the catalyst does not work for them, but no opened source said so
directly, so it is left for a later content batch.

Noted but not changed: `rxn_dye_on_fabric` calls its azo dye "a direct
dye", which is doubtful for so small a molecule, though the lesson (no
bond forms, so it can wash out) stands; and the chlorosilane entries
explain silicon's easy hydrolysis with "empty d orbitals", the standard
school explanation even though modern texts prefer the size argument.

Reactions with a `sources` entry after batch 11: 59 of 394.

### Batch 12 — originally reactions 276–300 (file positions 281–305)

23 sound as written, 2 corrected (explanations only). Owner approved all
recommendations on 2026-11-07.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_copper_self_reduction` | Said copper "needs only a wood fire's temperature", so it was smelted thousands of years before iron and "the Bronze Age came first for chemical reasons". Copper was the first metal smelted, but campfires are about 200 °C too cool — it probably first happened in pottery kilns, with charcoal (Wikipedia, Smelting). Self-reduction of sulfide ores is the industrial route, not the origin story. | History sentences rewritten; the chemistry is unchanged. |
| `rxn_calcination_aloh3` | Said heating to 300 °C gives the hard, heat-resistant alumina used for linings and abrasives; the water starts leaving at a few hundred degrees, but that alumina is made at about 1200 °C (Wikipedia, Bayer process: about 1470 K). | `minTempC` kept (water does start leaving there); explanation now gives the real temperature for the hard form. |

Noted but not changed: `rxn_decomposition_polythene_hot` promises "a
black char", though polyethylene breaks down mostly to vapour and leaves
little char — not settled by the source opened, so left for the teacher
review; `rxn_none_silicone_hot` shows silicone unchanged at 350 °C, roughly
where it too starts to degrade, though far more slowly than polythene.

Reactions with a `sources` entry after batch 12: 61 of 394.

### Batch 13 — originally reactions 301–325 (file positions 306–330)

21 sound as written, 4 corrected. Owner approved all recommendations on
2026-11-07.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_anodising_aluminium` | **Data error:** the cathode's `product` was the anodised aluminium itself, though hydrogen forms there; and the rule had no electrolyte, so it fired on bare aluminium with the power on. Real anodising is done in sulfuric acid, which releases hydrogen at the cathode (Wikipedia). | Reactants gain `h2so4_1m`; products gain `h2_g` (and keep the acid, which is not used up); cathode product → `h2_g`; anode now attracts sulfate; overall equation 2Al + 3H₂O → Al₂O₃ + 3H₂; pH 1. Engine checked: anodises in acid, "no change" without it. |
| `rxn_decomposition_hgo` | Decomposed at 400 °C; mercury(II) oxide decomposes above 500 °C (Wikipedia). | `minTempC` 400 → 500. The burner takes a dry solid to exactly 500 °C, so it stays reachable; engine checked at 450 and 500 °C. |
| `rxn_electroplating_silver` | Promised a mirror-bright coat from plain silver nitrate — the claim already softened for silver nitrate electrolysis in batch 4. Industry plates silver from a cyanide bath (Wikipedia). | Explanation and cathode observation reworded to match batch 4. |
| `rxn_electroless_copper_plastic` | Said copper deposits "wherever the solution touches — conductor or not"; the plastic is first primed with a palladium catalyst, and methanal does the job in alkali (Wikipedia). | Honest note added. |

Noted but not changed: `rxn_agbr_dissolves_conc_ammonia` reuses the
`agnh3_aq` record, whose formula reads [Ag(NH₃)₂]Cl although bromide is
the ion left in solution — cosmetic, and fixing it would need a separate
record.

Reactions with a `sources` entry after batch 13: 65 of 394.

### Batch 14 — originally reactions 326–350 (file positions 331–355)

23 sound as written, 2 corrected (wording only). Owner approved both on
2026-11-07. The cleanest batch of the audit.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_qa_group4_manganese` | Called manganese sulfide's buff pink "the only sulfide here that is not black", though the lab's own `rxn_qa_group4_zinc` makes white zinc sulfide in the same group. | Reworded: white zinc, buff pink manganese, black nickel and cobalt. |
| `rxn_bromine_unsaturated_oil` | Said the iodine number "is how the unsaturation of a cooking oil is quoted on a label"; it is a laboratory measure of the unsaturation of fats and oils (Wikipedia). | Reworded. |

Noted but not changed: `rxn_qa_phosphate_molybdate` gives the yellow
precipitate at once, though the usual method warms it (not settled by an
opened source); the emulsion and Sudan III lipid tests now use the fat
that batch 7 correctly made a solid, and Sudan's "fat layer" wording is a
little loose for a solid but the result stands. The emulsion test's colour
shares a hex with polythene, but the notebook names a colour from the
rule's own products first, so it correctly reads "milky white".

Reactions with a `sources` entry after batch 14: 66 of 394.

### Batch 15 — originally reactions 351–375 (file positions 356–380)

19 sound as written, 6 corrected (five findings, one covering two rules). Owner approved all
recommendations on 2026-11-07.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_ninhydrin_glycine` | **Data error in the product record:** `ruhemann_purple_aq` had the formula "C18H9N O6" (a stray space and two oxygens too many) and a molar mass of 335.27 worked out from it. Its 2D drawing and 3D model showed two plain benzene rings joined through N with one O each (12 C, 2 O). Ruhemann's purple is two indane-1,3-dione units joined through the nitrogen: C₁₈H₉NO₄, 303.3 (PubChem CID 71260940, matching the structure German Wikipedia's *Ninhydrin* describes). | Formula → C18H9NO4, molar mass → 303.27. SVG redrawn and 3D model rebuilt with the real skeleton (18 C, 1 N, 4 O; hydrogens not drawn, like the ninhydrin model). |
| `rxn_qa_phosphate_molybdate_acid` | Equation did not balance (H 15 vs 36, charge −21 vs 0). | 21H⁺ added to the left, as the inorganic rule already shows its H⁺. |
| `rxn_molisch_carbohydrate`, `rxn_none_molisch_amino_acid` | Said "EVERY carbohydrate" / "any carbohydrate at all" responds; trioses and tetroses do not (Wikipedia). | Reworded to "almost every", naming the exceptions; a negative now means "almost certainly" no carbohydrate. |
| `rxn_edta_displaces_ammonia_cu` | Said "Both ligands bind through nitrogen"; EDTA binds through two amines and four carboxylates (Wikipedia). And `resultPH` 6, though the reaction frees ammonia into a solution already at pH 11 — an ammonia–ammonium buffer sits near pH 9 (pKa 9.25). | Explanation rewritten around EDTA's two-nitrogen, four-oxygen grip; `resultPH` 6 → 9. |
| `rxn_edta_hardness_ca` | Said adding EDTA "until the water stops being hard" measures hardness — nothing visible marks that moment without an indicator (Wikipedia, *Complexometric titration*). | Eriochrome Black T named as what shows the end point. |

Noted but not changed, for the teacher review: the copper–EDTA complex
is named "deep blue" like the ammonia complex it replaces, though it is
believed to be a paler blue (no opened page settles it); DNA re-pairs
best on slow cooling, which "Cool it and the helix rebuilds itself" does
not say; the ninhydrin rule's `bubbles: true` is probably more fizzing
than the small amount of carbon dioxide gives; and the DNA-derived
phosphate gives its yellow precipitate unwarmed, the same open question
as in batch 14.

Reactions with a `sources` entry after batch 15: 75 of 394.

### Batch 16 — originally reactions 376–389 (file positions 381–394)

The last batch, 14 reactions: 8 sound as written, 6 corrected. Owner
approved all recommendations on 2026-11-07.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_cisplatin_formation` | Called transplatin cisplatin's "mirror-arrangement" — cis and trans are geometric isomers, not mirror images — and "medically worthless" (Wikipedia: far less impact on medicinal chemistry). | "The other arrangement … of little use as a drug." |
| `rxn_cisplatin_binds_dna` | Said transplatin "cannot make the second bond"; it does bind DNA, but cannot form the 1,2-intrastrand cross-link between neighbouring bases (Wikipedia, *Cisplatin*). | Reworded to say exactly that. |
| `rxn_sncl2_reduces_fe3` | "Confirm the iron(II) with thiocyanate" — thiocyanate detects iron(III); the missing blood red shows iron(III) is gone, not that iron(II) is there. | Reworded. |
| `rxn_pbo2_oxidises_hcl` | "The roof of a church is lead(II)" — a lead roof is lead metal. | "Almost every lead compound you will meet is lead(II); lead(IV) is a laboratory oxidising agent." |
| `rxn_decomposition_hi_heat` | `resultPH` 7, and "the molecule has come apart" — hydrogen iodide decomposes only partly, to an equilibrium with hydrogen and iodine (Bodenstein), so most of the acid gas is still in the tube. | `resultPH` → null, like the other gas and solid decompositions; explanation says only some molecules split and why. |
| `rxn_catalysis_persulfate_iodide` | "Add starch to see the iodine appear", though the brown iodine is already showing. | "Add starch and the brown turns blue-black, confirming that it is iodine." |

Noted but not changed, for the teacher review: cisplatin with DNA gives
an off-white precipitate at once, though the drug must first lose a
chloride to water (slow, per Wikipedia) and no opened page describes a
visible solid; strontium carbonate's 1290 °C is not confirmed by an
opened page (Wikipedia gives only decomposition on melting, 1494 °C);
strontium and barium carbonate, like calcium carbonate, need far more
than the burner's 500 °C, so a student cannot trigger them; lead(IV)
oxide is usually shown with concentrated hydrochloric acid, and this rule
uses 1 M; and `ptcl4_aq` is "pinkish brown" where Wikipedia calls the
salt reddish orange (the solution's colour is not given).

Reactions with a `sources` entry after batch 16: 83 of 394. **The audit is complete.**

## 11. Validator chemistry checks (BUILD_PHASE_2.md stage 2.1.2)

`npm run validate` now reports **errors** (they fail the build, and CI
runs it) separately from **warnings** (for a person to look at). It
checks equation balance (atoms and charge), colour names against their
hex codes, a GHS pictogram for every hazard word
(`src/data/ghs-hazards.json`, checked against Wikipedia's *GHS hazard
pictograms*), pH on the 0–14 scale (concentrated acids may go to −1), and
that every level tag is matric, fsc or bs.

The first run found five unbalanced equations that the audit had missed,
because the audit's own parser could not read them. Owner approved the
fixes and the warning clean-ups on 2026-11-08.

| Reaction | Finding | Resolution |
|---|---|---|
| `rxn_qa_nitrate_brown_ring` | Second step `Fe²⁺ + NO → [Fe(H₂O)₅(NO)]²⁺` left out the water ligands (H 0 → 10, O 1 → 6). | `[Fe(H₂O)₆]²⁺ + NO → [Fe(H₂O)₅(NO)]²⁺ + H₂O`, as Wikipedia's *Nitrate test* writes it; `sources` added. |
| `rxn_grignard_methanal`, `_ethanal`, `_propanone`, `_co2` | Ended at "(after work-up)" with Mg and Br lost. | Both steps written out: addition to the magnesium alkoxide (or carboxylate), then hydrolysis to the product + Mg(OH)Br. |
| `rxn_tollens_ethanal` | Ended "+ ...". | Completed: `CH₃CHO + 2[Ag(NH₃)₂]⁺ + 3OH⁻ → CH₃COO⁻ + 2Ag + 4NH₃ + 2H₂O`. |
| `rxn_electroless_copper_plastic` | Had the word "base" in it. | `Cu²⁺ + HCHO + 3OH⁻ → Cu + HCOO⁻ + 2H₂O`. |
| six dissolution rules | "+ water" on the left only. | Water written over the arrow: `NaOH(s) →(water) NaOH(aq)`. |
| `cementite_s` | Named "pale grey" on a mid grey. | "grey". |

Left as warnings (28): 25 equations that genuinely are words (biochemical
tests, polymers, clay, DNA) and need checking by hand; two yellows that
share a hex with a differently named yellow (`chi3_s` and `fe_edta_aq`,
called "pale yellow", share hexes with chemicals called "bright yellow" —
the notebook is still right, because a reaction names colours from its own
products first); and `starch_iodine_aq`, whose only hazard, staining,
carries no GHS pictogram.

## 12. Golden notebook sentences (BUILD_PHASE_2.md stage 2.1.3)

`tests/golden/notebook-sentences.json` holds the exact sentence the
notebook writes for each of the 394 reactions, with its conditions met,
plus — for the 136 rules that have conditions — the sentence a student
reads when they are not ("needs to reach about 900 °C", "needs an electric
current", "needs to be kept below about 5 °C"). It also records which
rules fired, so a rule quietly overtaken by another shows up even when the
words match. `npm test` fails on any difference; an intended change is
approved with `npm run golden:update` and committed with the change.

Generating the first snapshot confirmed every reaction fires as itself
when its conditions are met, and every `noReaction` rule answers as
itself. Five "not met" sentences are not "needs …" messages, and all five
are correct behaviour: too warm, nitrous acid and the diazonium salt
decompose by their own rules; catalase too hot is answered by the
denatured-enzyme rule; and phenol with alkali reacts on its own when the
coupling is too warm.

### Not every solid is a precipitate (owner approved 2026-11-10)

The notebook called every solid in `effects.precipitate` "a precipitate".
Read one by one, 77 of the 141 are not: a precipitate is a solid forming
out of a solution, and these were metal deposited on zinc or a cathode,
rust, molten metals, smoke, residues left on heating, polymers, ceramics
and slags. An engine change approved by the owner (the field stays, so the
UI draws exactly as before) adds a curated `effects.solidKind` that picks
the notebook's opening words — see `CLAUDE.md` §5.

| Kind | Opening words | Rules |
|---|---|---|
| `deposit` | A deposit formed: | 14 — metal displacement onto zinc, iron and magnesium; copper and silver on a cathode; the silver mirror; electroless copper; zinc condensing |
| `coating` | A coating formed: | 4 — rust, copper's black oxide layer, the zinc bloom on galvanised iron, rust spreading on scratched tinplate |
| `liquid` | A liquid formed: | 5 — molten sodium and aluminium from electrolysis, blast furnace iron, thermite iron, mercury from heated mercury(II) oxide |
| `smoke` | A solid formed in the air: | 2 — ammonium chloride smoke, soot from burning benzene |
| `solid` | Left in the vessel: | 52 — residues after heating, hydrated and anhydrous salts, burnt metals, polymers, rubber, glass, clay and ceramics, cement, slags |

The other 64 stay precipitates. The golden test failed on exactly these 77
sentences and no others; they were read and re-approved. Strontium and
barium carbonate's "a white solid left behind" became "white strontium
oxide" and "white barium oxide", so the new opening does not say "left"
twice.

Still open, for the UI phase: the label the bench draws under a vessel
reads "{colour} solid — {name}" for every one of these, including the
molten metals.

## 13. "This looks wrong" reports (BUILD_PHASE_2.md stage 2.1.4)

Every notebook line a reaction rule produced — one that ran, one that
answered "No observable change", or one held back by a condition — now
carries a small **This looks wrong** link. It opens a box for an optional
note and a **Send to teacher** button.

What is saved, to `reports.json` in the data folder (File > Open data
folder), is captured at the moment the line was written, not when the
student clicks: the rule id(s), the exact sentence they read, and the
vessel's contents, volume, temperature, heat setting, current and pH,
plus their note, the time and the app version. Lines with no rule at all
have no link, because those combinations are already logged
automatically to `unknown-pairs.json`.

The report travels through a fifth bridge function (`reportProblem`), and
`main/validate.js` checks every field — real reaction and chemical ids
only, the note capped at 500 characters, nothing extra. The file holds up
to 1000 reports and then asks for it to be collected; a damaged file is
set aside, never deleted.

How to use it: collect `reports.json` from each lab PC with
`unknown-pairs.json`, and put each report through the same review as the
second-source audit (§10). A report is a lead, not a verdict — the
student may be the one who is wrong, and that is worth knowing too.

## 14. Teacher review and self-review (BUILD_PHASE_2.md stage 2.1.5) — self-review done 2026-12-15

The review pack for the two teachers is a shared document:
[ChemLab teacher review pack](https://claude.ai/artifact/FT3H4HsYwxXysZusGrc4Zp)
(private until the owner shares it). It can be printed or exported to
Word or PDF.

**The 30 reactions, and why these.** There is no usage data (the app
collects none), so "most used" means the reactions the guided experiments
actually demonstrate — every student running those experiments triggers
them — plus the textbook staples a student is most likely to try in Free
Lab. BS-only rules are left out because both reviewers are school
teachers.

- Matric teacher, M1–M21: neutralisation; lead iodide; zinc and
  magnesium with acid; zinc into copper sulfate; marble chips with acid;
  the limewater test; silver chloride and barium sulfate precipitates;
  copper(II) and iron(III) hydroxides; burning magnesium; chlorine
  displacing bromine; electrolysis of water and of copper sulfate;
  rusting; washing soda and soap with hard water; the ammonium test;
  starch–iodine; dehydrating cobalt chloride.
- FSc teacher, F1–F9: thiocyanate; Fehling's with glucose; biuret;
  denaturing albumin; bromine water with ethene; polymerising ethene;
  aluminium hydroxide in alkali; cobalt chloride with concentrated acid;
  electrolysis of silver nitrate.

Each entry shows what to mix, the exact notebook sentence (from
`tests/golden/`), the explanation and the cited source, and the answer
sheet asks for a verdict plus the book, edition and page. Teachers also
run the 13 Matric and FSc guided experiments once each, which covers the
"no change" comparison rules. The pack also carries the 16 open questions
from §10 (7 for the school teachers, 9 optional ones for a BS teacher).

**When the answers come back:** a confirmed reaction gets a `sources`
entry with the book, edition and page and no `url` (the CLAUDE.md §5 rule
for printed books, entered from the teacher's own record); a "wrong"
goes through the same review as the audit; and both are logged here.

**Found while preparing the pack, not changed:**
- The notebook never says when a colour **disappears**. "Colourless" is
  deliberately left out of notebook lines, so blue copper sulfate fading
  (zinc or magnesium displacement, electrolysis), bromine water losing
  its orange to ethene — the whole point of that test — and the iodine
  end point with thiosulfate are all written up without their key
  observation. About eight rules are affected; fixing it is an engine
  change, so it waits for the owner.
- Reaction **explanations are not shown anywhere in the app** — the
  notebook gives the observation sentence only. Teachers check them from
  the pack; showing them to students is a UI decision.

**Fixed (owner approved 2026-11-10):** the missing "colour disappeared"
observation. An engine change approved by the owner adds a curated
`effects.colourFades`, written into the notebook as "The colour faded: …"
(see `CLAUDE.md` §5). It is set on 13 rules: zinc and magnesium in copper
sulfate and in iron(II) sulfate, electrolysis of copper sulfate and
copper chloride, nitrogen dioxide dissolving, chlorine with hydrogen and
with methane, bromine with ethene and with benzene, iodine with
thiosulfate, and the Baeyer test, whose disappearing purple had been
hidden behind its brown precipitate. Rules where a coloured reagent is
simply used up without that being the lesson (bleach with acid or
ammonia, the cloudy Grignard and hydride reagents) were left alone. The
golden test failed on exactly those 13 sentences; they were read and
re-approved, and the review pack's M5, M15 and F5 entries were updated.

### The self-review (2026-12-15)

The owner decided on 2026-11-10 not to wait for teachers (BUILD_PHASE_2.md 2.1.5). Claude did the
review by the 2.1.1 method:
- web pages actually opened;
- each claim read against the page text, not a summary;
- every opened page recorded in `sources`;
- nothing taken from memory.

The pack above stays ready if a teacher can review later, and book references can be added then.

**The 30 reactions.** 13 already had an opened web source. The other 17 now have one, and every
one confirms the rule's products and its main observation. All pages were opened on 2026-12-15.

| Pack | Rule | Opened pages |
|---|---|---|
| M5 | zinc in copper(II) sulfate | Wikipedia, Single displacement reaction |
| M8 | silver chloride | Wikipedia, Silver chloride; chemguide 14-16, negative ions |
| M9 | barium sulfate | chemguide 14-16, negative ions; Wikipedia, Barium sulfate |
| M10 | copper(II) hydroxide | chemguide 14-16, positive ions; Wikipedia, Copper(II) hydroxide |
| M11 | iron(III) hydroxide | chemguide 14-16, positive ions; Wikipedia, Iron(III) oxide-hydroxide |
| M12 | burning magnesium | LibreTexts, Burning Magnesium |
| M13 | chlorine and bromide | Wikipedia, Single displacement reaction |
| M16 | rusting | Wikipedia, Rust |
| M17 | washing soda | Wikipedia, Water softening and Hard water |
| M18 | soap and hard water | Wikipedia, Hard water and Water softening |
| M19 | the ammonium test | chemguide 14-16, positive ions and gases |
| M20 | starch and iodine | Wikipedia, Iodine–starch test; LibreTexts, Starch and Iodine; Microbe Notes, Iodine test |
| F1 | thiocyanate | chemguide, Iron; University of Wisconsin–Madison demonstration |
| F2 | Fehling's and glucose | Wikipedia, Fehling's solution and Reducing sugar |
| F3 | biuret | Wikipedia, Biuret test |
| F4 | cooking egg albumin | Wikipedia, Denaturation (biochemistry) |
| F7 | aluminium hydroxide in alkali | Wikipedia, Aluminium hydroxide; chemguide, Period 3 hydroxides |

**What the pages disagreed with, and the owner's decisions (2026-12-15).** All six were changed.
The five notebook sentences that moved were read and re-approved in the golden file.
- **Soap scum is white,** not grey. Wikipedia's Hard water and Soap scum pages call it a white
  precipitate. Both soap rules, the scum chemical and the hard water experiment now say white.
- **Iron(III) hydroxide is orange-brown,** not reddish brown (chemguide 14-16). This was changed
  everywhere the app names it: three rules, three Group III explanations, the chemical and the
  Group III experiment. Rust stays reddish brown, as the Rust page says.
- **Carbon dioxide** is "harmless at the level in ordinary air, though it is dangerous in a
  closed space where it builds up". This replaces "not poisonous" (Science Notes: poisonous at
  high concentrations).
- **The azo dye on cotton is no longer called "a direct dye".** Wikipedia gives
  4-(phenyldiazenyl)phenol as Solvent Yellow 7, barely soluble in water. Direct dyes are taken up
  from water solution. Its point stands: no bond, weak attractions, reactive dyes later.
- **The nickel test** now says the solution is made alkaline with a little ammonia first, because
  the reaction releases acid. LibreTexts runs the test on an ammoniacal solution.
- **Permanent hardness:** "boiling does not remove" it, in place of "does nothing at all"
  (Wikipedia: generally difficult to remove by boiling).

**Not confirmed by any page that could be opened.** Nothing contradicts these; they wait for a
book:
- **Texture words:**
  - silver chloride "curdy";
  - copper(II) hydroxide "gelatinous".
- **Effects drawn on the bench:**
  - magnesium's white smoke;
  - the colour bromine gives in the chlorine displacement;
  - the colours in zinc and copper sulfate. The RSC page that has them returned nothing.
- **Explanation details:**
  - that magnesium oxide weighs more than the magnesium;
  - the share of glucose in the open-chain form (only in the part of the page the fetch summarised);
  - that cooked albumin stays cooked;
  - that alcohol disinfects by denaturing.
- **Egg albumin's 60 °C.** The only temperature found was about 84 °C for ovalbumin alone (Wikipedia,
  Egg white). Whole egg white sets lower, and no page that could be opened gives it.

**The 16 open questions.**

| Q | Settled? | What the opened page says |
|---|---|---|
| Q1 CuO and hydrogen | No | The RSC pages returned nothing. |
| Q2 temporary hardness | **Yes:** keep boiling | Wikipedia, Hard water: boiling precipitates the carbonate. |
| Q3 brine at 1 M | No | chemguide: reasonably concentrated gives chlorine, very dilute oxygen, in between a mixture; no concentration given. |
| Q4 "not poisonous" | **Yes:** reworded | Science Notes, above. |
| Q5 marble chip in a flame | No | The RSC page returned nothing. |
| Q6 permanganate end point | **Yes:** pale pink stands | LibreTexts: the faintest pink that persists; a yellowing can mask it, and phosphoric acid prevents it. |
| Q7 silver crystals | No | Wikipedia, Silver nitrate: hair-like silver crystals on copper, but nothing on electrolysis. |
| Q8 nickel and ammonia | **Yes:** sentence added | LibreTexts: an ammoniacal solution. |
| Q9 molybdate warming | **Yes:** no warming needed | Wikipedia, Phosphate test: gentle heating helps the precipitate appear (marked "citation needed"). |
| Q10 PbO₂ and HCl | Partly | Wikipedia, Lead dioxide: the equation, with hot acids. Nothing on dilute or concentrated. |
| Q11 polythene char | No | Wikipedia, Polyethylene: it burns above 349 °C; nothing on char. |
| Q12 SrCO₃ at 1290 °C | No | Wikipedia, Strontium carbonate: "1,494 °C (decomposes)" as a melting point, no decomposition temperature. |
| Q13 copper–EDTA colour | No | No page that could be opened gives it. |
| Q14 DNA slow cooling | No | Wikipedia, Nucleic acid thermodynamics: cooling lets strands rehybridise; nothing on the rate. |
| Q15 ninhydrin, cisplatin | Partly | Wikipedia, Ninhydrin: CO₂ is released, but nothing on visible bubbles. Wikipedia, Cisplatin: binds neighbouring guanines, but nothing on a solid in a test tube. |
| Q16 dye; d orbitals | **Yes, both** | Dye: reworded, above. d orbitals: chemguide gives exactly that explanation, with silicon's size, so it stays. |

**Pages that could not be used:**
- Several RSC Education experiment pages returned an empty page to the fetch.
- Harvard's demonstration page refused it, and the Sydney prelab page has gone.
- chemguide's stability-constants page has moved, and the Thompson Rivers notes failed on their
  certificate.
- The Mettler-Toledo egg protein note refused the fetch.
- No PDFs were downloaded.

## 15. Appearance fields (BUILD_UI.md stage UI.3.1)

**Status: complete (2026-11-18), in 15 batches rather than the 16 planned.**
Every chemical now carries the fields that apply to it, and a missing one
now fails the build (validator and `tests/appearance-fields.test.js`).
The totals are under "UI.3.1 totals" at the end of this section. The owner
approved adding three curated fields to `chemicals.json`, so the bench can
draw what a substance looks like, not just its colour:

| Field | On | Words |
|---|---|---|
| `clarity` | every solution and liquid | clear, cloudy, milky, opaque |
| `form` | every solid on the shelf | ribbon, granules, powder, chips, crystals, pellets, lump, wire, filings, turnings, foil, cloth |
| `texture` | every solid a reaction makes | fine, crystalline, gelatinous, curdy, metallic, flaky, lumpy, fibrous |

`filings`, `turnings` and `foil` were added to the BUILD_UI.md list
because the shelf already stocks iron filings and copper turnings.
`flaky` was added to the textures in batch 3, for rust (owner approved
2026-11-17). Calling rust "fine" would have drawn it as a powdery cloud.
`lumpy` was added in batch 8, for cement clinker, which forms as "lumps or
nodules" 3–25 mm across (owner approved 2026-11-18). The form `cloth` (cotton
cloth) and the texture `fibrous` (nylon pulled out as a rope, and dyed
cloth) were added in batch 11 (owner approved 2026-11-18).

The validator and `tests/appearance-fields.test.js` reject any other word,
any field on the wrong kind of substance, and (since the last batch) any
chemical of the right kind without one. Chemicals may now carry a `sources`
list like the reactions do, with `covers` set to `clarity`, `form` or
`texture`.

**How the batches are sourced (approved with batch 1).** Many reference
and supplier sites refuse automated reading: RSC Education, Fisher,
Sigma-Aldrich and school suppliers all did. So:

- A **clear** true solution or pure liquid is covered by one general
  reference rather than a page per chemical. [LibreTexts, Colloids and
  Suspensions](https://chem.libretexts.org/Bookshelves/Introductory_Chemistry/Chemistry_for_Allied_Health_(Soult)/07%3A_Solids_Liquids_and_Gases/7.06%3A_Colloids_and_Suspensions)
  (opened 2026-11-17) says the particles of a solution do not scatter
  light and do not separate on standing.
- Anything **not clear**, and every **form** and **texture**, needs its
  own page that actually loaded. That page goes in the chemical's
  `sources`. Where none loaded, the value is listed below as unconfirmed,
  for the teacher review.

### Batch 1 — chemicals 1–25

All approved by the owner on 2026-11-17.

- **Clear (17):**
  - dilute and concentrated hydrochloric acid
  - sodium hydroxide
  - both sodium chloride solutions
  - copper(II) sulfate
  - lead(II) nitrate
  - potassium iodide
  - silver nitrate
  - phenolphthalein (a solution in ethanol)
  - distilled water, and water formed by reactions
  - potassium, sodium and zinc nitrate/chloride/sulfate solutions
  - iron(II) sulfate
- **Form, confirmed by an opened page:**
  - magnesium: ribbon (chemguide, Group 2 with water)
  - iron: filings (Wikipedia, Iron filings)
- **Texture, confirmed by an opened page:**
  - lead(II) iodide: crystalline. Wikipedia says that from cold solutions
    it forms "many small hexagonal platelets", giving a silky precipitate.
    The larger "golden rain" flakes come only on recrystallising from hot
    water.

**Not confirmed by an opened page (for the teacher review):**
- **Zinc granules and calcium granules.** Supplier listings (Flinn, Frey,
  Fisher) showed these forms in search results, but the pages refused to
  load.
- **Copper turnings.** Only the app's own name and description say so.
- **Silver chloride: curdy.** This is the usual textbook word, but no page
  that loaded uses it. chemguide says "white precipitate", and Wikipedia
  says an "opaque white precipitate" that forms at once.
- **Zinc, iron and copper: metallic.** Each is made as a metal (reduction,
  displacement, the blast furnace). Copper displaced from copper sulfate
  is really a dull pinkish-brown powdery coating. Texture is one word per
  chemical, so where it is drawn is left to each reaction's curated
  `solidKind` (deposit).
- Hydrogen is a gas and takes none of the fields.

### Batch 2 — chemicals 26–50

All approved by the owner on 2026-11-17.

**Clear (14):**
- magnesium sulfate and magnesium chloride
- iron(II) chloride
- limewater. It is clear until carbon dioxide turns it milky, and that
  milkiness is the calcium carbonate it precipitates.
- sulfuric and nitric acids
- sodium carbonate
- ammonium chloride
- calcium chloride
- sodium sulfate
- copper(II) chloride
- barium chloride
- potassium bromide
- iron(III) chloride

**Confirmed by an opened page:**

Forms:
- magnesium oxide, sodium hydrogencarbonate and copper(II) oxide: powder

Textures:
- copper(II) hydroxide: gelatinous. Curriculum Visions: "gelatinous
  light blue copper hydroxide".
- iron(II) hydroxide: gelatinous. LibreTexts, Characteristic Reactions of
  Iron: "white gelatinous Fe(OH)₂".
- barium sulfate: fine. Wikipedia: "fine barium sulfate powder".
- calcium carbonate: fine. Wikipedia: "fine white powder". The limewater
  test's milkiness is this precipitate.
- magnesium oxide: fine. chemguide calls it the "white ash" of burning
  magnesium.
- copper(II) oxide and sodium hydrogencarbonate: fine (powder).

**Not confirmed by an opened page:**
- calcium carbonate: chips. The shelf sells it as marble chips, but no
  page that loaded mentions lab marble chips.
- silver bromide and silver iodide: curdy. No page that loaded gives a
  texture word for either, so they were kept consistent with silver
  chloride.

**Noted, not changed:** chemguide says the white ash from burning
magnesium in **air** is magnesium oxide with some magnesium nitride. The
app's rule gives oxide only, which is a common simplification. Left for
the teacher review.

**For later batches:** the LibreTexts index of qualitative-analysis pages,
"Characteristic Reactions of Select Metal Ions", loads reliably and
describes precipitates.

### Batch 3 — chemicals 51–75

All approved by the owner on 2026-11-17, including the new texture word
`flaky`.

**Clear (11):**
- chlorine water and bromine water
- liquid bromine: a true liquid, so not cloudy, though it is so dark it
  looks nearly opaque from its colour alone
- iodine solution
- potassium chloride and potassium bromide
- sodium hydroxide
- sulfurous and carbonic acids
- nitric acid
- calcium hydrogencarbonate (temporary hard water)

**Confirmed by an opened page:**
- sodium chloride: crystals. Wikipedia: "Colorless cubic crystals".
- sulfur: powder. Wikipedia: "A powdery yellow crystalline material".
- magnesium hydroxide: gelatinous. LibreTexts, Characteristic Reactions
  of Magnesium Ions: "white gelatinous Mg(OH)₂".
- sodium: metallic. Wikipedia: "silvery white metallic".
- carbon from heating polythene: fine. Wikipedia, Soot: "a powder-like
  form of amorphous carbon".
- rust: flaky. Wikipedia: "Surface rust is commonly flaky and friable".

**Not confirmed by an opened page:**
- **sodium: lump.** Storage under oil and cutting with a knife appeared
  only in a summary of the Wikipedia page, not in text that was read.
- **charcoal: powder.** The text read confirms "lump charcoal".
  "Powdered charcoal" appeared only in a summary. Powder was chosen
  because the app's reactions use charcoal to reduce metal oxides.
- **iron(III) hydroxide: gelatinous.** This is the usual textbook word,
  but the pages that loaded give only its colour.
- **lead(II) chloride: crystalline.** LibreTexts gives "white lead
  chloride" with no texture word.

### Batch 4 — chemicals 76–100

All approved by the owner on 2026-11-17.

**Clear (6):**
- calcium sulfate (permanent hard water)
- hydrogen peroxide
- sulfuric acid (from the Contact process)
- ammonia solution
- ammonium nitrate solution
- ammonium chloride solution

**Confirmed by an opened Wikipedia page:**
- Forms:
  - sodium hydroxide: pellets
  - potassium chlorate: crystals
  - ammonium nitrate: crystals
  - copper(II) sulfate pentahydrate: crystals
  - both cobalt(II) chlorides: crystals ("blue crystals" anhydrous,
    "rose red crystals" hexahydrate)
  - calcium chloride: powder
  - vanadium(V) oxide: powder
- Textures:
  - silver: crystalline ("silver crystals forming on a copper surface in
    a silver nitrate solution": the silver tree, not a shiny coating)
  - lead: metallic
  - ammonium chloride: fine (the white smoke)
  - quicklime: fine (powder)

**Not confirmed by an opened page:**
- Forms:
  - manganese(IV) oxide: powder. Wikipedia only says "solid"; the app's
    own description says black powder.
  - sodium carbonate: powder.
  - potassium nitrate: crystals.
  - anhydrous copper(II) sulfate: powder.
  - quicklime: lump. Wikipedia says powder, but the app's slaking
    description and the classic demonstration both use lumps.
  - platinum: wire. The shelf has a gauze, which is woven wire, and
    "gauze" is not one of the words.
  - silver: wire.
  - lead: foil.
- Textures, all fine:
  - manganese(IV) oxide, sodium carbonate, anhydrous copper(II) sulfate
    and potassium chloride, each a powdery residue or precipitate;
  - the two cobalt(II) chlorides and blue copper(II) sulfate. When one is
    made by adding water to the dry powder, the powder changes colour but
    does not grow crystals.

### Batch 5 — chemicals 101–125

All approved by the owner on 2026-11-17.

**Clear (12):**
- copper(II) nitrate and zinc nitrate
- lithium hydroxide and potassium hydroxide
- bleach (sodium hypochlorite)
- manganese(II) chloride
- sodium hydrogensulfate
- diamminesilver(I)
- potassium thiocyanate
- thiocyanatoiron(III): intensely coloured, but a true solution
- tetraamminecopper(II)
- potassium dichromate

**Confirmed by an opened Wikipedia page:**
- aluminium oxide: powder, and fine when a reaction makes it ("in its
  powdered form")
- lithium: lump ("chunks of pure lithium metal")
- magnesium carbonate: powder
- sodium bromide: powder
- aluminium made by electrolysis: metallic
- barium carbonate: fine ("powder of barium carbonate")

**Not confirmed by an opened page:**
- potassium: lump. The page shows potassium "pearls" in oil; "pieces"
  appeared only in a summary.
- sodium iodide: powder. Wikipedia says only "white solid"; this matches
  sodium bromide.
- magnesium carbonate made as a precipitate: fine.
- lithium oxide and sodium peroxide: fine. Both are "white solid" only,
  the powdery products of burning the metals.

### Batch 6 — chemicals 126–150

All approved by the owner on 2026-11-17.

**Clear (14).**
- Solutions:
  - sodium chromate
  - chromium(III) sulfate
  - potassium permanganate
  - manganese(II) sulfate
  - iron(III) sulfate
  - phosphoric acid
  - benzenesulfonic acid
- Pure organic liquids:
  - 1,2-dibromoethane
  - 1,1,2,2-tetrabromoethane
  - ethanol
  - glycol
  - benzene
  - bromobenzene
  - nitrobenzene

Benzene and nitrobenzene do not mix with water. Drawing them as two layers
is UI.3.6; this field only says the liquid itself is clear.

**Confirmed by an opened page:**
- potassium permanganate: crystals. Wikipedia: "a purplish-black
  crystalline salt".
- calcium carbide: lump. Wikipedia: "crushed to produce small lumps".
- nickel catalyst: powder. Wikipedia, Raney nickel: "a finely divided,
  grey powder".
- chromium(III) hydroxide: gelatinous. Wikipedia: "green, gelatinous
  precipitate". The LibreTexts chromium page gives only "gray-green".

**Not confirmed by an opened page:**
- **iron(III) bromide: powder.** Wikipedia says only "brown solid".
- **potassium manganate: fine.** It is the residue of heating
  permanganate. Wikipedia's "green crystals" describes the salt
  crystallised from solution, not the residue the app makes.

### Batch 7 — chemicals 151–175

All approved by the owner on 2026-11-17.

**Clear (18).**

Organic liquids:
- cyclohexane
- bromoethane
- ethanal
- propanone
- ethyl ethanoate
- phosphoryl chloride
- ethanoyl chloride
- ethanoic anhydride
- glycerol

Solutions:
- sodium hydroxide in ethanol
- sodium bromide
- ethylamine
- sodium ethoxide
- sodium phenoxide
- ethanoic acid
- sodium ethanoate
- Tollens' reagent
- Fehling's solution

**Cloudy (1): soap solution.** This is the first liquid that is not clear.
Its curated colour name was already "cloudy pale cream". Wikipedia (Soap)
describes micelles, "tiny spheres formed from soap molecules", and the
LibreTexts colloids page says particles of that size scatter light. No
single page says a soap solution is cloudy, so this rests on that
reasoning.

**Confirmed by an opened Wikipedia page:**
- phenol: crystals, crystalline ("a white crystalline solid")
- phosphorus pentachloride: crystals ("yellowish white crystals")
- glyceryl tristearate: powder ("an odourless, white powder"). The app's
  own description calls it a waxy solid.

**Not confirmed by an opened page:**
- **ethanamide: crystals, crystalline.** Wikipedia says only "colorless,
  hygroscopic solid".
- **copper(I) oxide: fine.** Wikipedia (Copper(I) oxide, Fehling's
  solution) says the red oxide "precipitates out" and settles in the
  bottom, and that its colour depends on particle size, but it gives no
  texture word.

### Batch 8 — chemicals 176–200

All approved by the owner on 2026-11-18, including the new texture word
`lumpy`. The pages were read on 2026-11-17.

**Clear (14):**
- detergent solution
- glucose, sucrose, invert sugar and sodium gluconate
- biuret reagent
- ammonium sulfate
- alum
- tetrachlorocuprate(II)
- the two cobalt complexes
- nickel(II) chloride
- dimethylglyoxime solution
- the violet biuret result. A Wikipedia image description calls it "clear
  mauve", though that is not body text.

**Not clear:**
- starch–iodine complex: **opaque**. Wikipedia (Iodine–starch test): "a
  very dark blue-black complex", "the colour of the starch complex is so
  deep".
- starch solution: **cloudy**, not confirmed. Wikipedia says only that
  starch and warm water make "a paste". The curated colour name "milky
  white" probably overstates a dilute school starch solution.
- egg albumin solution: **cloudy**, not confirmed, and against the source
  as written. Wikipedia calls neat egg white "the clear liquid". The
  curated colour name says "slightly cloudy", which a diluted school
  solution usually is, so that was kept.

**Confirmed by an opened page:**
- aluminium hydroxide: powder (Wikipedia: "white amorphous powder") and
  gelatinous (LibreTexts, Aluminum Ions: "a white gelatinous precipitate
  of Al(OH)₃").
- silica: powder, fine. Wikipedia: "white crystalline powder".
- coagulated protein: curdy. Wikipedia (Denaturation): heat "turns them
  opaque, forming an interconnected solid mass". The word "curds" there
  is used for milk, so this is partly by analogy.
- cement clinker: lumpy. Wikipedia: "lumps or nodules", 3–25 mm.

**Not confirmed by an opened page:**
- **soap scum: curdy.** Wikipedia says only "white solid"; the app's own
  description says "grey curdy solid".
- **urea: crystals, crystalline.** "Crystals" appeared only in a summary
  of the page.
- **set cement: crystalline.** The interlocking hydrates appeared only in a
  summary.
- **nickel dimethylglyoximate: fine.** LibreTexts says only "rose-red
  precipitate".

### Batch 9 — chemicals 201–225

All approved by the owner on 2026-11-18.

**Clear (18):**
- Inorganic solutions:
  - the aluminate, zincate and tetraamminezinc complexes
  - sodium dichromate
  - sodium thiosulfate and the silver–thiosulfate complex
  - lead(II) chloride in hot water
  - ammonium carbonate
  - the magnesium hydroxybromide residue left after a Grignard reaction
  - boric acid
  - sodium iodide
- Organic liquids and solutions:
  - formalin
  - propan-1-ol, butan-2-ol and 2-methylbutan-2-ol
  - propanoic acid
  - sodium borohydride
  - methylbenzene

**Cloudy (2).** Both curated colour names already said cloudy.
- **Grignard reagent:** confirmed. Wikipedia: "The solution becomes cloudy".
- **Lithium aluminium hydride in ether:** not confirmed. Wikipedia describes
  commercial samples as a "grey powder" but says nothing about the ether
  mixture.

**Confirmed by an opened Wikipedia page:**
- **Aluminium chloride:** crystals. Wikipedia: "colourless crystals".
- **Copper(II) sulfide:** fine. Wikipedia: "a black colloidal precipitate".
- **Zinc sulfide:** fine. Wikipedia: "white zinc sulfide powder".
- **Iodoform:** crystalline. Wikipedia: "a pale yellow, crystalline,
  volatile substance".

**Not confirmed by an opened page:**
- **Zinc hydroxide on the shelf:** powder. The Wikipedia page timed out
  twice. LibreTexts (Zinc Ions) describes only the freshly made "white
  gelatinous Zn(OH)₂".

### Batch 10 — chemicals 226–250

All approved by the owner on 2026-11-18. Wikipedia timed out repeatedly
during this batch, so more values than usual are unconfirmed.

**Clear (16):**
- phenylethanone and the nitrotoluenes
- aniline
- tin(IV) chloride
- the four vanadium solutions
- chromium(II)
- sodium tetrathionate
- silicon tetrachloride
- sodium silicate
- aluminium chloride solution
- sodium nitrite and nitrous acid
- benzenediazonium chloride

**Confirmed by an opened page:**
- phosphorus(V) oxide: powder. Wikipedia: "White powder".
- 2,4,6-tribromophenol: crystalline. Wikipedia: "White needles or
  prisms". chemguide (phenol ring reactions) calls it "a white
  precipitate".
- benzoic acid: crystalline. Wikipedia: "Colorless crystalline solid".
- tin: metallic. Wikipedia: "silvery-white".

**Not confirmed by an opened page:**
- tin: granules. This is the shelf's own name; Wikipedia mentions only
  "small balls" and ingots.
- sodium oxide: powder. Wikipedia says only "white solid".
- 1,3-dinitrobenzene: crystalline. Wikipedia says only "yellow solid".
- picric acid: crystalline. The page would not load; the app's own
  description says "bright yellow crystals".
- 2,4,6-tribromoaniline: crystalline. Wikipedia says only "a white
  precipitate immediately forms"; matched to tribromophenol.
- the azo dye from phenol: fine. chemguide (Reactions of diazonium salts)
  says "a yellow-orange solution or precipitate is formed".

### Batch 11 — chemicals 251–275 (the polymers)

All approved by the owner on 2026-11-18, including the form `cloth` and
the texture `fibrous`. The Wikipedia pages for polythene, PTFE,
terephthalic acid and the Ziegler–Natta catalyst timed out twice each.

**Clear (8):**
- iodobenzene
- styrene
- 1,6-diaminohexane
- hexanedioyl dichloride
- glycine
- the polypeptide
- sodium terephthalate
- isoprene

**Milky (1):** rubber latex. Wikipedia: "latex is found as a milky
fluid".

**Cloudy (1):** rubber dissolved in benzene. Not confirmed; the curated
colour name already said "cloudy pale amber".

**Confirmed by an opened page:**
- nylon: fibrous. Wikipedia (Nylon rope trick): it forms "a flexible
  film at the interface", drawn out as "a filament or rope". chemguide
  (Polyamides): "an amazingly long tube of nylon".
- PVC: fine. Wikipedia: "Pure PVC powder", and the first sample "appeared
  as a white solid inside a flask".
- polystyrene: lumpy. Wikipedia: "solid (glassy)", made "in pellet form".
- PET: lumpy. Wikipedia: "a colorless, semi-crystalline resin".

**Not confirmed by an opened page:**
- polythene: lumpy. It is a waxy solid mass, by its description.
- PTFE: fine. The white waxy powder of its discovery is from memory, not
  a page.
- natural and vulcanised rubber: lumpy. Wikipedia describes vulcanised
  rubber only as "firm"; "lumps and strips" for raw rubber appeared only
  in a summary.
- terephthalic acid and the Ziegler–Natta catalyst: powder (shelf forms).
- the dyed cloth: fibrous, because it is cloth.
- cotton cloth: cloth.
- Aniline Yellow: fine. chemguide (Reactions of diazonium salts): "A
  yellow solid is produced".

### Batch 12 — chemicals 276–300 (materials)

All approved by the owner on 2026-11-18.

**Clear (6):** the three chlorosilanes and the three silanols they
hydrolyse to.

**Confirmed by an opened Wikipedia page:**
- Forms:
  - dry clay: powder. Kaolinite: kaolin is "supplied ... as powder,
    lumps, semi-dried noodle, or slurry".
  - plaster of Paris: powder, and fine when made by heating gypsum.
    Plaster: "a white powder".
  - iron(III) oxide: powder. "Rouge is sold as a powder".
- Textures:
  - zinc oxide: fine ("a white powder").
  - metakaolin: fine ("a finely-divided material").
  - gypsum formed as plaster sets: crystalline. Plaster: "an interlocking
    mass of monoclinic crystal needles".
  - plastic clay: lumpy. Kaolinite: "compact, claylike masses".
  - Bakelite: lumpy ("a hard, dense material").
  - silicone: lumpy. Polydimethylsiloxane: "resembles rubber in a
    solidified form".
  - soda-lime glass: lumpy ("reasonably hard": a solid piece, not a
    powder).

**Judgement: fired ceramic (mullite) is lumpy.** Wikipedia says mullite
is "present in the form of needles in porcelain", but those needles are
microscopic. A student holds a hard cream piece, and "crystalline" would
draw it glinting.

**Not confirmed by an opened page:**
- calcium silicate slag and forsterite: lumpy. The Slag page failed
  twice.
- copper(I) sulfide: powder. The page failed twice.
- gypsum on the shelf: powder. Wikipedia describes the mined mineral as
  crystals and masses; powder is how a school heats it to make plaster.
- brominated rubber, perished rubber and silicone resin: lumpy.

### Batch 13 — chemicals 301–325 (metals and plating)

All approved by the owner on 2026-11-18.

**Clarity:**
- Clear (3): the chromium plating bath, concentrated ammonia and sodium
  sulfite.
- Opaque (1): mercury, a mirror-like liquid metal. Not confirmed: both
  Wikipedia mercury pages timed out twice.

**Forms.** "Lump" is used for every bulk piece of metal rather than
adding a word such as "strip".
- Confirmed by an opened page:
  - pig iron: Wikipedia, Pig iron: cast "into pigs", which break into
    "piglets".
  - nickel: Wikipedia, Electroplating: the anode "is usually either a
    block of that metal".
- Not confirmed:
  - steel, stainless steel, chromium and blister copper: lump.
  - gold: foil (gold leaf).
  - mercury(II) oxide: powder.

**Textures confirmed by an opened Wikipedia page:**
- cementite: crystalline ("dark gray or black crystals").
- anode mud: fine. Electrowinning: "insoluble solid impurities
  sedimenting below the anode".
- the five electroplated steels and the copper-coated plastic: metallic.
  Electroplating: "tiny crystals of the elemental metals being plated".
- anodised aluminium: metallic. Anodizing: "harder than aluminium".

**Not confirmed by an opened page:**
- steel, aluminium under its oxide layer and electropolished steel:
  metallic.
- chromium(III) oxide layer: metallic. The film is too thin to show its
  green, so the object still looks like bright metal.
- calcium phosphate slag: lumpy.

### Batch 14 — chemicals 326–350 (analysis and biochemistry)

All approved by the owner on 2026-11-18.

**Clear (16):**
- concentrated sulfuric and nitric acids
- the brown-ring complex
- the three phosphate and molybdate reagents
- strontium chloride
- Sudan III stain and the stained fat
- olive oil and brominated oil
- the xanthoproteic product. Wikipedia gives only its colour.
- ninhydrin and Ruhemann's purple
- DNA and RNA solutions

**Milky (1):** the fat emulsion. Wikipedia (Emulsion): "a cloudy
appearance because the many phase interfaces scatter light", and "opaque
and milky white".

**Cloudy (1):** catalase (liver extract). Not confirmed.

**Textures confirmed by an opened page:**
- nickel(II) hydroxide: gelatinous. LibreTexts, Nickel Ions: "green
  gelatinous Ni(OH)₂".
- magnesium ammonium phosphate: crystalline. LibreTexts, Magnesium Ions:
  "a characteristic crystalline precipitate".
- ammonium phosphomolybdate: crystalline. Wikipedia: "a dark yellow fine
  crystal".
- barium sulfite: fine ("a white powder").
- manganese(II) sulfide: fine ("Red, green or brown powder").

**Not confirmed by an opened page:**
- **nickel(II) sulfide: fine.** Its Wikipedia page redirects to the
  mineral millerite, whose needle crystals are not the black precipitate.
- **strontium carbonate: fine.** The page failed twice; the value is
  matched to barium carbonate.
- **stearic acid: lumpy.** The page failed twice. It is the waxy white
  solid that separates from hydrolysed fat.

### Batch 15 — chemicals 351–379 (the last 26 values)

All approved by the owner on 2026-11-18. Wikipedia timed out on most pages
in this batch, even on a third try.

**Clear (20):**
- single-stranded DNA, deoxyribose and the nucleobases
- the Dische, Bial's and Molisch reagents and their coloured results
- EDTA and its calcium, copper and iron complexes
- the two nickel complexes and ethane-1,2-diamine
- tetrachloroplatinate
- sodium persulfate
- tetrachloromethane
- tin(II) chloride solution. Wikipedia says dilute solutions go cloudy by
  hydrolysis, but "Hydrolysis is prevented in the presence of
  hydrochloric acid", which a lab solution is made up in.

**Not confirmed by an opened page:**
- **DNA fibres: fibrous.** This partly goes against the source: Wikipedia
  (DNA extraction) mentions only a pellet after centrifuging. The app
  describes the school practical, where the DNA comes out as "white,
  stringy threads" lifted on a glass rod.
- **the platinum–DNA adduct: fibrous.** It is DNA with platinum bound
  to it.
- **cisplatin: fine.** The page failed.
- **strontium oxide: fine.** Wikipedia says "colorless cubic crystals"
  for the pure substance, not the powdery residue left by heating the
  carbonate.
- **barium oxide: fine.** The page failed.
- **lead(IV) oxide: powder.** The page failed.

### UI.3.1 totals

383 values were curated across the 379 chemicals:

- **191 clear** solutions and liquids, covered by the one general
  reference (LibreTexts, Colloids and Suspensions).
- **97 confirmed** by a page that was actually opened, recorded in
  the chemical's `sources`.
- **95 not confirmed** by an opened page. These are values chosen from
  the app's own description, a matching chemical, or reasoning, and
  values whose page failed to load. Each batch above says why. They are
  the appearance list for the teacher review. The full list is generated
  by: any value with no `sources` entry covering it, other than "clear".

Clarity (7): Soap (sodium stearate solution) (cloudy); Starch solution (cloudy); Egg albumin solution (cloudy); Lithium aluminium hydride in dry ether (cloudy); Rubber solution (cloudy); Mercury (opaque); Catalase (liver extract) (cloudy).

Form (34): Zinc metal (granules); Copper turnings (turnings); Calcium granules (granules); Calcium carbonate (marble chips) (chips); Sodium metal (lump); Carbon (charcoal) (powder); Manganese(IV) oxide (powder); Platinum gauze (wire); Sodium carbonate (solid) (powder); Potassium nitrate (crystals); Calcium oxide (quicklime) (lump); Anhydrous copper(II) sulfate (powder); Silver metal (wire); Lead metal (foil); Potassium metal (lump); Sodium iodide (powder); Iron(III) bromide (powder); Ethanamide (crystals); Urea (crystals); Zinc hydroxide (powder); Tin granules (granules); Sodium oxide (powder); Cotton cloth (cloth); Benzene-1,4-dicarboxylic acid (powder); Ziegler–Natta catalyst (powder); Gypsum (powder); Copper(I) sulfide (chalcocite) (powder); Mercury(II) oxide (powder); Gold (foil); Steel (lump); Chromium (lump); Stainless steel (lump); Blister copper (impure) (lump); Lead(IV) oxide (powder).

Texture (54): Zinc metal (metallic); Silver chloride (curdy); Iron filings (metallic); Copper turnings (metallic); Silver iodide (curdy); Silver bromide (curdy); Iron(III) hydroxide (gelatinous); Lead(II) chloride (crystalline); Manganese(IV) oxide (fine); Potassium chloride (solid) (fine); Sodium carbonate (solid) (fine); Anhydrous copper(II) sulfate (fine); Copper(II) sulfate crystals (fine); Anhydrous cobalt(II) chloride (fine); Cobalt(II) chloride hexahydrate (fine); Lithium oxide (fine); Sodium peroxide (fine); Magnesium carbonate (fine); Potassium manganate (fine); Copper(I) oxide (fine); Ethanamide (crystalline); Soap scum (calcium stearate) (curdy); Urea (crystalline); Set cement (crystalline); Nickel dimethylglyoximate (fine); 1,3-dinitrobenzene (crystalline); 2,4,6-trinitrophenol (picric acid) (crystalline); 2,4,6-tribromoaniline (crystalline); 4-(phenyldiazenyl)phenol (an azo dye) (fine); 4-(phenyldiazenyl)aniline (Aniline Yellow, an azo dye) (fine); Dyed cotton cloth (fibrous); Poly(ethene) (lumpy); Poly(tetrafluoroethene), PTFE (fine); Natural rubber (polyisoprene) (lumpy); Vulcanised rubber (lumpy); Brominated rubber (lumpy); Perished rubber (lumpy); Silicone resin (lumpy); Mullite (fired ceramic) (lumpy); Calcium silicate slag (lumpy); Magnesium silicate (forsterite) (lumpy); Steel (metallic); Calcium phosphate slag (lumpy); Aluminium with its oxide layer (metallic); Chromium(III) oxide layer (metallic); Electropolished steel (metallic); Nickel(II) sulfide (fine); Strontium carbonate (fine); Stearic acid (lumpy); Precipitated DNA fibres (fibrous); Cisplatin (fine); Platinum–DNA adduct (fibrous); Strontium oxide (fine); Barium oxide (fine).

## 16. Boiling and melting points (BUILD_UI.md stage UI.4)

**Status: boiling points complete (2026-11-19), in 4 batches.** Every
liquid and solution now has a `boilingPointC`, and a missing one fails the
build. Melting points, for the few solids the app melts, are still to come
with UI.4.2.

**What the owner approved:**
- **`boilingPointC`** goes on every liquid and solution: whole °C at normal
  air pressure.
- **`meltingPointC`** is optional, only on the solids the app actually
  melts.
- **Checks.** The validator and `tests/boiling-points.test.js` check each
  value is a sensible number on the right kind of substance. A missing
  boiling point is a warning until the batches are done.
- **Sources.** Each value is sourced, with `covers` set to
  `boilingPoint` or `meltingPoint`.

**How the bench uses them.**
- **UI.4.2** draws boiling, bubbles, steam and condensation at these
  temperatures.
- **The burner** stops each liquid at its own boiling point (owner approved
  2026-11-19). No heat-needing reaction became reachable or unreachable by
  that change.

### Batch 1 — 146 values at 100 °C, under one general rule

Approved by the owner on 2026-11-19.

**The general reference.** LibreTexts, Colligative Properties (opened
2026-11-19):
- A dissolved substance raises a solution's boiling point by its molality
  times Kb, which is 0.51 °C per mol/kg for water.
- So even a 1 M salt solution, whose ions double the effect, boils only
  about 1 °C above 100 °C.
- The formula and the 0.51 value came from a summary of the part of the
  page past what was read word for word. They are the standard textbook
  figures, but they are logged as such.

**What batch 1 covers:**
- pure water: distilled water, and water made by reactions;
- 144 of the 157 water-based solutions:
  - every 0.01–1 M shelf reagent;
  - every dilute product of a reaction;
  - starch, egg albumin, latex, the emulsion, household bleach, hard water
    and limewater.

**Left for individual sourced values (batch 2):**
- concentrated hydrochloric acid and concentrated ammonia solution;
- phosphoric acid;
- the chromium plating bath;
- 40 % formalin;
- solutions in ethanol: dimethylglyoxime, Sudan III stain, the Molisch
  reagent and sodium ethoxide;
- ninhydrin, whose solvent the app does not state;
- diphenylamine (in acetic and sulfuric acid) and orcinol (in concentrated
  hydrochloric acid);
- the Molisch purple ring, on its layer of concentrated sulfuric acid.

**Then (batches 3–4):** the 45 other pure liquids.

### Batch 2 — the 13 solutions the general rule left out

Approved by the owner on 2026-11-19.

**Solutions in ethanol: 78 °C.** Wikipedia (Ethanol) gives "78.23 ± 0.09"
°C. The solvent is confirmed:
- **Molisch reagent:** Wikipedia: "α-naphthol dissolved in ethanol".
- **Sodium ethoxide:** Wikipedia: available "as a solution in ethanol".
- **Dimethylglyoxime and Sudan III stain:** the app's own concentrations
  say "in ethanol".
- **Ninhydrin:** partly. Wikipedia gives "0.2% solution in either
  n-butanol or in ethanol".

**Acid-based reagents:**
- **Concentrated hydrochloric acid (36%): 61 °C.** From Wikipedia's
  concentration table; that row came through a summary of the table, not
  word for word.
- **Bial's orcinol reagent: 61 °C.** Wikipedia (Bial's test): the reagent
  is mostly "200 ml of concentrated hydrochloric acid".
- **Dische diphenylamine reagent: 118 °C.** Partly confirmed. Wikipedia
  (Dische test) lists "glacial acetic acid, sulfuric acid, and ethanol",
  and acetic acid boils at "118 to 119 °C".

**From safety data sheets seen in search results only** (not opened, so
not confirmed):
- **Concentrated ammonia solution, about 28–30%: 32 °C.** Merck and
  Honeywell. Wikipedia gives 37.7 °C only for 25%.
- **85% phosphoric acid: 158 °C.** Several sheets; one gives a range of
  135–158 °C and one an outlier of 213 °C.
- **40% formalin: 98 °C.** Sheets range from 96 to 101 °C.

**No source:**
- **The chromium plating bath: 100 °C.** It is mostly water.
- **The Molisch purple ring: 100 °C.** The liquid is the water-based sugar
  solution above the acid layer.

### Batch 3 — 23 pure liquids

Approved by the owner on 2026-11-19. Every value was read word for word
from a loaded Wikipedia infobox, and is rounded to whole °C:

| Liquid | °C | Liquid | °C |
|---|---|---|---|
| bromine | 59 | 1,2-dibromoethane | 131 |
| 1,1,2,2-tetrabromoethane | 244 | glycol | 197 |
| benzene | 80 | bromobenzene | 156 |
| nitrobenzene | 211 | cyclohexane | 81 |
| bromoethane | 38 | ethanal | 20 |
| propanone | 56 | ethyl ethanoate | 77 |
| phosphoryl chloride | 106 | ethanoyl chloride | 52 |
| ethanoic anhydride | 140 | glycerol | 290 |
| propan-1-ol | 97 | butan-2-ol | 99 |
| 2-methylbutan-2-ol | 102 | ethanol | 78 |

- **Ethanol solutions: 78 °C.** The phenolphthalein indicator and
  sodium hydroxide in ethanol.
- **The Grignard reagent, in dry ether: 35 °C.** Diethyl ether boils at
  34.6 °C.

**Noted for UI.4.2:** ethanal boils at 20 °C, below the app's room
temperature of 25 °C. In reality it evaporates fast at room temperature,
so the value is right. The bench must show that sensibly, not as a
rolling boil with no flame under it.

### Batch 4 — the last 22 liquids

Approved by the owner on 2026-11-19.

**Confirmed from a loaded Wikipedia infobox (17):**
- toluene 111
- phenylethanone 202
- aniline 184
- silicon tetrachloride 58
- iodobenzene 188
- styrene 145
- isoprene 34
- the four methylchlorosilanes and trimethylsilanol: 70, 57, 99, 66
- mercury 357
- concentrated sulfuric acid 337 (at about 98.3%)
- concentrated nitric acid 121 ("68% solution boils at 121 °C")
- tetrachloromethane 77
- olive oil 299. It smokes from about 190–215 °C, long before it boils.
- lithium aluminium hydride in dry ether 35 (diethyl ether 34.6 °C)

**By reasoning, not confirmed (4):**
- the nitrotoluene mixture: 222 °C. It starts to boil at 2-nitrotoluene's
  222 °C; 4-nitrotoluene boils at 238 °C.
- rubber solution: 80 °C. It is rubber dissolved in benzene.
- brominated oil and the Sudan-stained fat: 299 °C, as olive oil.

**None on record (1): hexanedioyl dichloride.** Wikipedia gives its boiling
point only under vacuum ("105 to 107 °C … at 2 mmHg"). By the owner's
decision it carries `boilingPointC: null`, which the validator accepts, and
the bench never draws it boiling. It is used cold, in the nylon rope trick.

### Boiling point totals

204 liquids and solutions:
- **146** at 100 °C under the general reference;
- **47** confirmed by a page that was opened, and cited in the
  chemical's `sources`;
- **11** not confirmed: Phosphoric acid (158 °C); Methanal solution (formalin) (98 °C); Hexanedioyl dichloride (none on record); Rubber solution (80 °C); Chromium plating bath (100 °C); Concentrated ammonia solution (32 °C); Sudan-stained fat (299 °C); Brominated oil (299 °C); Ninhydrin solution (78 °C); Diphenylamine reagent (118 °C); Molisch purple ring (100 °C).

## 17. Gas rates (BUILD_UI.md stage UI.5.1)

**Status: complete (2026-11-20), in 4 batches.** All 60 rules with bubbles of a
gas have an `effects.gasRate`, and a missing one fails the build:
- **20 steady, 14 vigorous, 4 slow**, each from a page that was opened, or
  under one of the two general rules (electrolysis; solids broken down by
  heat);
- **22 `null`**: no page that could be opened gives a rate. The validator
  lists them by name, so a source can upgrade any of them.

**What the owner approved (2026-11-20):**
- **`effects.gasRate`**: `slow`, `steady` or `vigorous`, on every rule with
  `bubbles: true` and a `gas`, and on no other rule.
- **Basis:** the reagents as labelled, at room temperature, or heated as
  the rule requires.
- **Sources:** web pages actually opened, with `covers: ["gasRate"]`. A page
  already cited for something else gains `gasRate` in its `covers`.
- **Checks:** the validator rejects any other word, and a rate on a rule
  with no bubbles of a gas. A missing one is counted in one warning until
  the batches are done, then it becomes an error.

### Batch 1 — 14 rules a student compares side by side

Approved by the owner on 2026-11-20. Every page below was opened that day.

| Rule | Rate | What the page says |
|---|---|---|
| Magnesium + 1 M HCl | vigorous | RSC microscale practical: reacts vigorously; Save My Exams: dissolves quickly |
| Zinc + 1 M HCl | steady | Save My Exams: bubbles given off, metal slowly dissolves; RSC/Nuffield: moderately brisk |
| Iron + 1 M HCl | slow | Save My Exams: very slow bubbling |
| Zinc + 1 M H₂SO₄ | slow | Save My Exams: gas given off slowly |
| Lithium + water | steady | chemguide: gently fizzing |
| Sodium + water | vigorous | chemguide: melts and dashes about the surface |
| Potassium + water | vigorous | chemguide: faster than sodium; the hydrogen catches fire |
| Calcium + water | steady | chemguide (see below) |
| Sodium + ethanol | steady | chemguide: reacts steadily, more gently than with water |
| Sodium carbonate + HCl | vigorous | chemguide: immediate fizzing |
| Sodium hydrogencarbonate + HCl | vigorous | chemguide: immediate fizzing |
| Marble chips + HCl | steady | chemguide: a slower reaction than the sodium salts |
| Ethanoic acid + sodium carbonate | steady | chemguide 14–16: like hydrochloric acid, just slower |
| Hydrogen peroxide + manganese(IV) oxide | vigorous | chemguide: rapid fizzing; University of Washington demo: bubbles at once |

**Judgements the owner approved:**
- **Zinc in sulfuric acid is slow, like iron.** That is what the page says, and it is real: pure
  zinc reacts sluggishly with dilute sulfuric acid, which is why hydrogen preparations add a
  little copper sulfate.
- **Calcium in water is steady.** chemguide calls it "fairly vigorous", but puts calcium below
  strontium and barium, which it compares to lithium, and lithium only gently fizzes. Steady also
  matches the rule's own explanation.
- **Ethanoic acid with sodium carbonate is steady.** chemguide's two pages differ. The A-level page
  sees little difference from hydrochloric acid with the solid; the 14–16 page says just slower.
  The reagent here is a solution, and slower keeps the weak-acid lesson visible.

**Not used:** two RSC practicals (the acidic reactions of ethanoic acid; hydrogen peroxide with
different catalysts) need a sign-in, so they could not be read and are not cited.

### Batch 2 — the 10 electrolysis rules, under one general rule

Approved by the owner on 2026-11-20.

**The general rule.** In electrolysis the gas comes off at a rate set by the current, not by the
chemistry: Wikipedia, *Electrolysis of water* (opened 2026-11-20), says the gases are
"proportional to the total electrical charge conducted". The app does not model current, and
every cell runs off the same school power pack, so every electrolysis of a conducting
electrolyte is **steady**:
- brine, copper(II) sulfate, silver nitrate and copper(II) chloride solutions;
- molten sodium chloride and molten aluminium oxide;
- anodising, chromium plating and electropolishing.

**The one exception: distilled water is slow.** The same page: pure water "proceeds slowly,
limited by the overall conductivity". The rule's own explanation already says so.

**Not part of the rate:** hydrogen coming off at twice the rate of oxygen. UI.5.2 draws that
from each rule's `electrodes` block.

**Looked for and not found:** evidence that a chromium plating bath gasses vigorously. Wikipedia
mentions only its low cathode efficiency, and the plating-industry page would not open. It
stays steady under the general rule.

### Batch 3 — 20 inorganic rules, and `null` for no rate on record

Approved by the owner on 2026-11-20.

**A second general rule: solids broken down by heat are steady.** chemguide, *Thermal
decomposition of the Group 2 carbonates and nitrates* (opened 2026-11-20): the decompositions are
endothermic and "have to be heated constantly". Gas comes off only while the burner supplies
heat, so the rate is set by the burner, as the current sets it in electrolysis:
- potassium chlorate (with manganese(IV) oxide) and potassium permanganate;
- sodium hydrogencarbonate;
- magnesium carbonate and calcium carbonate.

**Rated from a page:**

| Rule | Rate | What the page says |
|---|---|---|
| Sodium chloride + concentrated H₂SO₄ | vigorous | chemguide, halide ions and sulphuric acid: the hydrogen halide immediately escapes, in an exothermic reaction |
| Sodium bromide + concentrated H₂SO₄ | vigorous | the same page |
| Sodium iodide + concentrated H₂SO₄ | vigorous | the same page |
| Marble + dilute sulfuric acid (acid rain) | slow | chemguide 14–16, acids and carbonates: starts, then almost immediately stops |
| Solid sodium carbonate + HCl (anion test) | vigorous | chemguide, carboxylic acids as acids: immediate fizzing |

**No rate on record (`gasRate: null`).** No page that could be opened gives a rate for these.
The bench draws them at the middle pace and the validator lists them, so a source can upgrade
any of them later:
- magnesium in boiling water (the pages found describe cold water and steam only);
- the ammonium test with sodium hydroxide (chemguide says only "warming gently");
- boiling temporarily hard water;
- chlorine from manganese(IV) oxide with concentrated HCl, and from lead(IV) oxide with HCl;
- bleach with acid, and bleach with ammonia;
- sulfite with dilute acid, and nitrite with dilute acid;
- alum in hard water (water treatment).

### Batch 4 — the last 16, the organic rules and two ammonia preparations

Approved by the owner on 2026-11-20.

**Rated from a page:**

| Rule | Rate | What the page says |
|---|---|---|
| Ethanoyl chloride + water | vigorous | chemguide, acyl chlorides: usually extremely vigorous at room temperature |
| Ethanoyl chloride + ethanol | vigorous | the same page: phenol is not quite as vigorous as alcohols |
| Grignard reagent + water | vigorous | Wikipedia, Grignard reagent: water rapidly destroys it |
| Catalase + hydrogen peroxide | vigorous | Wikipedia, Catalase: millions of peroxide molecules a second |

**No rate on record (`gasRate: null`):**
- calcium carbide with water (Wikipedia says only that it reacts);
- bromination of benzene; elimination from bromoethane; dehydration of ethanol;
- alkaline hydrolysis of ethanamide; ammonia from ammonium chloride with limewater, and in the
  Solvay recovery;
- sodium borohydride with acid (Wikipedia gives a rate only for water and alcohols: fairly slow);
- the diazonium salt warmed, and with potassium iodide (chemguide: nitrogen gas is evolved);
- the basic oxygen converter; ninhydrin with glycine.

## 18. Fuming liquids (BUILD_UI.md stage UI.5.3)

**Status: first batch done (2026-11-20).** Six chemicals carry `fumes`.

**What the owner approved (2026-11-20):**
- **`fumes`** on a liquid or solid that fumes in moist air: `"mist"` (a white fog where its
  vapour meets the water in the air) or `"vapour"` (its own coloured vapour).
- **Sources:** a page that was opened, with `covers: ["fumes"]`. A description that mentions
  fumes is not enough on its own.
- **Checks:** the validator rejects any other word, `fumes` on a gas, a colourless "vapour",
  and a value with no source behind it.

### Batch 1 — six chemicals, all from Wikipedia pages opened 2026-11-20

Each page was already cited for the chemical's boiling point; that entry now covers `fumes` too.

| Chemical | fumes | What the page says |
|---|---|---|
| Concentrated hydrochloric acid | mist | fumes in air if concentrated |
| Bromine | vapour | evaporates readily to form a similarly coloured (red-brown) vapour |
| Ethanoyl chloride | mist | releases white "smoke" in open air, from hydrolysis by moisture |
| Silicon tetrachloride | mist | a colourless volatile liquid that fumes in air |
| Phosphoryl chloride | mist | colourless liquid, fumes in moist air |
| Trimethylchlorosilane | mist | colourless liquid, fumes in moist air |

**Left out, with the reason:**
- phosphorus pentachloride, dimethyldichlorosilane and methyltrichlorosilane: their pages do not
  say they fume;
- concentrated nitric acid: Wikipedia calls nitric acid fuming only above 86%, and the
  ordinary concentrated acid is 68%;
- concentrated ammonia solution: it gives off a strong gas, but no visible mist of its own.

## 19. Amber bottles (BUILD_UI.md stage UI.8.2)

**Status: first batch done (2026-11-21).** Five reagents carry `storage: "amber"`.

**What the owner approved (2026-11-21):**
- **`storage: "amber"`** on a reagent that light breaks down, kept in amber glass. No field means
  clear glass.
- **Sources:** a page that was opened, with `covers: ["storage"]`.
- **Checks:** the validator rejects any other value, amber on a gas, and a value with no
  source behind it.

### Batch 1 — five reagents, every page opened 2026-11-21

| Reagent | Page | What it says |
|---|---|---|
| Silver nitrate solution | British Pharmacopoeia 2010, Silver Nitrate Solution R2 | store protected from light |
| Iodine solution | US FDA Bacteriological Analytical Manual R40, Lugol's iodine | store in an amber glass-stoppered bottle in the dark |
| Potassium permanganate solution | Sciencing, How to reduce potassium permanganate | not stable in light; kept in a dark container |
| Hydrogen peroxide solution | Wikipedia, Hydrogen peroxide | decomposes in light; stored in an opaque bottle |
| Concentrated nitric acid | Wikipedia, Nitric acid | light decomposition; stored in brown glass bottles |

**Left out:**
- dilute nitric acid: the page is about the acid generally, and the concentrated acid is the
  one kept in brown bottles;
- bromine water: no storage page was found.

## 20. Amounts: coefficients, concentrations, strong acids and bases (BUILD_PHASE_2.md stage 2.2.3)

**Status: batch 1 done (2026-11-22).** 30 of the rules have `coefficients`; 35 solutions have a
`concentrationM`; 4 reagents have `acidBase`. The schema is `docs/STAGE_2_2_SCHEMA.md`.

**What a converted rule now does:** only the reactant that runs out first is used up. The rest
stays, and can react with the next portion. Precipitates are weighed, and warming is scaled to
how much reacted. Rules not yet converted work exactly as before.

### Batch 1 — 30 rules

**`concentrationM`:** on the 35 solutions whose label is a plain molarity ("0.1 M", "1 M"). The
number is the label's own number, and the validator fails any that disagree. Nothing else got
one: "dilute", "saturated", "%" and the concentrated acids need a source first, and until then
they count as plenty.

**`acidBase`**, every page opened 2026-11-22:

| Reagent | Page | What it says |
|---|---|---|
| Hydrochloric acid, 1 M | Jim Clark, chemguide, Strong and weak acids | hydrogen chloride is a strong acid, virtually 100% ionised |
| Nitric acid, 1 M, and the dilute nitric acid reactions make | the same page | lists nitric acid among the common strong acids |
| Sodium hydroxide, 1 M | Jim Clark, chemguide, Strong and weak bases | a strong base, fully ionic, a mole of hydroxide ions per mole |

**Sulfuric acid gets no `acidBase` yet.** The page lists it as strong, but says nothing about
its second proton, which is the decision the schema left open. Its pH stays curated.

**Coefficients:**
- **The 8 rules guided experiments use**, apart from the titration (below): lead iodide; zinc
  with acid; zinc with copper sulfate; washing soda; the ammonium test; the Group I silver and
  Group III iron tests; iodoform.
- **22 common Matric reactions:**
  - precipitations: the silver halides, barium sulfate, the hydroxides of copper and iron(III),
    lead chloride, calcium carbonate;
  - the Group I lead test;
  - metals displacing copper, and metals with acid;
  - carbonates with acid;
  - the oxides CuO and MgO with acid;
  - NaOH with nitric and sulfuric acid.
- **Where they come from:** every number is the curated equation's own. For 27 rules the
  validator matches each chemical's formula in the equation and checks it.
- **Checked by hand:** three rules' equations are ionic, written as Ag⁺ + Cl⁻, so their numbers
  were checked by hand against the full equations. They stay listed as warnings:
  - AgNO₃ + HCl → AgCl + HNO₃;
  - Pb(NO₃)₂ + 2HCl → PbCl₂ + 2HNO₃;
  - FeCl₃ + 3NH₄OH → Fe(OH)₃ + 3NH₄Cl.

**What curating these asserts** (CLAUDE.md §5): what is left of either reactant does nothing
further with the products, unless another rule says so. Each was checked. Where an excess does
do something, as ammonia with silver chloride, that rule already exists and is found first.

**Left out on purpose:**
- **HCl + NaOH**, the guided titration's rule. Its steps take "about 25 mL" of each (15–40 mL
  allowed). With amounts, 24 mL against 26 mL reads pH 12.6, while the experiment expects 7. It
  is converted in stage 2.2.5, together with the rebuilt titration.
- **Equilibria (⇌):** iron(III) thiocyanate, and cobalt chloride both ways. Using up the limiting
  reagent would remove the lesson, which is that adding more of either shifts the colour.
- **A gas bubbled in:** iron rusting (oxygen) and ethene with bromine water. A gas from the
  shelf counts as plenty and would stay in the vessel. Limewater shows the risk: plenty of CO₂
  would turn it milky and clear it again in one step. They are left until gases are designed in
  stage 2.3.
- **Equations written in words:** starch with iodine, and biuret with protein. There is nothing
  to count.
- **Mixtures with no single strength:** Fehling's solution, and soap in hard water.
- **Aluminium hydroxide with sodium hydroxide.** Its product list includes water that its
  equation, Al(OH)₃ + OH⁻ → [Al(OH)₄]⁻, does not make. The two need to be made to agree first.

**Checks:**
- The validator finds no errors. Its only new warnings are the three ionic equations above.
- 912 tests pass, including the golden sentences.
- All 18 guided experiments give identical notebook text before and after this batch, at both
  the smallest and the largest amounts their steps allow.

**Found on the way, already there before this batch:** in the iodoform experiment, step 2 adds
iodine to the propanone before the alkali, and the notebook says "not available yet". No rule
covers propanone with iodine alone. A sourced "nothing happens" rule would fix it.

### Batch 2 — 30 more rules (2026-11-22)

Coefficients now cover **60 rules**. This batch's numbers were read straight from each curated
equation by the validator's own reader, and every one matched a formula, so none is hand-typed.

**The 30:**
- calcium, lithium, sodium and potassium with water;
- the hydroxides of iron(II) and magnesium;
- chlorine with bromide, and bromine with iodide;
- boiling temporary hard water;
- heating potassium chlorate, sodium hydrogencarbonate, the Group 2 carbonates, magnesium
  hydroxide, copper(II) hydroxide, and the two blue and pink hydrates;
- slaking quicklime;
- copper and zinc displacing silver; zinc displacing lead; zinc and magnesium displacing iron;
- the magnesium and barium carbonate precipitations;
- iron(III) oxidising iodide;
- ethanoic acid with sodium carbonate;
- three analysis tests: sulfite with barium chloride, Group III aluminium, and Group V calcium.

**`acidBase`** is also on sodium and potassium hydroxide solution as reactions make them, from the
chemguide bases page, which names both. A sodium in water reaction now reads its pH from the
NaOH made: 0.1 g of sodium in 50 mL reads pH 12.9.

**Checked for the excess claim:** no rule in the data takes any of these rules' products with
one of its own reactants, so a leftover can set nothing off.

**Left out on purpose:**
- **Chlorine water with potassium iodide.** Excess chlorine goes on to bleach the iodine, so
  "the excess does nothing further" would be false.
- **Water on anhydrous copper sulfate and cobalt chloride.** Excess water dissolves the hydrated
  crystals that form. It needs a rule first.
- **Chromium(III) and nickel hydroxides.** Both dissolve in excess of their reagent.
- **Rules where nothing has a known amount** (Clark's method, hydrogen peroxide, the soaps):
  coefficients would change nothing until a concentration is sourced.

**Still open: warming from a solid.** A solid reacting with water or a solution keeps its curated
temperature change, whatever the amount: 0.1 g of sodium still "warmed by about 25 °C".
CLAUDE.md §5 deliberately left that basis open. The fix is a sourced enthalpy per rule (the
optional `deltaHkJPerMol` in the schema), which is content work for a later batch. Until then it
is the same as before stage 2.2.

**Checks:**
- The validator finds no errors, with no new warnings.
- 912 tests pass.
- The guided experiments' notebook text is identical to after batch 1, at both the smallest and
  largest amounts.
- The packaged-app smoke test passes on the rebuilt installer.

### Batch 3 — 30 more rules (2026-11-22)

Coefficients now cover **90 rules**. As in batch 2, every number was read straight from its
curated equation by the validator's own reader.

**The 30:**
- magnesium with steam;
- making chlorine from manganese(IV) oxide;
- the three halides with concentrated sulfuric acid;
- heating potassium permanganate;
- ethyne from calcium carbide;
- organic reactions:
  - brominating and sulfonating benzene;
  - bromoethane with NaOH, and the halogenoalkane test with silver nitrate;
  - sodium with ethanol, and phenol with NaOH;
  - ethanoyl chloride with water, with ethanol, and with sodium ethanoate;
  - alkaline hydrolysis of an ester and an amide;
- materials:
  - cement clinker, glass, and calcining aluminium hydroxide;
  - gypsum to plaster, and plaster setting;
  - thermite;
- acid rain on marble, and liming acid water;
- the ammonium test with limewater;
- the Group V strontium and Group VI magnesium tests;
- aluminium oxide with acid.

**Checked for the excess claim:** no rule takes any of these rules' products with one of its own
reactants.

**A bug found and fixed** (`container.js`): a pure liquid a reaction makes is now given the
volume its moles take up.
- **The problem:** an ester, bromobenzene or water made by a counted reaction used to take a
  share of the freed volume, and its moles were then worked out from that volume. Ethanoyl
  chloride with ethanol came out with 18.6 mmol of ester against 14.1 mmol of HCl, when the
  equation makes them equal.
- **The fix:** the pure liquid now takes the volume of what was made, and only the rest of the
  freed volume goes to the dissolved products.
- **The guard:** a test now holds the ester and HCl equal.

**Known approximation:** concentrated sulfuric acid is curated as a liquid, so its moles come from
its density, as if it were pure. At 98% that overstates it by about 2%.

**Left out on purpose:**
- **Ethanoic acid with phosphorus(V) chloride.** The rule's ethanoic acid is the 1 M *aqueous*
  solution, and the water in it would destroy the PCl₅ first. The rule needs pure ethanoic acid.
  That is a content fix to make before converting it.
- **Both Grignard rules.** The reagent is curated as a liquid but is a solution in ether, so its
  density gives the wrong moles. It needs a `concentrationM` instead.
- **Concentrated nitric acid** (phenol nitration). As a liquid at about 70%, its density would
  overstate its moles by about 40%.
- **Sulfite precipitate with acid.** The barium chloride it gives back would react again with any
  leftover sulfite, round and round. It needs thinking through, not a coefficient.

**Checks:**
- The validator finds no errors and no new warnings.
- 913 tests pass.
- The guided experiments' notebook text is identical to before.
- The packaged-app smoke test passes on the rebuilt installer.

### Batch 4 — the last 23 that read straight from their equations (2026-11-22)

Coefficients now cover **113 rules**. This was every remaining rule whose numbers can be read from
its own equation, apart from the ones left out below.

**The 23, all BS-level apart from bleach with acid:**
- the Period 3 oxides and chlorides with water, and silica with NaOH;
- the three methylchlorosilane hydrolyses;
- refractories attacked by slag; zinc oxide with carbon; cementite; dephosphorisation;
- heating mercury(II) oxide, and strontium and barium carbonate;
- bromine water with phenol and with aniline;
- Friedel–Crafts acylation;
- borohydride destroyed by acid;
- nitrous acid from nitrite;
- lead(IV) oxide with acid;
- bleach with acid.

**Checked by hand on the bench:**
- 0.31 g of sodium oxide in 20 mL makes 10.0 mmol of NaOH and reads pH 13.7.
- 1 mL of silicon tetrachloride gives 0.524 g of silica and 34.9 mmol of hydrogen chloride.

**Left out:** Group III chromium. Nothing in it has a known amount, and chromium(III) hydroxide
dissolves in excess reagent, as in batch 2.

**Checks:**
- The validator finds no errors and no new warnings.
- 913 tests pass.
- The guided experiments' notebook text is unchanged.
- The packaged-app smoke test passes on the rebuilt installer.

### What is left of stage 2.2.3

Every rule whose numbers can be read straight from its equation is now done or left out with a
reason. Each that remains needs something fixed or decided first:

| Rule(s) | What it needs |
|---|---|
| HCl + NaOH (guided titration) | done with stage 2.2.5 (2026-12-09), see §21 |
| Grignard formation and hydrolysis | a `concentrationM` for the reagent in ether, instead of a density |
| Phenol nitration | a `concentrationM` for concentrated nitric acid, about 16 M, from a source |
| Ethanoic acid with PCl₅ | the rule rewritten to use pure (glacial) ethanoic acid |
| Al(OH)₃ + NaOH | its product list and equation made to agree about water |
| Chlorine water with iodide; water on the anhydrous salts; Cr(OH)₃ and Ni(OH)₂ in excess | a rule for what the excess does |
| Sulfite precipitate with acid | thinking through the barium chloride it gives back |
| Equilibria (⇌), gases bubbled in, equations in words, mixtures | stage 2.3 for gases; the rest stay the old way by design |
| Rules where nothing has a known amount | a sourced concentration first |
| A solid's warming (any amount gives the curated number) | a sourced enthalpy per rule |

## 21. The real titration (BUILD_PHASE_2.md stage 2.2.5)

Owner approved 2026-12-09. Every page below was opened on 2026-12-09.

### New and changed content

- **`rxn_neutralisation_hcl_naoh`** gains `coefficients` 1 : 1 : 1 : 1.
- **Three new rules** pair the new 0.1 M acid and the unknown alkali with each other and with the
  1 M solutions:
  - `rxn_neutralisation_hcl0_1_naoh_unknown`;
  - `rxn_neutralisation_hcl_naoh_unknown`;
  - `rxn_neutralisation_hcl0_1_naoh`.
  - Each makes NaCl and water, 1 : 1 : 1 : 1, resultPH 7.
  - Each warms by 0.7 °C: the existing OpenStax Appendix G enthalpy applied to equal volumes of
    0.1 M.
  - Sources: chemguide, pH (titration) curves (products, pH); OpenStax (temperature).
- **`hcl_0_1m`**, "Hydrochloric acid, 0.1 M (standard)": `concentrationM` 0.1, strong acid, pH 1.
  Source: chemguide, Acids (0.1 M HCl has pH 1).
- **`naoh_unknown`**, "Sodium hydroxide, unknown concentration":
  - `unknownConcentrationM` [0.08, 0.09, 0.1, 0.11, 0.12];
  - strong base, pH 13.
  - Source: chemguide, Bases, for the method. That page works the pH for 0.5 M (13.7); pH 13 for
    about 0.1 M is our application of the same method.
- **`phenolphthalein_1pct`** gains `indicator.bands`: colourless below 8.3, pale pink to 10, pink
  above. Sources: chemguide, Acid-base indicators (8.3–10.0, colourless to pink); Wikipedia,
  Titration.

### For the owner to check

- **Hazards for the two dilute solutions are a judgement, not a source.** Both are marked
  `irritant`, the cautious choice for about 0.1 M. The safety data sheet sites (Fisher, Sigma)
  timed out, and the BBC and RSC pages would not open. A person with a safety data sheet to hand
  should confirm or correct them.
- **"Concordant titres agree within about 0.1 mL"** is standard practical teaching, but no page
  that opened says it in those words. It is written as general guidance in the hints, and the
  experiment's `source` names the Punjab textbook practical, which a person should check.
- **Phenolphthalein's "pale pink" band (8.3–10)** is how the pages describe the change starting.
  The hex values are drawn to match the existing colour names and are not themselves sourced.

## 22. Gases that travel (BUILD_PHASE_2.md stage 2.3.2)

Owner approved the design on 2026-12-14 (`docs/STAGE_2_3_DESIGN.md`). Pages opened 2026-12-14.

### New and changed content

- **`rxn_limewater_clears_excess_co2`:** CaCO₃ + CO₂ + H₂O → Ca(HCO₃)₂, coefficients 1 : 1 : 1 : 1.
  - Its conditions: `onlyWhenAbsent: ["caoh2_aq"]` and `bubbledThrough: true`.
  - Source: Wikipedia, Calcium hydroxide. It gives that equation for "excess CO₂" and says the
    milkiness disappears because calcium bicarbonate is water-soluble. (The Limewater article
    now redirects there.)
- **`rxn_gastest_co2_limewater`** gains coefficients 1 : 1 : 1 : 1.
- **`caoh2_aq`** gains `concentrationM` 0.023. Wikipedia, Calcium hydroxide, gives the solubility
  as 1.73 g/L at 20 °C, and 1.73 ÷ 74.09 = 0.023 M. The record's own solubility words, 0.17 g per
  100 mL, agree.
- **`src/data/gas-handling.json`**, the sealed-vessel hazard. Source: School Science Lessons,
  Study of preparation of gases, 13.3.0: grease the stopper so that if a sudden increase in
  pressure occurs, "the stopper blows out of the test-tube".

### For the owner to check

- **The sealed-vessel warning has a thin source.** The RSC page "Generating, collecting and
  testing gases" would not load, and the ASE's "Accidents caused by blocked apparatus" PDF could
  not be read. So the warning claims only what the page that did open supports: the pressure
  rises until it forces the stopper out. A person with CLEAPSS guidance to hand should confirm it
  or add to it.
- **The pace of gas** (0.005 / 0.01 / 0.02 mmol per second for slow / steady / vigorous) is chosen
  so limewater visibly goes milky and then clears. It is not a measured rate, and the code says so.
- **The limewater precipitate is called "calcium carbonate (marble chips)".** The precipitate
  and the marble on the shelf are one record, `caco3_s`. Renaming the record "Calcium carbonate"
  would read better wherever a reaction makes it.
- **The pH of half-reacted limewater reads 8, the rule's curated value,** while calcium
  hydroxide is still in excess. It would really still be strongly alkaline. Calcium hydroxide is
  not marked as a strong base (`acidBase`), because its curated pH of 12.4 and the pH worked out
  from 0.023 M (about 12.7) disagree. Which to trust is a decision for you.
- **Hydrogen through limewater reads "No observable change".** That is right, and it comes from
  an existing assertion: calcium and water make exactly limewater and hydrogen, and that rule's
  curated amounts say the two do nothing more to each other. No new `noReaction` rules were
  needed for the tests. Oxygen through limewater still has none.

## 23. Gas jars and gas tests (BUILD_PHASE_2.md stage 2.3.3)

Pages opened 2026-12-14.

### Sources

- **Jim Clark, chemguide (Core Chemistry 14–16): "Collecting and testing gases"**,
  https://chemguide.co.uk/14to16/analysis/gases.html.
  - **The tests:** hydrogen gives a squeaky pop with a lighted splint; oxygen relights a glowing
    splint; ammonia turns damp red litmus blue; chlorine turns damp blue litmus red, then
    bleaches it white.
  - **Collecting:**
    - over water is fine for hydrogen and oxygen, and common for carbon dioxide although it is
      slightly soluble;
    - ammonia (extremely soluble) and chlorine (moderately soluble) cannot be collected over water;
    - upwards suits gases lighter than air (hydrogen, ammonia);
    - downwards suits heavier ones (carbon dioxide, chlorine);
    - oxygen can be collected downwards if it is wanted dry.
- **Wikipedia, "Splint (laboratory equipment)":** the squeaky pop, and the glowing splint
  re-igniting in oxygen.
- **Wikipedia, "Litmus":** ammonia turns red litmus blue; chlorine bleaches blue litmus white.
- **Wikipedia, "Pneumatic trough":** hydrogen, oxygen and nitrogen are collected over water.
  It is the only source for nitrogen: over water only, with no upward or downward record.

### For the owner to check

- **Carbon dioxide and a lit splint have no record.** The splint going out is the familiar
  result. No page that would open says it: the BBC pages refuse automated reading, and Wikipedia's
  Carbon dioxide article only says CO₂ puts out flames in general. So the lit splint in carbon
  dioxide says the lab has no record. The test for CO₂ remains the limewater. A source would let
  `gas-tests.json` gain the line, with a note that nitrogen puts the splint out too.
- **No record yet** for hydrogen chloride, sulfur dioxide, nitrogen dioxide and the other gases
  in either file. Their tests and ways of collecting need a page that says so.
- **The pace of the gas** (stage 2.3.2) still applies: 2 mmol of hydrogen from zinc, at the
  curated slow pace, takes about 400 s to fill a jar. That is slow enough that a student may wait.
  A faster display pace would be a one-line change in `gas-transfer.js`, if you prefer.

## 24. Separations: what dissolves, crystallises and boils (BUILD_PHASE_2.md stage 2.4.1)

Pages opened 2026-12-14.

### Sources

- **Wikipedia, "Solubility table":** grams per 100 g of water from 0 to 100 °C. These are the
  `solubilityCurve` numbers:
  - sodium chloride;
  - potassium chloride (no value at 70 °C);
  - potassium nitrate;
  - copper(II) sulfate pentahydrate (no values at 50, 70 and 90 °C).
  - Gaps are left out, not filled in.
- **Wikipedia, "Sodium chloride", "Potassium chloride", "Copper(II) sulfate":** each solution
  leaves that solid when its water is evaporated (`crystallisesAs`).
  - Copper(II) sulfate: the pentahydrate is a bright blue crystal that dissolves in water, and it
    "can easily be produced by crystallization from solution". This page is also the source for
    the new `rxn_dissolution_cuso4_5h2o`.
- **Wikipedia, "Recrystallization", with the Solubility table:** potassium nitrate crystallises
  out of water as it cools. These two pages are inferred together for its `crystallisesAs`;
  neither says it in one sentence.
- **Wikipedia, "Copper(II) oxide":** copper(II) oxide dissolves in sulfuric acid to give copper(II)
  sulfate and water (`rxn_neutralisation_cuo_h2so4`).
- **Wikipedia, "Silicon dioxide" and "Sand":** silica is the major constituent of sand, and it is
  poorly soluble. This is the source for the four new sand-and-salt "nothing happens" rules.
- **Wikipedia, "Ethanol":** miscible with water (`rxn_none_ethanol_water`).
- **Wikipedia, "Distillation" and "Azeotrope":** a simple distillate is not pure, and ethanol and
  water cannot be distilled past 95.6% ethanol. These are the sources for the notebook's caveat in
  `src/data/separation.json`.

### For the owner to check

- **Two temperature changes are worked out, not read from a page:**
  - `rxn_neutralisation_cuo_h2so4`, +15 °C: from standard enthalpies, about −64 kJ/mol, on the
    basis of 1 M acid with the oxide in excess.
  - `rxn_dissolution_cuso4_5h2o`, −1 °C: dissolving the blue crystals takes in about 6–12 kJ/mol,
    for 10 g in 100 mL.
  - The Copper(II) sulfate page says only that "it exothermically dissolves", which is true of
    the anhydrous white powder, not the blue crystals. So the page was not used for the number.
- **Display choices, not measurements:**
  - filter paper holds 0.5 mL of filtrate;
  - a residue counts as clean below 1 µmol of anything dissolved. Two 10 mL washes clean the lead
    iodide.
  - boiling takes off 0.05, 0.1 or 0.2 mL a second by burner setting.
  - No page that would open gives any of these.
- **Simplifications:**
  - 1 mL of a solution's water is taken as 1 g when reading the curve;
  - the water locked into copper sulfate crystals is not taken out of the solution;
  - the small shrink in volume when ethanol meets water is ignored.
- **Not available yet:**
  - running off two layers that a solute has moved between, such as bromine from water into
    benzene. The lab cannot yet say where the bromine goes. The notebook says so.
  - boiling down a solution without `crystallisesAs`, such as hydrochloric acid or ammonia
    solution. The solute may leave with the steam.
  - diluting a shelf solution with water, such as 1 M salt solution, is still "not available
    yet", as before this stage. Solids dissolved by the counted rules (salt, potassium nitrate, the
    blue crystals) dilute fine.
  - lead iodide in plain water. Hot water dissolves some of it (the "golden rain"), so no
    "nothing happens" rule was written.

### Stage 2.4.4: the guided experiments

- **Sand (`sio2_s`) is now on the Matric shelf too.** The sand-and-salt separation is a Class 9
  practical. This is a shelf level, not a chemistry claim.
- **The ethanol distillation is heated in a water bath, not over a burner.** Ethanol is
  flammable. A boiling water bath holds the flask at 99 °C, so the water stays behind, as it would
  in the bath.
- **Experiment sources** are the web pages listed above. Each experiment's `source` names them and
  the rules it uses.

## 25. Instrument precision and checked readings (BUILD_PHASE_2.md stage 2.5)

Owner approved 2026-12-14 (`docs/STAGE_2_5_DESIGN.md`):
- no random variation in readings;
- the student reads a burette or cylinder and types the value;
- the titration's titres are checked burette readings.

**Sources opened for `equipment.json`, all on 2026-12-14:**
- **Burette:** 0.1 mL marks, read to 0.05 mL.
  - Labster, "How to read the burette".
  - Middlebury Chem 103 lab, "Using a buret".
  - Wikipedia, Burette (eye level, the bottom of the meniscus).
- **Measuring cylinder (100 mL):** 1 mL marks, read to 0.5 mL.
  - Wikipedia, Graduated cylinder (1 mL divisions on 100 mL).
  - Wikipedia, Significant figures ("± the half of the minimum scale").
- **Thermometer:** read to the nearest 1 °C.
  - Brannan, School boiling water experiments: school glass thermometers are accurate to about
    ±1.0 to 1.5 °C.
  - The plan suggested ±0.5 °C, but no page I could open supports reading a school thermometer
    that closely, so the sourced figure is used.
- **pH paper:** read to the nearest whole pH.
  - Wikipedia, Universal indicator (a distinct colour for each pH from 1 to 14).
  - Wikipedia, pH indicator (used when only rough knowledge of pH is needed).
- **Not usable:** the RSC infographic "Mastering titration apparatus" returned an empty page, so
  it is not cited.

**Display choices, not chemistry:**
- **The end-point patch** lasts from 250 ms (40 or more drops from the end point) to 1.5 s (one
  drop away). Only its colour is curated: the indicator's band at the titrant's pH.
- **The burette's tap:** "Tap: fast" runs about 1 mL a second; "Tap: slow" lets fall about two
  drops a second.
- **A near-miss** is an answer outside the experiment's tolerance but within three times it.
- **A burette or measuring cylinder's label and close look** show no volume or amounts. Reading
  them is the student's job.

**Nothing gives the titre away** (owner approved 2026-12-14). A vessel holding the unknown, or
anything made from it, is marked, and the mark travels with its contents.
- **Its label** gives only the nearest printed mark: "about 50 mL".
- **Its close look** shows no mL or mmol for anything in it.
- **The capacity chip** prints no exact volume for a marked vessel or for a burette or cylinder.
- **The notebook** states no amount from a reaction that used up the unknown or left it over,
  because the acid left after an overshoot tells the true titre.

The only route left is adding up the notebook's per-pour lines ("Poured 0.25 mL from Burette…").
Every action is logged by rule (CLAUDE.md §7), so they stay.

## 26. Mistakes and lab safety (BUILD_PHASE_2.md stage 2.6)

Owner approved 2026-12-14 (`docs/STAGE_2_6_DESIGN.md`):
- technique hazards are approved;
- an unrinsed vessel keeps a small real trace;
- the reactive-metal hazard is too big a piece;
- a held tube's mouth is the student's choice.

**Sources opened for `technique-hazards.json`, all on 2026-12-14:**
- **Water into concentrated acid:** University of Illinois Division of Research Safety, Mineral
  Acids. Always add acid to water; water added to concentrated acid can boil violently and
  splash.
- **Heating a closed vessel:**
  - Cornell EHS, General Equipment Set Up: never heat a closed container.
  - USC EHS, burner safety: the same.
- **Spill:**
  - Illinois DRS: clean acid spills at once.
  - Geylang Methodist School, science laboratory rules: report spillage to the teacher at once.
  - No page that could be opened says "do not fill past the brim", so the hazard teaches what the
    pages say.
- **Tube pointed at someone:**
  - USC EHS: never point the open end of a heated tube towards anyone.
  - University of Wisconsin, heating a test tube: the same, plus bumping and boil-over.
- **Too big a piece:**
  - LibreTexts UC Davis demos, Reactivity of Alkali Metals: no more than a pea-sized chunk (about
    1/4 inch); larger can explode and throw metal.
  - University of Colorado demo X818: large pieces of potassium explode.
  - `maxPieceG` is worked out from that size and the curated densities: Na 0.13 g, K 0.12 g. The
    shelf's small piece is 0.1 g.

**Sources opened for `safety-check.json`:**
- **Goggles:**
  - Carolina, Lab safety dos and don'ts (chemical splash goggles).
  - UFT, lab safety rules for students (goggles when heating).
- **Lab coat:** Carolina (a lab coat or chemical-resistant apron).
- **Hair:** UFT (tied back so it cannot catch fire).

**Pages that could not be used:**
- Frostburg "always add acid" (its domain no longer resolves).
- Oklahoma State ChemSource (refused the connection).
- RSC alkali metals (returned an empty page).
- Harvard demonstrations (403).
- Reed College lab manual (timed out).
- Wikipedia: Sodium, Bumping, Test tube and Laboratory safety (connection reset).
- The ASE and CLEAPSS PDFs were not downloaded.

**Trace volumes (`contamination.json`)** are estimates, as the owner approved: no source gives
how much clings to glass.

**Not done:**
- Pouring a vessel completely empty leaves no trace; only **Empty** does.
- A trace that no reaction rule uses waits on the glass and is never mixed in to make a "not
  available yet".
- The safety check covers goggles, coat and hair only. Where none of those protects (a gas
  breathed in), the alert says a fume hood does.

## 27. Viva questions and new experiments (BUILD_PHASE_2.md stage 2.9)

Owner approved 2026-12-15 (`docs/STAGE_2_9_DESIGN.md`): viva questions and new experiments come
from web pages actually opened, and each is marked `notebookChecked: false` until a person checks
it against the Punjab/FBISE practical notebook.

**How each was checked:** every intended answer was read against the page itself, not against a
summary of it. An answer the page did not state was dropped or reworded to say only what the
page says. All pages were opened on 2026-12-15.

**Pages used:**
- **Wikipedia:**
  - Titration
  - Neutralization (chemistry)
  - Universal indicator
  - Lead(II) iodide
  - Reactivity series
  - Single displacement reaction
  - Rust
  - Hard water
  - Water softening
  - Litmus
  - Ammonia
  - Thiocyanate
  - Iodine–starch test
  - Fehling's solution
  - Reducing sugar
  - Biuret test
  - Soap scum
  - Detergent
  - Haloform reaction
  - Iodoform
  - Fractional distillation
  - Azeotrope
  - Distillation
  - Silver chloride
  - Amphoterism
  - Aluminium hydroxide
  - Cobalt(II) chloride
  - Sodium chloride
  - Silicon dioxide
  - Filtration
  - Evaporation
  - Copper(II) oxide
  - Copper(II) sulfate
  - Hydrogen peroxide
  - Catalysis
  - Calcium hydroxide (limewater)
  - Calcium carbonate
  - Flame test
  - Salt (chemistry)
- **chemguide:**
  - acid-base indicators
  - iron
  - halogenation of alkenes
  - period 3 hydroxides
  - ligand exchange
  - 14-16 testing for positive ions
  - 14-16 testing for gases
- **Others:**
  - Compound Interest, Golden rain
  - LibreTexts (Los Medanos College lab manual), Buret use

**Dropped or reworded because the page did not say it:**
- **Dropped:**
  - why a burette is rinsed (the page says what with, not why);
  - that iron(II) gives no colour with thiocyanate;
  - that starch is non-reducing;
  - that an alkane leaves bromine water orange;
  - that soap lathers only once the hardness is used up;
  - which way a condenser's water flows;
  - that the blue of copper sulfate fades as zinc takes the copper.
- **Reworded:**
  - rust is "a mixture of iron oxides";
  - sand is "very poorly soluble", not insoluble;
  - iron is "relatively unaffected" by dry oxygen.

**Pages that could not be used:**
- Save My Exams revision notes (the article text did not come through).
- University of Oregon CIDER (it redirected to a different page).
- Two chemguide 14-16 pages, on alkenes and on metals with acids (the fetch was refused).

**New experiments:** five, built only from reactions already in reactions.json, so no new
chemistry entered the data. Their theory and viva rest on the pages above, and their reactions
on the sources those rules already carry.
