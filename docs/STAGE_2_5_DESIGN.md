# Stage 2.5 — Real technique and real measurement: design

Owner approved 2026-12-14, choosing the recommended option each time:

1. **No random variation in readings.** A reading is the true value rounded to the instrument's
   curated precision. Every error a student sees comes from their own technique: parallax,
   running past the end point, or recording to the wrong precision. A careful student always gets
   a correct result. Random scatter would let a careful student fail through no fault of their
   own, and the bench would disagree with itself.
2. **The student reads the meniscus and types the value.** The close look's reading lens shows
   the scale and the meniscus, but no number. The student types what they read, and only then
   does the lab say the true reading. This applies in Free Lab as well as guided mode.
3. **The titration's titres become checked burette readings.** A new guided step type,
   `enterReading`, asks for a start or final reading. Each one is compared with the truth, and the
   final answer names the reasons when it misses.

## What is curated — `equipment.json`

Each measuring instrument carries its precision, with sources (`covers` set to `precision`):

| id | unit | division | readTo | source |
|---|---|---|---|---|
| `burette` | mL | 0.1 | 0.05 | Labster, "How to read the burette"; Middlebury Chem 103 lab |
| `cylinder` | mL | 1 | 0.5 | Wikipedia, Graduated cylinder (1 mL divisions on 100 mL); Wikipedia, Significant figures (± half the smallest division) |
| `thermometer` | °C | 1 | 1 | Brannan, school thermometers are accurate to about ±1 °C |
| `ph_paper` | pH | 1 | 1 | Wikipedia, Universal indicator (a distinct colour for each whole pH) |

The plan suggested ±0.5 °C for the thermometer. No page I could open supports reading a school
thermometer closer than its ±1 °C accuracy, so it is read to the nearest degree.

Beakers and conical flasks are not measuring instruments. Their rough marks stay in
`src/ui/meniscus.js`, which labels them "approximate: not for measuring".

## Engine (src/core/)

- **`precision.js` (new, pure):**
  - the instrument records;
  - rounding to `readTo`, and formatting to its decimal places;
  - `checkRecorded(text, instrument, trueValue)`, which reads the student's typed text. "10.1"
    and "10.10" are different records: the first is recorded too coarsely for a burette, and the
    second is right.
- **`tools.js`:** the thermometer and pH paper show their readings to the curated precision. The
  reading's `value` stays exact; the text and a new `shown` field carry the rounded figure.
- **`actions.js`:**
  - **`readScale(containerId, text, { eye })`** writes the notebook entry: "You read the burette
    as 10.05 mL. The true reading is 10.05 mL: right, and recorded to the burette's 0.05 mL." A
    wrong reading taken from above or below eye level names parallax.
  - **After a final burette reading**, the entry also says how far the student ran past the end
    point, in drops: the titrant left over in the vessel the burette last ran into, divided by
    the burette's own molarity. This is plain arithmetic on amounts the engine already has.
- **`experiments.js`:**
  - **`enterReading`:** any reading on the named vessel completes the step, as `enterResult`
    does. The checks it found are kept for the run.
  - **The final answer:** when it is outside the tolerance but within three times it, it is "a
    near-miss", and the reasons found are listed: misread readings, readings recorded to the
    wrong precision, and running past the end point.

## Bench (src/ui/)

- **Burette:** a tap with three positions, Closed, Slow and Fast, plus "1 drop".
  - Slow lets one drop fall at a time; Fast is a stream.
  - The 0.5 mL and 5 mL buttons go: a real stopcock has no "deliver exactly 5 mL".
- **End-point flash:** each drop into a vessel holding an indicator flashes a patch of the
  indicator's colour at the titrant's own curated pH.
  - The patch fades faster when far from the end point and lingers when close to it.
  - How close is the number of drops' worth of the opposing strong acid or base left in the flask,
    which is arithmetic on curated amounts.
  - The colour itself is always the curated band, and the patch is display only.
- **Close look:** the lens has an input, "Your reading (mL)", and a Record button. The number is
  shown only after the student has recorded a reading.
