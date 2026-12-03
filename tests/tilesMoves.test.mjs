// Actual Tiles lifecycle and pointer methods, with scene primitives stubbed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createState, isSolvable } from '../js/puzzles/tiles/tilesMath.js';
import { fitVerticesCamera } from '../js/ui/viewMath.js';
import { orbitBasis } from '../js/ui/orbitViewMath.js';

class Vector3 {
  constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); }
  clone() { return new Vector3(this.x, this.y, this.z); }
  copy(v) { Object.assign(this, { x: v.x, y: v.y, z: v.z }); return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  addScaledVector(v, n) { this.x += v.x * n; this.y += v.y * n; this.z += v.z * n; return this; }
  lerpVectors(a, b, t) { return this.copy(a).addScaledVector(b.clone().sub(a), t); }
}
globalThis.__tilesPrimitives = { Vector3, Group: class { children = []; updateMatrixWorld() {} },
  Plane: class { setFromNormalAndCoplanarPoint() { return this; } } };
let source = await readFile(new URL('../js/puzzles/tiles/TilesPuzzle.js', import.meta.url), 'utf8');
source = source.replace(/import \* as THREE[^;]+;/, 'const THREE = globalThis.__tilesPrimitives;');
source = source.replace(/import \{ RoundedBoxGeometry \}[^;]+;/, '');
source = source.replace("'../Puzzle.js'", JSON.stringify(new URL('../js/puzzles/Puzzle.js', import.meta.url).href));
source = source.replace("'./tilesMath.js'", JSON.stringify(new URL('../js/puzzles/tiles/tilesMath.js', import.meta.url).href));
source = source.replace("'../../ui/motion.js'", JSON.stringify(new URL('../js/ui/motion.js', import.meta.url).href));
const { TilesPuzzle } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
delete globalThis.__tilesPrimitives;
function fixture(size = 4) {
  const counts = { moves: 0, clicks: 0, ready: 0, solved: 0 };
  const puzzle = new TilesPuzzle({ controls: {}, hud: {
    userMove() { counts.moves++; }, undoMove() { counts.moves--; }, setAvailability() {},
    scrambling() { counts.moves = 0; }, ready() { counts.ready++; }, solved() { counts.solved++; }, reset() { counts.moves = 0; },
  }, onDragCommit() { counts.clicks++; } }, size);
  for (let tile = 1; tile < size ** 2; tile++) puzzle.tiles.set(tile, { position: puzzle.position(tile - 1) });
  return { puzzle, counts };
}
const event = (type, x = 0, time = 0) => ({ type, pointerId: 1, button: 0, isPrimary: true, clientX: x, clientY: 0, timeStamp: time });
test('Tiles scramble lifecycle accepts an injected date RNG', () => {
  const { puzzle } = fixture();
  let calls = 0;
  puzzle.scramble(() => { calls++; return .25; });
  assert.ok(calls >= 150);
  const first = [...puzzle.active.state];
  puzzle.reset(); puzzle.scramble(() => .25);
  assert.deepEqual(puzzle.active.state, first);
});
function start(puzzle, tile) {
  return puzzle.onPointerDown(event('pointerdown'), { intersectObjects: () => [{ object: { userData: { tile } }, point: new Vector3() }] });
}
function movePointer(puzzle, amount, time = 100) {
  const point = puzzle.drag.direction?.clone().addScaledVector(puzzle.drag.direction, amount - 1) ?? new Vector3();
  puzzle.onPointerMove(event('pointermove', 20, time), { ray: { intersectPlane: () => point } });
}
test('Tiles multi-slide counts each tile, sounds once, and rapid whole-action undo restores board', () => {
  const { puzzle, counts } = fixture();
  puzzle.move(12); assert.equal(counts.moves, 3); assert.equal(counts.clicks, 1);
  assert.equal(puzzle.canUndo(), false); puzzle.update(1);
  puzzle.move(0); puzzle.update(1); assert.equal(counts.moves, 6);
  puzzle.undo(); puzzle.update(.01); assert.equal(puzzle.canUndo(), true); puzzle.undo();
  puzzle.update(1); puzzle.update(1);
  assert.deepEqual(puzzle.state, createState(4)); assert.equal(counts.moves, 0);
  assert.equal(puzzle.history.length, 0); assert.equal(counts.clicks, 4);
});
test('Tiles click, clamped drag, reverse drag, cancellation and flick use real pointer lifecycle', () => {
  for (const [amount, type, expected] of [[null, 'pointerup', 3], [.49, 'pointerup', 0], [.5, 'pointerup', 3],
    [-1, 'pointerup', 0], [2, 'pointerup', 3], [.9, 'pointercancel', 0], [.9, 'lostpointercapture', 0]]) {
    const { puzzle, counts } = fixture();
    assert.equal(start(puzzle, 13), true);
    if (amount !== null) movePointer(puzzle, amount);
    puzzle.onPointerUp(event(type, 20, 200)); puzzle.update(1);
    assert.equal(counts.moves, expected); assert.equal(counts.clicks, expected ? 1 : 0);
    assert.equal(puzzle.history.length, expected ? 1 : 0);
    assert.equal(puzzle.ctx.controls.enabled, true);
    if (!expected) assert.deepEqual(puzzle.tiles.get(13).position, puzzle.position(12));
  }
  const { puzzle, counts } = fixture(); start(puzzle, 13); movePointer(puzzle, .25, 50);
  puzzle.onPointerUp(event('pointerup', 20, 50)); puzzle.update(1); assert.equal(counts.moves, 3);
});
test('Tiles nonaligned hits own gestures, rim hits do not, keyboard respects edges and modifiers', () => {
  const { puzzle, counts } = fixture();
  assert.equal(start(puzzle, 1), true); movePointer(puzzle, 1);
  puzzle.onPointerUp(event('pointerup')); assert.equal(counts.moves, 0);
  assert.equal(puzzle.onPointerDown(event('pointerdown'), { intersectObjects: () => [{ object: { userData: {} } }] }), false);
  const key = (code, extra = {}) => puzzle.onKeyDown({ code, preventDefault() {}, ...extra });
  key('ArrowLeft'); assert.equal(puzzle.active, null);
  key('ArrowRight', { ctrlKey: true }); assert.equal(puzzle.active, null);
  key('ArrowRight'); puzzle.update(1); assert.equal(counts.moves, 1);
  key('KeyZ', { metaKey: true }); puzzle.update(1); assert.equal(counts.moves, 0);
});
test('Tiles shuffle is one 500ms animation, arms only at completion, reset cancels all work', () => {
  const { puzzle, counts } = fixture();
  puzzle.scramble(); assert.equal(puzzle.active.duration, .5); assert.equal(puzzle.queue.length, 0);
  assert.ok(isSolvable(puzzle.active.state));
  puzzle.move(12); puzzle.scramble(); puzzle.update(.25);
  assert.equal(counts.ready, 0); assert.equal(counts.moves, 0); assert.equal(counts.clicks, 0);
  puzzle.update(.25); assert.equal(counts.ready, 1); assert.equal(puzzle.history.length, 0);
  puzzle.scramble(); puzzle.update(.1); puzzle.reset(); puzzle.update(1);
  assert.deepEqual(puzzle.state, createState(4)); assert.equal(counts.ready, 1);
  start(puzzle, 13); movePointer(puzzle, .8); puzzle.reset();
  assert.equal(puzzle.drag, null); assert.equal(puzzle.active, null); assert.equal(puzzle.history.length, 0);
});
test('Tiles tray silhouette fits mobile bounds at arbitrary orientations and all sizes', () => {
  for (const size of [3, 4, 5]) {
    const { puzzle } = fixture(size);
    for (const angle of [0, .5, 1.7, Math.PI]) for (const elevation of [20, 55, 88]) {
      const basis = orbitBasis(angle, elevation*Math.PI/180);
      const fit = fitVerticesCamera({ vertices: puzzle.fitVertices, direction: basis.back, ...basis,
        focal: 844 / (2 * Math.tan(Math.PI / 12)), width: 390 * .78, height: 450 });
      assert.ok(fit.width <= 390 * .78 + 1e-8); assert.ok(fit.height <= 450 + 1e-8);
    }
  }
});


test('Tiles touch multi-slide gives one commit callback, cancellation and undo give none', () => {
  for (const type of ['pointerup', 'pointercancel']) {
    const { puzzle } = fixture();
    const feedback = [];
    puzzle.ctx.onTouchCommit = type => feedback.push(type);
    start(puzzle, 13); puzzle.drag.pointerType = 'touch';
    puzzle.onPointerUp(event(type)); puzzle.update(1);
    assert.deepEqual(feedback, type === 'pointerup' ? ['touch'] : []);
    puzzle.undo(); puzzle.update(1);
    assert.equal(feedback.length, type === 'pointerup' ? 1 : 0);
  }
});
