# Performance — the busy-bench baseline

The app must hold **30 frames a second** on a school lab PC: an Intel i5 5th gen (or i3 4th gen),
8 GB RAM, integrated graphics only, a 1366×768 screen (CLAUDE.md §2). This file holds the numbers
the performance test compares against (BUILD_UI.md stage UI.10.2).

## The test

```
npm run perf
```

This opens the app in a window at 1366×768 and builds a busy bench, the way a student would:

1. a 100 mL beaker of water at full heat with a thermometer in it: boiling, steam, shimmer;
2. a 250 mL beaker of brine with the current on: hydrogen and chlorine bubbling off both
   electrodes the whole time;
3. a boiling tube where magnesium meets hydrochloric acid: a vigorous burst of hydrogen;
4. a conical flask where potassium iodide meets lead nitrate: a yellow precipitate falling.

The test waits for the water to boil. It then times every frame for ten seconds. Every 2.5 seconds
during that time the tube and the flask are emptied and their reaction run again, the way a
student repeats a trial. So all four vessels stay busy and the notebook keeps writing. The test also
checks that they really were busy: the water boiled, and bubbles and falling grains were seen.

**Why the tube is emptied rather than topped up with acid.** The engine has no amounts yet. When a
rule runs, both reactants are removed, even magnesium that was in excess. A second pour of acid then
meets only magnesium chloride, and the notebook says the combination is not in the lab. A fresh
start is the honest repeat.

**Checking the test can fail:** `npm run perf -- --add-work 1` wastes one extra millisecond in
every frame, like a slow new effect would. On the development PC that reads 36% slower and fails.
Such a run is never recorded as a baseline.

**It fails when:**

- the average frame is **more than 20% slower** than this machine's baseline below;
- the average frame is slower than **33.3 ms**, which is under 30 fps;
- the machine has **no baseline** yet. An unchecked result is not a pass.

**The frame cap is lifted while it runs.** A screen normally caps the app at 60 frames a second, and
a capped number hides a slowdown until it is a big one. So each frame is drawn as soon as the last is
done, and the average frame time is the real cost of drawing the bench. That is why a fast PC reads
far above 60 fps here.

The effects tier is forced to Full (or to Low with `--tier low`), so Auto cannot lighten the bench
halfway through.

## Recording a baseline

```
npm run perf -- --record
npm run perf -- --record --tier low
```

This records the run as the baseline for **this machine**: its processor and graphics, as named
below. A run that fails its own checks is not recorded. That covers a run under 30 fps, or one where
the water never boiled.

Re-record only on purpose: after a change that is meant to cost more, or on new hardware. Say why in
the commit.

**Baselines are per machine.** A number from a fast development PC says nothing about a lab PC, and
comparing the two would fail every run or pass every run. Each machine is checked against its own row.

## Baselines

| Machine | Tier | Average frame (ms) | Frames a second | 95% of frames under (ms) | Recorded |
|---|---|---|---|---|---|
| 13th Gen Intel(R) Core(TM) i7-1355U · Intel(R) UHD Graphics | full | 3.06 | 326 | 6.50 | 2026-11-21 |
| 13th Gen Intel(R) Core(TM) i7-1355U · Intel(R) UHD Graphics | low | 2.88 | 347 | 6.00 | 2026-11-21 |
<!-- baselines end -->

On the development PC (a laptop) five runs of the Full tier ranged from 2.97 to 3.22 ms, a spread
of about 8%, well inside the 20% allowance. A laptop on battery or running hot can be slower.
Plug it in and close other programs before checking or recording.

## When a run fails

Check whether the machine has changed before blaming the change. Run the committed code the same way:
`git stash -u`, then `npm run perf`, then `git stash pop`.

- If the old code is just as slow, the PC is slower today, and the change is not the cause.
  Heat after many runs in a row can do it. Let it cool and run again.
- If only the new code is slow, the change is.

