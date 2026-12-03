import test from 'node:test';
import assert from 'node:assert/strict';
import { best, averageOf5, isNewBest, formatTime } from '../js/stats/statsMath.js';
import { createStore, STORAGE_KEY } from '../js/stats/store.js';

const solves = times => times.map(time => ({ time, moves: 42, at: 1000 }));
function fixture(initial = null) {
  let value = initial;
  const storage = { getItem: () => value, setItem: (key, next) => { assert.equal(key, STORAGE_KEY); value = next; } };
  return { store: createStore(() => storage), storage };
}
test('best and strictly new best, including first solve and ties', () => {
  assert.equal(best([]), null);
  assert.equal(best(solves([300, 100, 200])), 100);
  assert.equal(isNewBest([], 100), true);
  assert.equal(isNewBest(solves([300, 100]), 99), true);
  assert.equal(isNewBest(solves([300, 100]), 100), false);
  assert.equal(isNewBest(solves([300, 100]), 200), false);
});
test('Ao5 requires five, uses latest five, and drops exactly one of each extreme', () => {
  assert.equal(averageOf5([]), null);
  assert.equal(averageOf5(solves([1, 2, 3, 4])), null);
  assert.equal(averageOf5(solves([500, 100, 400, 200, 300])), 300);
  assert.equal(averageOf5(solves([99999, 500, 100, 400, 200, 300])), 300);
  const rows = solves([100, 100, 200, 500, 500]);
  assert.equal(averageOf5(rows), 800 / 3);
  assert.deepEqual(rows.map(row => row.time), [100, 100, 200, 500, 500]);
});
test('compact time truncates at minute boundaries', () => {
  for (const [ms, expected] of [[0, '0.0s'], [99, '0.0s'], [7399, '7.3s'], [59990, '59.9s'], [60000, '1:00.0'], [67399, '1:07.3'], [3600000, '60:00.0']]) {
    assert.equal(formatTime(ms), expected);
  }
});
test('store treats corrupt JSON and wrong shapes as empty', () => {
  for (const raw of ['{', 'null', '[]', '42', '{"cube-3":{}}', '{"cube-3":[{"time":-1,"moves":2,"at":100}]}', '{"cube-3":[{"time":1,"moves":"2","at":100}]}']) {
    const { store } = fixture(raw);
    assert.deepEqual(store.get('cube-3'), []);
    store.add('cube-3', solves([100])[0]);
    assert.equal(store.get('cube-3').length, 1);
  }
});
test('store caps at 100 newest, isolates puzzles, persists and clears one', () => {
  const { store, storage } = fixture();
  store.add('cube-2', solves([50])[0]);
  store.add('cube-4', solves([60])[0]);
  store.add('mirror', solves([70])[0]);
  for (let time = 0; time < 105; time++) store.add('cube-3', solves([time])[0]);
  const restored = createStore(() => storage);
  assert.deepEqual(restored.get('cube-3').map(row => row.time), Array.from({ length: 100 }, (_, i) => i + 5));
  restored.clear('cube-3');
  assert.deepEqual(store.get('cube-3'), []);
  assert.deepEqual(store.get('cube-2'), solves([50]));
  assert.deepEqual(store.get('cube-4'), solves([60]));
  assert.deepEqual(store.get('mirror'), solves([70]));
  restored.clear('mirror');
  assert.deepEqual(store.get('mirror'), []);
  assert.deepEqual(store.get('cube-4'), solves([60]));
});
test('storage access, reads and quota failures never throw', () => {
  const fail = () => { throw new Error('Storage unavailable'); };
  for (const getStorage of [fail, () => ({ getItem: fail, setItem: fail }), () => ({ getItem: () => null, setItem: fail })]) {
    const store = createStore(getStorage);
    assert.deepEqual(store.get('cube-3'), []);
    assert.doesNotThrow(() => store.add('cube-3', solves([1])[0]));
    assert.doesNotThrow(() => store.clear('cube-3'));
  }
});
