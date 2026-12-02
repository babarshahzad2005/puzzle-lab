import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dateKey, dayNumber, puzzleForDay, seedFromDateKey, seededRng, streak, shareText, msUntilLocalMidnight } from '../js/daily/dailyMath.js';
import { createDailyStore, STORAGE_KEY } from '../js/daily/dailyStore.js';
import { createStore, STORAGE_KEY as REGULAR_KEY } from '../js/stats/store.js';
import { generateScramble as cube } from '../js/puzzles/cube/cubeMath.js';
import { generateScramble as pyramid } from '../js/puzzles/pyramid/pyramidMath.js';
import { scramble as tiles } from '../js/puzzles/tiles/tilesMath.js';
import { DailyController } from '../js/daily/DailyController.js';
import { HUD } from '../js/ui/hud.js';

test('Daily starts at local midnight and rotates every six days', () => {
  assert.equal(dayNumber(new Date(2026, 11, 1, 23, 59, 59)), 0);
  assert.equal(dayNumber(new Date(2026, 11, 2)), 1);
  assert.equal(dayNumber(new Date(2026, 11, 2, 23, 59, 59)), 1);
  assert.equal(dayNumber(new Date(2026, 11, 3)), 2);
  assert.equal(dateKey(new Date(2026, 0, 2, 23)), '2026-01-02');
  const cycle = ['cube-3', 'pyramid', 'tiles-4', 'cube-2', 'tiles-3', 'cube-4'];
  for (let n = 1; n <= 60; n++) assert.equal(puzzleForDay(n), cycle[(n - 1) % 6]);
});

test('local calendar arithmetic handles both DST changes and timezone offsets', () => {
  const module = new URL('../js/daily/dailyMath.js', import.meta.url).href;
  const code = `import assert from 'node:assert/strict';
    import {dayNumber,dateKey,msUntilLocalMidnight} from '${module}';
    for(const [month,day,hours] of [[2,14,23],[10,7,25]]) {
      const a=new Date(2027,month,day), b=new Date(2027,month,day+1);
      assert.equal(dayNumber(b)-dayNumber(a),1);
      assert.equal(dayNumber(new Date(+b-1)),dayNumber(a));
      assert.equal(msUntilLocalMidnight(a),hours*3600000);
    }
    assert.equal(dateKey(new Date(2026,11,3,23,59)), '2026-12-03');`;
  execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TZ: 'America/New_York' } });
  assert.equal(msUntilLocalMidnight(new Date(2026, 11, 3, 23, 59)), 60000);
});

test('date seeds reproduce the existing scramble of every Daily puzzle', () => {
  for (const generate of [rng => cube(2, rng), rng => cube(3, rng), rng => cube(4, rng), pyramid, rng => tiles(3, rng), rng => tiles(4, rng)]) {
    const run = key => generate(seededRng(seedFromDateKey(key)));
    assert.deepEqual(run('2026-12-03'), run('2026-12-03'));
    assert.notDeepEqual(run('2026-12-03'), run('2026-12-04'));
  }
});

test('streak uses unique consecutive calendar days, gaps and today/yesterday grace', () => {
  const results = Object.fromEntries(['2026-12-03', '2026-12-04', '2026-12-04', '2026-12-05', '2026-12-07', '2026-12-08'].map(key => [key, {}]));
  assert.deepEqual(streak({}, '2026-12-08'), { current: 0, best: 0 });
  assert.deepEqual(streak(results, '2026-12-08'), { current: 2, best: 3 });
  assert.deepEqual(streak(results, '2026-12-09'), { current: 2, best: 3 });
  assert.deepEqual(streak(results, '2026-12-10'), { current: 0, best: 3 });
  assert.deepEqual(streak(results, '2026-12-04'), { current: 2, best: 2 });
});

