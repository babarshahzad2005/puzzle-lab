import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, indexToCell, cellToIndex, slidableTiles, slide, isSolvable, isSolved, scramble, arrowTileIndex, commitDrag } from '../js/puzzles/tiles/tilesMath.js';

const seeded = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
test('Tiles coordinate conversion, solved layout and slidable rows/columns', () => {
  for (const size of [3, 4, 5]) {
    const state = createState(size);
    assert.equal(state.length, size ** 2); assert.equal(state.at(-1), 0); assert.ok(isSolved(state));
    for (let i = 0; i < state.length; i++) assert.equal(cellToIndex(...indexToCell(i, size), size), i);
    assert.equal(slidableTiles(state.length - 1, size).length, 2 * (size - 1));
  }
  assert.deepEqual(slidableTiles(4, 3), [1, 3, 5, 7]);
  assert.throws(() => createState(2), RangeError);
});
test('Tiles parity accepts known legal odd/even boards and rejects swapped pairs', () => {
  const boards = [
    [1, 2, 3, 4, 5, 6, 0, 7, 8],
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 13, 14, 15, 12],
    [...Array.from({ length: 20 }, (_, i) => i + 1), 0, 21, 22, 23, 24],
  ];
  for (const board of boards) {
    assert.ok(isSolvable(board));
    const swapped = [...board]; [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    assert.equal(isSolvable(swapped), false);
  }
  assert.equal(isSolvable(Array(9).fill(0)), false);
  assert.equal(isSolvable([1, 2, 0]), false);
});
test('Tiles one- and three-tile slides are immutable and reverse as a whole', () => {
  const state = createState(4);
  for (const [index, count] of [[14, 1], [12, 3], [3, 3]]) {
    const result = slide(state, index);
    assert.equal(result.moved.length, count); assert.equal(result.state[index], 0);
    assert.ok(isSolvable(result.state));
    result.moved.forEach(({ tile, from, to }) => { assert.equal(state[from], tile); assert.equal(result.state[to], tile); });
    assert.deepEqual(slide(result.state, 15).state, state);
  }
  assert.deepEqual(slide(state, 12).state.slice(12), [0, 13, 14, 15]);
  assert.deepEqual(state, createState(4));
  for (const index of [-1, 0, 15, 16]) assert.deepEqual(slide(state, index), { state, moved: [] });
});
test('Tiles arrow directions move the opposite tile into the gap and respect edges', () => {
  for (const size of [3, 4, 5]) for (let gap = 0; gap < size ** 2; gap++) {
    const state = createState(size); [state[gap], state[state.length - 1]] = [0, state[gap]];
    const [r, c] = indexToCell(gap, size);
    const expected = { ArrowRight: c ? gap - 1 : -1, ArrowLeft: c < size - 1 ? gap + 1 : -1,
      ArrowUp: r < size - 1 ? gap + size : -1, ArrowDown: r ? gap - size : -1 };
    for (const [key, index] of Object.entries(expected)) assert.equal(arrowTileIndex(state, key), index);
  }
  assert.equal(arrowTileIndex(createState(4), 'KeyR'), -1);
});
test('Tiles seeded scrambles preserve every tile, parity and non-solved state', () => {
  for (const size of [3, 4, 5]) for (let seed = 0; seed < 300; seed++) {
    let calls = 0; const rng = seeded(seed);
    const state = scramble(size, () => { calls++; return rng(); });
    assert.ok(calls >= { 3: 60, 4: 150, 5: 250 }[size]);
    assert.equal(state.length, size ** 2); assert.ok(isSolvable(state)); assert.equal(isSolved(state), false);
    assert.deepEqual([...state].sort((a, b) => a - b), Array.from({ length: size ** 2 }, (_, i) => i));
    assert.deepEqual(state, scramble(size, seeded(seed)));
  }
  for (const size of [3, 4, 5]) for (const value of [0, .5, .999]) assert.equal(isSolved(scramble(size, () => value)), false);
});
test('Tiles drag snap requires half a cell or a forward flick at least 20% underway', () => {
  assert.equal(commitDrag(.499), false); assert.equal(commitDrag(.5), true);
  assert.equal(commitDrag(.199, .01), false); assert.equal(commitDrag(.2, .003), true);
  assert.equal(commitDrag(.3, -.01), false); assert.equal(commitDrag(0, .01), false);
});
