// Learn progress contract (PLACEHOLDER — Agent H replaces the internals, keeps the API).
//
// load() -> Progress
//   { version: 1,
//     steps: { 1..7: { practised: number, clean: number, learned: boolean } },
//     test: { passed: boolean, attempts: number, best: { moves: number, seconds: number } | null } }
// recordStep(step, { hints, moves }) -> { progress, learnedNow }
//   One completed step (in guided play or practice). `hints` = highest hint rung
//   used during that step (0 = none, 4 = shown the turn). Clean = hints <= 1.
//   A step is learned after 3 clean completions.
// recordTest({ passed, moves, seconds }) -> progress   (final test: no hints at all)
// reset() -> progress
// Storage: localStorage key 'puzzle-lab:learn', never throws, survives corruption.
const KEY = 'puzzle-lab:learn';
const empty = () => ({ version: 1, steps: Object.fromEntries([1,2,3,4,5,6,7].map(s => [s, { practised: 0, clean: 0, learned: false }])),
  test: { passed: false, attempts: 0, best: null } });
let memory = null;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? null; } catch { return null; } };
const write = p => { memory = p; try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} return p; };
export function load() { return memory ??= (read()?.version === 1 ? read() : empty()); }
export function recordStep(step, { hints = 4 } = {}) {
  const p = structuredClone(load()), s = p.steps[step];
  if (!s) return { progress: p, learnedNow: false };
  s.practised++; if (hints <= 1) s.clean++;
  const learnedNow = !s.learned && s.clean >= 3; if (learnedNow) s.learned = true;
  return { progress: write(p), learnedNow };
}
export function recordTest({ passed, moves, seconds }) {
  const p = structuredClone(load()); p.test.attempts++;
  if (passed) { p.test.passed = true; if (!p.test.best || moves < p.test.best.moves) p.test.best = { moves, seconds }; }
  return write(p);
}
export function reset() { return write(empty()); }