test('share text is exact for all six labels', () => {
  for (const [puzzleId, label] of [['cube-2', 'Cube 2×2'], ['cube-3', 'Cube 3×3'], ['cube-4', 'Cube 4×4'], ['pyramid', 'Pyramid'], ['tiles-3', 'Tiles 3×3'], ['tiles-4', 'Tiles 4×4']]) {
    assert.equal(shareText({ n: 7, puzzleId, time: 74299, moves: 61 }, 4),
      `Puzzle Lab Daily #7 · ${label}\n1:14.2 · 61 moves · Streak 4\nhttps://babarshahzad2005.github.io/puzzle-lab/#daily`);
  }
});

function storageFixture() {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  return { values, storage, store: createDailyStore(() => storage) };
}
const result = (n = 1) => ({ n, puzzleId: puzzleForDay(n), time: 74299, moves: 61 });
test('Daily persists first solve only, tracks best streak and clears only Daily', () => {
  const { store, storage, values } = storageFixture();
  const regular = createStore(() => storage);
  regular.add('cube-3', { time: 500, moves: 1, at: 1000 });
  const before = values.get(REGULAR_KEY);
  assert.equal(store.record('2026-12-02', result()), true);
  assert.equal(store.record('2026-12-02', { ...result(), time: 1 }), false);
  assert.equal(store.record('2026-12-03', result(2), { practice: true }), false);
  assert.equal(store.record('2026-12-03', result(2)), true);
  assert.equal(store.read().bestStreak, 2);
  assert.equal(createDailyStore(() => storage).read().results['2026-12-02'].time, 74299);
  store.clear();
  assert.deepEqual(store.read(), { results: {}, bestStreak: 0 });
  assert.equal(values.get(REGULAR_KEY), before);
});
test('Daily store rejects malformed dates/results and survives storage failures', () => {
  const { store, values } = storageFixture();
  for (const raw of ['{', 'null', '[]', '{}', '{"results":[],"bestStreak":0}',
    JSON.stringify({ results: { '2026-02-30': result() }, bestStreak: 1 }),
    JSON.stringify({ results: { '2026-12-02': { ...result(), puzzleId: 'tiles-5' } }, bestStreak: 1 })]) {
    values.set(STORAGE_KEY, raw);
    assert.deepEqual(store.read(), { results: {}, bestStreak: 0 });
  }
  for (const invalid of [{ ...result(), moves: -1 }, { ...result(), time: Infinity }, { ...result(), n: 2 }])
    assert.equal(store.record('2026-12-02', invalid), false);
  for (const getStorage of [() => { throw Error(); }, () => ({ getItem: () => null, setItem: () => { throw Error(); } })]) {
    const unavailable = createDailyStore(getStorage);
    assert.equal(unavailable.record('2026-12-02', result()), true);
    assert.equal(unavailable.record('2026-12-02', result()), false);
    assert.equal(unavailable.read().results['2026-12-02'].time, 74299);
    unavailable.clear();
    assert.deepEqual(unavailable.read().results, {});
  }
});

