/**
 * measure-startup.mjs - how long the BUILT app takes to start, and how
 * much memory it holds after a session of use (BUILD_PHASE_2.md stage 2.8.1).
 *
 *   npm run dist        build the app first
 *   npm run startup     five cold starts
 *   npm run startup -- --runs 3 --soak 10    three starts, then ten minutes of use
 *
 * A cold start is timed from launching the .exe to the moment the lab is
 * drawn and answers input: the 'chemlab-interactive' mark app.js sets
 * after its first paint. Each start uses a fresh, empty profile, as on a
 * PC where the app has never run. Of that time, "page" is the part spent
 * loading the page's own code and data, which is what stage 2.8.2 makes
 * smaller; the rest is Electron and Chromium starting.
 *
 * The soak drives the bench the way a class would - taking glassware,
 * adding reagents, heating, emptying, resetting - for the given minutes,
 * and reports the app's memory (all its processes, as Windows counts it)
 * after the first minute and at the end. Memory that keeps climbing
 * between the two is a leak.
 *
 * Results go to the console, to be copied into PERFORMANCE.md by hand.
 * Nothing here ships in the app, and nothing leaves this PC.
 */

import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HELPERS } from './lib/bench-helpers.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const NAME = pkg.build.productName;
const EXE = path.join(ROOT, 'build', 'win-unpacked', `${NAME}.exe`);
const PORT = 9334;

const arg = (flag, fallback) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? fallback : Number(process.argv[i + 1]);
};
const RUNS = arg('--runs', 5);
const SOAK_MIN = arg('--soak', 0);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

if (!existsSync(EXE)) {
  console.error(`No built app at ${path.relative(ROOT, EXE)} - run "npm run dist" first.`);
  process.exit(1);
}

/** The memory of every process of the app, in MB, as Windows counts it. */
function appMemoryMb() {
  const out = execFileSync('powershell', ['-NoProfile', '-Command',
    `$p = Get-Process -Name '${NAME}' -ErrorAction SilentlyContinue; `
    + "'{0} {1}' -f ($p | Measure-Object WorkingSet64 -Sum).Sum, ($p | Measure-Object PrivateMemorySize64 -Sum).Sum"],
  { encoding: 'utf8' }).trim().split(/\s+/).map(Number);
  return { workingSet: Math.round(out[0] / 1048576), private: Math.round(out[1] / 1048576) };
}

