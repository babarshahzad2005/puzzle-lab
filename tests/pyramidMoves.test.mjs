// Run the real animation/history lifecycle without CDN or WebGL. Geometry and
// rotations are tested separately in pyramidMath; these stubs do not render.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TURN } from '../js/puzzles/pyramid/pyramidMath.js';
let source = await readFile(new URL('../js/puzzles/pyramid/PyramidPuzzle.js', import.meta.url), 'utf8');
source = source.replace(/import \* as THREE[^;]+;/, `
class Object3D {
  constructor() { this.rotation = { set() {} }; }
  add() {} updateMatrixWorld() {} attach() {}
}
const THREE = { Group: Object3D, Object3D, Vector3: class { set(x, y, z) { Object.assign(this, { x, y, z }); return this; } } };
`);
source = source.replace(/import \{ ConvexGeometry \}[^;]+;/, '');
source = source.replace("'../Puzzle.js'", JSON.stringify(new URL('../js/puzzles/Puzzle.js', import.meta.url).href));
source = source.replace("'./pyramidMath.js'", JSON.stringify(new URL('../js/puzzles/pyramid/pyramidMath.js', import.meta.url).href));
source = source.replace("'../../ui/motion.js'", JSON.stringify(new URL('../js/ui/motion.js', import.meta.url).href));
const { PyramidPuzzle } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
function fixture() {
  const counts = { moves: 0, clicks: 0, undos: 0, ready: 0, solved: 0, reset: 0 };
  const puzzle = new PyramidPuzzle({ controls: {}, hud: {
    userMove() { counts.moves++; }, undoMove() { counts.undos++; }, setAvailability() {},
    solved() { counts.solved++; }, scrambling() {}, ready() { counts.ready++; }, reset() { counts.reset++; },
  }, onDragCommit() { counts.clicks++; } });
  puzzle.isSolved = () => false;
  puzzle.setPivotAngle = (axis, angle) => { puzzle.angle = angle; };
  return { puzzle, counts };
}
function drag(puzzle, angle, layer = 'block') {
  puzzle.drag = { pointerId: 1, axis: 0, layer, angle, selected: [], samples: [{ time: 0, distance: 0 }, { time: 100, distance: 0 }] };
}
test('Pyramid scramble lifecycle accepts an injected date RNG', () => {
  const { puzzle } = fixture();
  let calls = 0;
  puzzle.scramble(() => { calls++; return .25; });
  assert.equal(calls, 26);
  const first = structuredClone(puzzle.queue);
  puzzle.reset(); puzzle.scramble(() => .25);
  assert.deepEqual(puzzle.queue, first);
});
test('Pyramid live axis zero commits both depths, counts once, and undoes an entire double turn', () => {
  for (const layer of ['tip', 'block']) {
    const { puzzle, counts } = fixture();
    drag(puzzle, TURN * 1.6, layer);
    puzzle.onPointerUp({ pointerId: 1, type: 'pointerup' });
    assert.equal(counts.moves, 1); assert.equal(counts.clicks, 1);
    puzzle.update(.01); assert.ok(puzzle.angle > TURN * 1.6 && puzzle.angle < TURN * 2);
    puzzle.update(1);
    assert.deepEqual(puzzle.history, [{ axis: 0, layer, direction: 1, turns: 2 }]);
    puzzle.undo();
    assert.equal(puzzle.queue[0].direction, -1); assert.equal(puzzle.queue[0].turns, 2);
    puzzle.update(1);
    assert.equal(counts.undos, 1); assert.equal(puzzle.history.length, 0);
  }
});
test('Pyramid cancellation and tiny drags return to zero without counting or history', () => {
  for (const [angle, type] of [[.1, 'pointerup'], [2, 'pointercancel'], [-2, 'lostpointercapture']]) {
    const { puzzle, counts } = fixture();
    drag(puzzle, angle);
    puzzle.onPointerUp({ pointerId: 1, type });
    puzzle.update(1);
    assert.equal(puzzle.angle, 0); assert.equal(puzzle.history.length, 0);
    assert.equal(counts.moves, 0); assert.equal(counts.clicks, 0);
    assert.equal(puzzle.ctx.controls.enabled, true);
  }
});
test('Pyramid keyboard maps only U L R B and 1 2 3 4, reverses with Shift, supports command undo', () => {
  const { puzzle, counts } = fixture();
  for (const shiftKey of [false, true]) for (const code of ['KeyU', 'KeyL', 'KeyR', 'KeyB', 'Digit1', 'Digit2', 'Digit3', 'Digit4'])
    puzzle.onKeyDown({ code, shiftKey, preventDefault() {} });
  assert.equal(puzzle.queue.length, 16);
  puzzle.queue.forEach((move, i) => {
    assert.equal(move.axis, i % 4); assert.equal(move.layer, i % 8 < 4 ? 'block' : 'tip');
    assert.equal(move.direction, i < 8 ? -1 : 1);
  });
  for (const code of ['KeyM', 'KeyE', 'KeyS', 'KeyX', 'KeyY', 'KeyZ', 'KeyD', 'KeyF', 'Digit5'])
    puzzle.onKeyDown({ code, preventDefault() { assert.fail('unrecognized key consumed'); } });
  while (puzzle.queue.length) puzzle.update(1);
  assert.equal(counts.moves, 16);
  puzzle.onKeyDown({ code: 'KeyZ', metaKey: true, preventDefault() {} });
  puzzle.update(.01);
  puzzle.onKeyDown({ code: 'KeyZ', ctrlKey: true, preventDefault() {} });
  puzzle.update(1); puzzle.update(1);
  assert.equal(counts.undos, 2); assert.equal(puzzle.history.length, 14);
});
test('Pyramid scramble arms only on completion, locks input and never counts or records moves', () => {
  const { puzzle, counts } = fixture();
  puzzle.scramble();
  const length = puzzle.queue.length;
  assert.ok(length >= 11 && length <= 15);
  puzzle.onKeyDown({ code: 'KeyU', preventDefault() { assert.fail('scramble accepted input'); } });
  puzzle.scramble(); assert.equal(puzzle.queue.length, length);
  for (let i = 0; i < length - 1; i++) puzzle.update(1);
  assert.equal(counts.ready, 0);
  puzzle.update(1);
  assert.equal(counts.ready, 1); assert.equal(counts.moves, 0); assert.equal(puzzle.history.length, 0);
  puzzle.scramble(); puzzle.update(.01); puzzle.reset();
  assert.equal(puzzle.active, null); assert.equal(puzzle.queue.length, 0); assert.equal(puzzle.scrambling, false);
});
test('Pyramid queue waits for live gestures, undo waits for pending user moves, reset cancels drag', () => {
  const { puzzle, counts } = fixture();
  drag(puzzle, TURN);
  puzzle.enqueue({ axis: 1, layer: 'block', direction: 1, source: 'user' });
  puzzle.update(1); assert.equal(puzzle.active, null); assert.equal(puzzle.queue.length, 1);
  puzzle.onPointerUp({ pointerId: 1, type: 'pointerup' }); puzzle.update(1);
  assert.equal(puzzle.canUndo(), false);
  puzzle.update(1); assert.equal(puzzle.canUndo(), true);
  drag(puzzle, .3); puzzle.reset();
  assert.equal(puzzle.drag, null); assert.equal(puzzle.active, null); assert.equal(puzzle.history.length, 0);
  assert.equal(counts.moves, 2);
});


test('pyramidMoves: touch metadata reaches feedback only on a committed gesture', () => {
  for (const [angle, type, expected] of [[TURN, 'pointerup', 1], [.01, 'pointerup', 0], [TURN, 'pointercancel', 0]]) {
    const { puzzle } = fixture();
    const feedback = [];
    puzzle.ctx.onTouchCommit = type => feedback.push(type);
    drag(puzzle, angle);
    puzzle.drag.pointerType = 'touch';
    puzzle.onPointerUp({ pointerId: 1, type });
    puzzle.update(1);
    assert.deepEqual(feedback, expected ? ['touch'] : []);
    puzzle.undo(); puzzle.update(1);
    assert.equal(feedback.length, expected);
  }
});