// Real HUD + Daily controller; the puzzle stand-in uses the real Tiles scramble.
function controllerFixture() {
  const oldDocument = globalThis.document;
  class Node {
    constructor() { this.children = []; this.classList = { add() {} }; this.hidden = false; }
    setAttribute() {}
    querySelector(selector) { return this[selector] ??= new Node(); }
    replaceChildren(...children) { this.children = children; }
    focus() {} select() { this.selected = true; }
  }
  const nodes = new Map();
  const node = id => { if (!nodes.has(id)) nodes.set(id, new Node()); return nodes.get(id); };
  globalThis.document = { body: { dataset: {} }, getElementById: node, createElement: () => new Node(),
    querySelector: selector => selector === 'dialog[open]' ? null : node(selector.slice(1)), dispatchEvent() {} };
  const { store, storage } = storageFixture();
  const hud = new HUD();
  let now = new Date(2026, 11, 5, 12);
  const daily = new DailyController(hud, store, () => now);
  let regularCalls = 0;
  hud.onSolve = solve => daily.active ? daily.record(solve) : regularCalls++;
  hud.onPresent = () => daily.present();
  const puzzle = { queue: [], active: null, reset() { hud.reset(); },
    scramble(rng) { this.board = tiles(4, rng); hud.ready(); } };
  daily.prepare(); daily.attach(puzzle);
  return { daily, hud, puzzle, store, storage, node, regularCalls: () => regularCalls,
    setDate: date => { now = date; }, cleanup: () => { daily.leave(); globalThis.document = oldDocument; } };
}
test('Daily controller restarts identically, freezes official result, and isolates practice from regular stats', () => {
  const f = controllerFixture();
  try {
    const board = [...f.puzzle.board];
    assert.equal(f.hud.armed, true); assert.equal(f.hud.startedAt, null);
    f.hud.userMove(); f.daily.restart();
    assert.deepEqual(f.puzzle.board, board); assert.equal(f.hud.moves, 0); assert.equal(f.hud.startedAt, null);
    f.hud.userMove(); f.hud.solved();
    const official = structuredClone(f.store.read());
    assert.equal(f.daily.locked, true);
    assert.equal(f.node('scramble').textContent, 'Share');
    f.daily.restart(true);
    assert.deepEqual(f.puzzle.board, board);
    f.hud.userMove(); f.hud.userMove(); f.hud.solved();
    assert.equal(f.daily.practiceResult.moves, 2);
    assert.deepEqual(f.store.read(), official);
    assert.equal(f.regularCalls(), 0);
    f.daily.leave(); f.hud.reset(); f.daily.prepare(); f.daily.attach(f.puzzle);
    assert.equal(f.daily.completed, true); assert.equal(f.daily.practice, false);
    assert.equal(f.hud.moves, 1); assert.equal(f.hud.armed, false);
  } finally { f.cleanup(); }
});
test('midnight offers the next puzzle without interrupting practice or recording an expired attempt', () => {
  const f = controllerFixture();
  try {
    f.hud.userMove();
    f.setDate(new Date(2026, 11, 6));
    f.daily.tick();
    assert.equal(f.node('daily-next').hidden, false);
    f.hud.solved();
    assert.equal(f.daily.practice, true);
    assert.deepEqual(f.store.read().results, {});
    let next = 0; f.daily.onNext = () => next++;
    f.daily.tick(); assert.equal(next, 0);
    f.daily.practice = false; f.daily.tick(); assert.equal(next, 1);
  } finally { f.cleanup(); }
});

test('sharing uses the official result through native share, clipboard and selected-text fallback', async () => {
  const f = controllerFixture();
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalMedia = globalThis.matchMedia;
  try {
    f.hud.userMove(); f.hud.solved();
    f.daily.restart(true); f.hud.userMove(); f.hud.userMove(); f.hud.solved();
    const expected = shareText(f.daily.result, 1);
    let shared, copied;
    const navigator = { share: async data => { shared = data.text; }, clipboard: { writeText: async text => { copied = text; } } };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: navigator });
    globalThis.matchMedia = () => ({ matches: true });
    await f.daily.share();
    assert.equal(shared, expected); assert.equal(copied, undefined);
    globalThis.matchMedia = () => ({ matches: false });
    await f.daily.share();
    assert.equal(copied, expected); assert.equal(f.node('scramble').textContent, 'Copied.');
    globalThis.matchMedia = () => ({ matches: true });
    navigator.share = async () => { throw Error(); };
    navigator.clipboard.writeText = async () => { throw Error(); };
    await f.daily.share();
    assert.equal(f.node('daily-share-field').hidden, false);
    assert.equal(f.node('daily-share-field').value, expected);
    assert.equal(f.node('daily-share-field').selected, true);
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
    globalThis.matchMedia = originalMedia;
    f.cleanup();
  }
});