/** Launches the app on a fresh profile; resolves with a way to talk to its page. */
async function launch() {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), 'chemlab-startup-'));
  const launchedAt = Date.now();
  const child = spawn(EXE, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${dataDir}`], { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 300 && !target; i += 1) {
    await wait(50);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && t.url.startsWith('file:'));
    } catch {
      // not listening yet
    }
  }
  if (!target) throw new Error('the app never opened its page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let nextId = 1;
  const pending = new Map();
  ws.onmessage = (message) => {
    const data = JSON.parse(message.data);
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data);
      pending.delete(data.id);
    }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const reply = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (reply.result?.exceptionDetails) throw new Error(reply.result.exceptionDetails.exception?.description || 'page error');
    return reply.result?.result?.value;
  };
  const close = async () => {
    try { ws.close(); } catch {}
    child.kill();
    await wait(1500);
    try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  };
  return { launchedAt, evaluate, send, close };
}

/** One cold start: launch to interactive, and the page's own share of it. */
async function coldStart() {
  const app = await launch();
  try {
    let timing = null;
    for (let i = 0; i < 400 && !timing; i += 1) {
      timing = await app.evaluate(`(() => {
        const mark = performance.getEntriesByName('chemlab-interactive')[0];
        const nav = performance.getEntriesByType('navigation')[0];
        return mark ? {
          origin: performance.timeOrigin,
          interactive: mark.startTime,
          scriptsRun: nav.domContentLoadedEventEnd,
        } : null;
      })()`).catch(() => null);
      if (!timing) await wait(50);
    }
    if (!timing) throw new Error('the lab never became interactive');
    await wait(1500);
    const memory = appMemoryMb();
    return {
      totalMs: Math.round(timing.origin + timing.interactive - app.launchedAt),
      pageMs: Math.round(timing.interactive),
      runMs: Math.round(timing.scriptsRun),
      memory,
    };
  } finally {
    await app.close();
  }
}

// What a class does with the bench, over and over: one round a few seconds.
const ROUND = `(async () => {
  const pick = (re) => [...document.querySelectorAll('.vessel-object')].map((e) => e.dataset.containerId).filter((id) => re.test(id)).pop();
  __cap.passSafetyCheck();
  __cap.dismissHazard();
  __cap.press('reset bench'); await __cap.wait(300);
  __cap.press('take a beaker 250'); await __cap.wait(250);
  __cap.press('take a test tube'); await __cap.wait(250);
  __cap.press('bunsen burner'); await __cap.wait(250);
  const beaker = pick(/^beaker/);
  const tube = pick(/tube/);
  await __cap.setQuick(25);
  await __cap.fill(beaker, 'nacl_1m', 1); await __cap.wait(300);
  await __cap.fill(beaker, 'agno3_0_1m', 1); await __cap.wait(600);
  await __cap.setQuick(5);
  await __cap.fill(tube, 'hcl_1m', 1); await __cap.wait(200);
  await __cap.dispense(tube, 'mg_metal'); await __cap.wait(800);
  __cap.dismissHazard();
  await __cap.standOn(beaker, 'burner'); await __cap.wait(300);
  __cap.select(beaker); await __cap.wait(100);
  [...document.querySelectorAll('.bench-controls button')].find((b) => b.textContent.trim() === 'Heat 3')?.click();
  await __cap.wait(2500);
  __cap.dismissHazard();
  return document.querySelectorAll('.notebook-entry__text').length;
})()`;

async function soak(minutes) {
  const app = await launch();
  try {
    await wait(3000);
    await app.evaluate(`(() => { ${HELPERS} return true; })()`);
    const started = Date.now();
    let afterOneMinute = null;
    let rounds = 0;
    let entries = 0;
    while (Date.now() - started < minutes * 60000) {
      entries = await app.evaluate(ROUND);
      rounds += 1;
      if (!afterOneMinute && Date.now() - started >= 60000) {
        await app.send('HeapProfiler.collectGarbage');
        afterOneMinute = { ...appMemoryMb(), heap: await app.evaluate('Math.round(performance.memory.usedJSHeapSize / 1048576)') };
      }
    }
    await app.send('HeapProfiler.collectGarbage');
    await wait(1000);
    const atEnd = { ...appMemoryMb(), heap: await app.evaluate('Math.round(performance.memory.usedJSHeapSize / 1048576)') };
    return { rounds, entries, afterOneMinute, atEnd };
  } finally {
    await app.close();
  }
}

const runs = [];
for (let i = 0; i < RUNS; i += 1) {
  const run = await coldStart();
  runs.push(run);
  console.log(`start ${i + 1}: ${run.totalMs} ms to interactive (page ${run.pageMs} ms, of which its code had loaded and run by ${run.runMs}), memory ${run.memory.workingSet} MB working set, ${run.memory.private} MB private`);
}
console.log(`\nCold start, median of ${RUNS}: ${median(runs.map((r) => r.totalMs))} ms to interactive; the page's own share ${median(runs.map((r) => r.pageMs))} ms; memory at start ${median(runs.map((r) => r.memory.workingSet))} MB working set`);

if (SOAK_MIN > 0) {
  console.log(`\nSoak: ${SOAK_MIN} minutes of use...`);
  const result = await soak(SOAK_MIN);
  const show = (m) => (m ? `${m.workingSet} MB working set, ${m.private} MB private, JS heap ${m.heap} MB` : 'n/a');
  console.log(`  ${result.rounds} rounds, ${result.entries} notebook entries at the end`);
  console.log(`  after 1 minute: ${show(result.afterOneMinute)}`);
  console.log(`  after ${SOAK_MIN} minutes: ${show(result.atEnd)}`);
}