On 2026-11-21, after dozens of test runs, the development laptop read about 6.5 ms for UI.10.3's
code and 7.09 ms for UI.10.2's. That is the same, so the baseline was left alone.

## Start-up and memory (BUILD_PHASE_2.md stage 2.8)

```
npm run dist
npm run startup                       five cold starts
npm run startup -- --runs 3 --soak 10 three starts, then ten minutes of use
```

This runs the **built** app, not the development copy. Each start uses a fresh, empty profile, as
on a PC where the app has never run. The time runs from launching the `.exe` to the moment the lab
is drawn and answers the mouse. app.js marks that moment after its first paint. The soak then
drives the bench the way a class would, round after round: take glassware, add reagents, heat,
empty, reset. It reports the app's memory, counted the way Windows counts it, after one minute and
after ten.

**On the development PC** (13th Gen Intel Core i7-1355U, Intel UHD Graphics), 2026-12-15:

| | Before stage 2.8 | After stage 2.8 |
|---|---|---|
| Cold start to interactive (median) | 522 ms (5 runs) | 511 ms (7 runs) |
| The page's own share of that | 316 ms | 316 ms |
| Memory at start (working set) | 440 MB | 437 MB |
| After 1 minute of use | 496 MB (JS heap 10 MB) | 506 MB (JS heap 10 MB) |
| After 10 minutes of use | 559 MB (JS heap 10 MB) | 567 MB (JS heap 10 MB) |
| Busy bench (`npm run perf`, Full) | 3.45 ms a frame | 3.17 ms a frame |

**Start-up did not get measurably faster here.** The difference is smaller than the spread between
runs, which is about 60 ms. Of the half second:
- about 200 ms is Electron and Chromium starting, before the page exists;
- about 180 ms is loading and running the page's code, of which the app's own JavaScript is only
  about 50 ms;
- about 120 ms is drawing the first frame.

No single piece of the app's own work stands out. The stage 2.8 changes are still in, because
each one takes work off a slow PC's critical path:
- the molecular viewers and their half a megabyte of data now load just after the first screen;
- main.js opens the window before it reads the chemical and reaction lists;
- the shelf's 182 bottles and the notebook's entries are laid out only when scrolled into view.

Two things were tried and left out:
- **Building a reaction lookup index.** A look-up already takes about 2 µs across all 405 rules.
- **Keeping compiled code between launches.** A page loaded from `file://` keeps no V8 code
  cache. A custom scheme with the cache saved about 20 ms on repeat launches, and its first launch
  was far slower, so it was not worth changing how the app loads.

**Memory:** the JavaScript heap stays at 10 MB from the first minute to the tenth, so the app's
own objects are not leaking. The app as a whole grows by about 7 MB a minute while the notebook
fills: 550 entries in ten busy minutes, each one kept on purpose as the student's record. On an
8 GB lab PC, a two-hour lesson at that rate would still be under 1.5 GB.

## Installer size (stage 2.8.3)

| | Before | After |
|---|---|---|
| Installer (`build/Virtual Chemistry Lab Setup 1.0.0.exe`) | 116.6 MB | 108.3 MB |
| Installed folder | 361 MB | 313 MB |
| Chromium language packs | 55 (49 MB) | 1: en-US |

`electronLanguages` in package.json keeps only en-US. These packs hold only Chromium's own words,
such as a text box's right-click menu. The app's text is its own, and on a PC set to another
language Chromium falls back to English. `files` also leaves out three files the app never loads:
`.gitkeep`, the 256 px `icon.png` (the window uses `icon.ico`) and the fonts' README. The font
licences stay with the fonts. Most of what remains is Electron itself: the 239 MB executable.

## Not yet measured

**The lab PC itself** (i5 5th gen, Intel HD integrated graphics) has no row yet. That measurement
is Phase 10, on real hardware: install the app, run `npm run perf -- --record` from a copy of the
project, and add the row. Until then, the 30 fps target is unproven on the hardware that matters.
