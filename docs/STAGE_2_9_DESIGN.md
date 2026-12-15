# Stage 2.9 — Guided mode depth: design

Owner decisions, 2026-12-15, all four as recommended:

1. **The marking scheme below is approved.** It is out of 30, like a Punjab Inter practical,
   with a pass at 33% as FBISE sets it. The viva is shown after the exam but not scored, as
   FBISE's practical-based assessment does.
2. **Observations are marked by choice.** The student writes their observation as usual, then
   picks what they saw from three or four statements.
3. **"Lock steps" means the teacher moves the step on.** The lab PCs are not networked, so the
   lock is on the projector PC: a finished step waits for the teacher's Next.
4. **Viva questions and new experiments are sourced from web pages actually opened.** Each is
   marked as not yet checked against the Punjab/FBISE practical notebook, a printed book Claude
   cannot open, so a teacher can check it later.
5. **During an exam the notebook holds back what was seen** (owner's choice, 2026-12-15). Each
   automatic line shows only what was done, its first sentence, with "What was seen is shown when
   you hand in." Compare with reference is held back too. Everything appears at hand-in, so the
   lab never gives an observation away before the student has picked one.

Where the scheme comes from:
- [FBISE, Conduct of practical examination](https://mail.fbise.edu.pk/regulations_new/6-CONDUCT%20OF%20PRACTICAL%20EXAMINATION.pdf):
  the pass mark for a practical is 33% of the maximum.
- [FBISE, Chemistry PBA SSC model paper](https://mail.fbise.edu.pk/ModelPaper/2025/Practical%20Based%20Assessment%20Composite/Final%20Chemistry%20PBA%20SSC%20Merged.pdf):
  practical-based assessment gives no marks for the notebook or the viva.
- Reports of the Punjab boards' 2026 policy, for example
  [Result.pk](https://www.result.pk/educom/punjab-boards-implement-centralized-practical-marking-2026-60310.htm):
  chemistry practicals are out of 30, with 14 for performance, notebook and viva and 16 for the
  written part.

## 2.9.1 Practical-exam mode

An exam is a guided run with three differences:
- **No hints.** The hint button is hidden. A wrong action is not explained: the step card says
  only that the action does not complete the step.
- **No undo.** Guided mode already has none (stage 2.6).
- **A score at the end.** The full marking is shown only when the run ends, whether finished or
  ended early.

### The marking scheme (approved)

**Out of 30; a pass is 10 (33%).**

**Procedure, 12 marks.** Each step has an equal share:

| How the step was done | Share |
|---|---|
| Right first time | full |
| After a wrong action, while it was the current step | half |
| Out of order: a later step was attempted while this one was current | half |
| Never done (the exam was ended early) | 0 |

Each technique hazard raised during the exam (stage 2.6) takes off 1 mark, never below 0. Those
are water into acid, heating a closed vessel, a spill, a tube pointed at a neighbour and too big a
piece.

**Observations, 9 marks.** Each marked observation step has an equal share: the full share for
picking the right statement, 0 otherwise. An observation step with no curated truth (see below) is
recorded but not marked.

**Calculation, 9 marks.** For an experiment with an `enterResult` step:
- **Readings, 3 marks:** the share of checked readings that are the right value at the right
  precision (stage 2.5).
- **Answer, 6 marks:** within the curated tolerance, 6; within twice it, 3; otherwise 0.

**With no calculation in the experiment,** the marks are procedure 15 and observations 15. With no
marked observation either, procedure takes all 30.

The result page gives every mark with its reason, in the notebook's own words.

### What a student picks from

Each observation step may carry a curated `observe` field naming what is true at that step:
- `{ "reaction": "<rule id>" }`: the statement is that rule's seen effects, worded by the engine
  from curated data. A temperature change is left out, because it is measured, not seen.
- `{ "chemical": "<id>" }`: the statement is that substance's curated appearance, for example
  "A clear, colourless solution."

**The wrong statements are real observations from other reactions,** never invented:
- none of them comes from a reaction or chemical this experiment observes;
- none shares a colour word or a kind of change (precipitate, gas, colour, fading, dissolving)
  with the right one, so a student who saw it truly can tell them apart.

The choice is the same every time for the same step, so two attempts compare fairly, but the right
answer's position changes from step to step.

**Steps not marked:** an observation step without `observe` is still recorded. The result page
says how many observation steps were marked. Examples are a litmus colour after a gas test, a
thermometer reading during a distillation and crystals forming as a solution cools: their truth
lives in tools and separations, not in one reaction.

### Where it lives

- `src/core/exam.js` (new, pure): the choices for each observation step and the marking.
- `engine.observationFor(reactionId)` (new, read-only): the engine's sentence for a rule's seen
  effects, with nothing new worded. No reaction changes.
- `src/ui/guided.js`: the exam switch, hidden hints, the choice on the step card and the result
  page.

## 2.9.2 Viva questions

Each experiment gets 3 to 5 questions in experiments.json:

```json
"viva": [{
  "question": "Why is the burette rinsed with the acid and not with water?",
  "choices": ["...", "...", "...", "..."],
  "answer": "the text of the right choice",
  "explanation": "...",
  "sources": [{ "ref": "...", "url": "...", "checked": "2026-12-15", "covers": ["viva"] }],
  "notebookChecked": false
}]
```

- **They are multiple choice,** so each is marked the same way every time.
- **The explanation is shown once a choice is picked,** right or wrong.
- **Each one has a web source that was actually opened.** `notebookChecked: false` until a
  teacher has compared it with the practical notebook.
- **The viva comes after the result page,** in guided and exam runs alike, and is not scored.

## 2.9.3 Teacher / projector mode

A **Teacher** menu on the top bar holds the switches a teacher sets once for a class: the safety
check, projector mode, lock steps and the developers' contract trace. The safety check and the
contract trace moved there from the top bar, which had no room for two more switches.

Projector mode is kept on the PC like the safety check:
- the text and the controls are larger;
- the notebook is collapsed;
- the current step is shown in large type across the top of the bench;
- the top bar drops the app's name and the mode label, which the step card already shows, so it
  stays one row. A "Show notebook" button on the bench brings the notebook back.

Everything is drawn 1.15 times larger, so the bench is still big enough to work on at 1366×768.

With **Lock steps** on, a finished step does not move on by itself: "Next step" appears, and the
class moves on when the teacher presses it. Only what is shown waits: the run itself has
already moved on, so a student who goes ahead is not stopped. Lock steps works only in projector
mode, and starts off each time the app opens.

## 2.9.4 Printable results

**Save as PDF to print** on the result page saves the result page as a one- or two-page A4 PDF:
the score and its reasons, the expected result beside the bench, and the viva with any answers
picked. It uses Electron's own print-to-PDF, offline, through a sixth bridge function,
`printResults`. The page sends nothing: the main process asks where to save the file, the way
Export does, then prints the window, and the page's print styles leave only the results. On
paper the page carries the date and blank lines for a name and roll number, written by hand,
because the lab keeps no names.

## 2.9.5 More experiments

The plan asks for four. The titration with a calculation already exists
(`exp_acid_base_titration`), so these are new:
- preparing and testing carbon dioxide, hydrogen and oxygen;
- salt analysis from start to finish, an anion and then a cation;
- preparing a pure, dry salt.

Each one uses only reactions already in reactions.json, or new rules sourced the usual way. Each
is marked `notebookChecked: false`.

**Built (2026-12-15).** Five, all from reactions already in reactions.json:

| Experiment | Reactions it uses |
|---|---|
| `exp_gas_prep_hydrogen` | zinc in dilute hydrochloric acid, then a lit splint |
| `exp_gas_prep_oxygen` | hydrogen peroxide with a manganese(IV) oxide catalyst, then a glowing splint |
| `exp_gas_prep_carbon_dioxide` | marble chips and acid, the gas led down a delivery tube into limewater |
| `exp_salt_analysis_sodium_carbonate` | a flame test (sodium), then acid and limewater (carbonate) |
| `exp_pure_salt_sodium_chloride` | equal volumes of 1 M acid and alkali, checked neutral, then boiled down to crystals |

A delivery tube is now a guided step (`fitDeliveryTube`), reported by the interface the way a
filter or a condenser is. Nothing in `src/core/` changed for it.

The pure salt is not dried on the bench: the bench cannot dry crystals between filter papers, so
the last step says that a real lab does.
