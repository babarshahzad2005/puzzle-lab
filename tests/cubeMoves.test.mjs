// Exercise real move lifecycle with scene primitives stubbed; no CDN/WebGL needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const url = new URL('../js/puzzles/cube/CubePuzzle.js', import.meta.url);
let source = await readFile(url, 'utf8');
source = source.replace(/import \* as THREE[^;]+;/, `
class Object3D {
  constructor() { this.rotation = { x: 0, y: 0, z: 0, set(x,y,z) { Object.assign(this, {x,y,z}); } }; }
  add() {} updateMatrixWorld() {} attach() {}
}
const THREE = { Group: Object3D, Object3D };
`);
source = source.replace(/import \{ RoundedBoxGeometry \}[^;]+;/, '');
source = source.replace("'../Puzzle.js'", JSON.stringify(new URL('../js/puzzles/Puzzle.js', import.meta.url).href));
source = source.replace("'./cubeMath.js'", JSON.stringify(new URL('../js/puzzles/cube/cubeMath.js', import.meta.url).href));
source = source.replace("'../../ui/motion.js'", JSON.stringify(new URL('../js/ui/motion.js', import.meta.url).href));
const { CubePuzzle } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
function fixture(size = 3) {
  const counts = { moves: 0, clicks: 0, undos: 0 };
  const cube = new CubePuzzle({ controls: {}, hud: { userMove() { counts.moves++; }, undoMove() { counts.undos++; }, setAvailability() {}, solved() {} }, onDragCommit() { counts.clicks++; } }, size);
  cube.isSolved = () => false;
  return { cube, counts };
}
function drag(cube, angle) {
  cube.drag = { pointerId: 1, axis: 'x', layer: 0, angle, selected: [], samples: [{ time: 0, distance: 0 }, { time: 100, distance: 0 }] };
  cube.pivot.rotation.x = angle;
}
test('cube scramble lifecycle accepts an injected date RNG', () => {
  const { cube } = fixture();
  cube.ctx.hud.scrambling = () => {};
  let calls = 0;
  cube.scramble(() => { calls++; return .25; });
  assert.equal(calls, 50);
  const first = structuredClone(cube.queue);
  cube.queue = [];
  cube.scramble(() => .25);
  assert.deepEqual(cube.queue, first);
});
test('half-turn commit counts once, animates from live angle, and undo reverses whole entry', () => {
  const { cube, counts } = fixture();
  drag(cube, Math.PI * .8);
  cube.onPointerUp({ pointerId: 1, type: 'pointerup' });
  assert.deepEqual(counts, { moves: 1, clicks: 1, undos: 0 });
  assert.equal(cube.active.turns, 2);
  cube.update(.01);
  assert.ok(cube.pivot.rotation.x > Math.PI * .8 && cube.pivot.rotation.x < Math.PI);
  cube.update(1);
  assert.deepEqual(cube.history, [{ axis: 'x', layer: 0, direction: 1, turns: 2 }]);
  cube.undo();
  assert.equal(cube.queue[0].turns, 2);
  assert.equal(cube.queue[0].direction, -1);
  cube.update(1);
  assert.equal(cube.history.length, 0);
  assert.equal(counts.undos, 1); // undo takes the move back instead of adding one
  assert.equal(counts.moves, 1);
});
test('rapid undo clicks queue up instead of being dropped', () => {
  const { cube, counts } = fixture();
  for (const angle of [Math.PI / 2, -Math.PI / 2]) {
    drag(cube, angle);
    cube.onPointerUp({ pointerId: 1, type: 'pointerup' });
    cube.update(1);
  }
  assert.equal(cube.history.length, 2);
  cube.undo();
  cube.update(.01); // first undo is mid-animation
  assert.equal(cube.canUndo(), true);
  cube.undo();
  assert.equal(cube.history.length, 0);
  cube.update(1); cube.update(1);
  assert.equal(counts.undos, 2);
});
test('undo waits while a user move is still pending', () => {
  const { cube } = fixture();
  drag(cube, Math.PI / 2);
  cube.onPointerUp({ pointerId: 1, type: 'pointerup' });
  cube.update(1);
  cube.enqueue({ axis: 'y', layer: 0, direction: 1, source: 'user' });
  assert.equal(cube.canUndo(), false);
});
test('zero snaps and cancellation never count, click, or create history', () => {
  for (const [angle, type] of [[.1, 'pointerup'], [2, 'pointercancel'], [-2, 'lostpointercapture']]) {
    const { cube, counts } = fixture();
    drag(cube, angle);
    cube.onPointerUp({ pointerId: 1, type });
    assert.equal(cube.active.turns, 0);
    cube.update(1);
    assert.deepEqual(counts, { moves: 0, clicks: 0, undos: 0 });
    assert.equal(cube.history.length, 0);
    assert.equal(cube.pivot.rotation.x, 0);
  }
});
test('queue pauses during a live drag and resumes after settling', () => {
  const { cube } = fixture();
  drag(cube, .1);
  cube.enqueue({ axis: 'y', layer: 0, direction: 1, source: 'user' });
  cube.update(1);
  assert.equal(cube.active, null);
  assert.equal(cube.queue.length, 1);
  cube.cancelDrag();
  cube.update(1);
  assert.equal(cube.queue.length, 1);
  cube.update(1);
  assert.equal(cube.queue.length, 0);
  assert.equal(cube.history.length, 1);
});
test('notation maps to indexed outer layers; even cubes ignore slices', () => {
  for (const size of [2, 3, 4]) {
    const { cube } = fixture(size);
    for (const name of ['U', 'D', 'R', 'L', 'F', 'B', 'M', 'E', 'S', 'X', 'Y', 'Z']) {
      cube.onKeyDown({ code: `Key${name}`, preventDefault() {} });
    }
    assert.deepEqual(cube.queue.slice(0, 6).map(move => move.layer), [size - 1, 0, size - 1, 0, size - 1, 0]);
    assert.equal(cube.queue.length, size === 3 ? 12 : 9);
    assert.ok(cube.queue.slice(-3).every(move => move.layer === null && move.turns === 1));
  }
});


test('cubeMoves: touch metadata reaches feedback only on a committed gesture', () => {
  for (const [angle, type, expected] of [[Math.PI / 2, 'pointerup', 1], [.01, 'pointerup', 0], [Math.PI / 2, 'pointercancel', 0]]) {
    const { cube } = fixture();
    const feedback = [];
    cube.ctx.onTouchCommit = type => feedback.push(type);
    drag(cube, angle);
    cube.drag.pointerType = 'touch';
    cube.onPointerUp({ pointerId: 1, type });
    cube.update(1);
    assert.deepEqual(feedback, expected ? ['touch'] : []);
    cube.undo(); cube.update(1);
    assert.equal(feedback.length, expected);
  }
});
