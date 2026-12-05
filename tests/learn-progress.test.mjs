import test from 'node:test';
import assert from 'node:assert/strict';

const key = 'puzzle-lab:learn';
let serial = 0;
const page = () => import(`../js/learn/progress.js?page=${++serial}`);

function storage(t, legacy) {
  const entries = new Map();
  if (legacy) entries.set(key, JSON.stringify(legacy));
  const store = {
    get length() { return entries.size; },
    key(i) { return [...entries.keys()][i] ?? null; },
    getItem(k) { return entries.get(k) ?? null; },
    setItem(k, v) { entries.set(k, v); },
    removeItem(k) { entries.delete(k); },
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  return store;
}

test('a first scored pass preserves fractional seconds and a legacy unscored pass', async t => {
  storage(t, { version: 1, test: { passed: true, attempts: 1, best: null } });
  const tab = await page();
  assert.deepEqual(tab.load().test, { passed: true, attempts: 1, best: null });
  tab.recordTest({ passed: true, moves: 81, seconds: 67.125 });
  const fresh = await page();
  assert.deepEqual(fresh.load().test, { passed: true, attempts: 2, best: { moves: 81, seconds: 67.125 } });
});

test('simultaneous same-lesson writes retain both completions and the legacy baseline', async t => {
  const store = storage(t, { version: 1, steps: { 2: { practised: 1, clean: 1 } } });
  const a = await page(), b = await page();
  const write = store.setItem;
  store.setItem = (key, value) => {
    store.setItem = write;
    b.recordStep(2, { hints: 0 });
    write(key, value);
  };
  a.recordStep(2, { hints: 1 });
  assert.deepEqual((await page()).load().steps[2], { practised: 3, clean: 3, learned: true });
});

test('reset during another tab’s pending write discards pre-reset work', async t => {
  const store = storage(t);
  const a = await page(), b = await page();
  b.recordStep(1, { hints: 0 });
  const write = store.setItem;
  store.setItem = (key, value) => {
    store.setItem = write;
    b.reset();
    write(key, value);
  };
  a.recordStep(2, { hints: 0 });
  a.recordStep(3, { hints: 0 });
  const progress = b.load();
  assert.equal(progress.steps[1].clean, 0);
  assert.equal(progress.steps[2].clean, 0);
  assert.equal(progress.steps[3].clean, 1);
});
