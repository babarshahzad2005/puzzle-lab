import test from 'node:test';
import assert from 'node:assert/strict';
import { axisAngle, multiply, rotateVector, cameraBasis, dragRotation, decayInertia, slerp, turntableAxis } from '../js/ui/freeViewMath.js';
import { fitVerticesCamera, shadowOpacity } from '../js/ui/viewMath.js';
import { VERTICES } from '../js/puzzles/pyramid/pyramidMath.js';

const near = (a, b, tolerance = 1e-10) => a.forEach((v, i) => assert.ok(Math.abs(v-b[i]) < tolerance, `${a} != ${b}`));
const sameRotation = (a, b) => near(rotateVector([.2, .4, .7], a), rotateVector([.2, .4, .7], b));
test('twenty 200px upward drags continue through every pole without clamping', () => {
  let q = axisAngle([0, 0, 1], .7);
  const initial = q, axis = cameraBasis(q).right;
  for (let i = 1; i <= 20; i++) {
    q = multiply(dragRotation(0, -200, cameraBasis(q)), q);
    sameRotation(q, multiply(axisAngle(axis, i*200*Math.PI/360), initial));
    near(cameraBasis(q).right, axis);
  }
});
test('horizontal and diagonal drags use the current rolled camera basis at half a degree per pixel', () => {
  const q = multiply(axisAngle([1, 0, 0], 1.1), axisAngle([0, 0, 1], 2.3));
  const basis = cameraBasis(q);
  for (const [dx, dy] of [[360, 0], [0, 360], [216, 288], [-216, -288]]) {
    const axis = basis.right.map((v, i) => -dy*v-dx*basis.up[i]);
    sameRotation(dragRotation(dx, dy, basis), axisAngle(axis, Math.PI));
    near(rotateVector(axis, dragRotation(dx, dy, basis)), axis, 1e-8);
  }
  assert.deepEqual(dragRotation(0, 0, basis), [0, 0, 0, 1]);
});
test('inertia decays to exact rest and integrates independently of frame rate', () => {
  const run = fps => {
    let velocity = [1, -2, 3], q = [0, 0, 0, 1], last = Infinity;
    for (let i = 0; i < fps*4; i++) {
      const step = decayInertia(velocity, 1/fps);
      velocity = step.velocity; q = multiply(step.rotation, q);
      assert.ok(Math.hypot(...velocity) <= last); last = Math.hypot(...velocity);
    }
    assert.deepEqual(velocity, [0, 0, 0]);
    return q;
  };
  sameRotation(run(30), run(144));
});
test('reset slerp ends at the exact default, including antipodal representations', () => {
  const to = axisAngle([1, 2, 0], .8);
  for (const from of [axisAngle([0, 0, 1], Math.PI), to.map(v => -v), to]) {
    assert.deepEqual(slerp(from, to, 1), to);
    assert.deepEqual(slerp(from, to, 0), from);
    assert.ok(Math.abs(Math.hypot(...slerp(from, to, .5))-1) < 1e-10);
  }
});
test('turntable and full celebration preserve the current screen vertical', () => {
  const q = multiply(axisAngle([0, 0, 1], 2.8), axisAngle([1, 0, 0], .5));
  const up = cameraBasis(q).up;
  near(turntableAxis(q), up);
  near(cameraBasis(multiply(axisAngle(up, .8), q)).up, up);
  sameRotation(multiply(axisAngle(up, 2*Math.PI), q), q);
});
test('rolled silhouette uses actual camera axes and the world floor fades with tilt', () => {
  const args = { vertices: VERTICES, direction: [0, 0, 1], focal: 700, width: 300, height: 500, distance: 12 };
  const a = fitVerticesCamera(args);
  const b = fitVerticesCamera({ ...args, ...cameraBasis(axisAngle([0, 0, 1], Math.PI/2)) });
  near([a.width, a.height, a.x, a.y], [b.height, b.width, -b.y, b.x]);
  assert.equal(shadowOpacity(5, 3, -1.5, .6), 1);
  assert.equal(shadowOpacity(5, 3, -1.5, .3), 0);
  assert.equal(shadowOpacity(5, 3, -1.5, -1), 0);
  assert.equal(shadowOpacity(-2, 3, -1.5, 1), 0);
});
