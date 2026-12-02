import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';


// Minimal scene primitives: controller input/lifecycle tests, not WebGL tests.
class Vector {
  constructor() { this.values = [0, 0, 0]; }
  toArray() { return [...this.values]; }
  fromArray(a) { this.values = [...a]; return this; }
  multiplyScalar(s) { this.values = this.values.map(v => v*s); return this; }
  add(v) { this.values = this.values.map((n, i) => n+v.values[i]); return this; }
  normalize() { return this.multiplyScalar(1/Math.hypot(...this.values)); }
  distanceTo(v) { return Math.hypot(...this.values.map((n, i) => n-v.values[i])); }
}
class Camera {
  constructor() {
    this.position = new Vector().fromArray([0, 0, 10]); this.up = new Vector();
    this.quaternion = { values: [0, 0, 0, 1], fromArray(q) { this.values = [...q]; }, toArray() { return [...this.values]; } };
  }
  lookAt() {} // Reset tests use the identity default direction [0, 0, 1].
  updateMatrixWorld() {}
}
globalThis.__orbitViewPrimitives = { Vector3: Vector, PerspectiveCamera: Camera };
let source = await readFile(new URL('../js/ui/orbitView.js', import.meta.url), 'utf8');
source = source.replace(/import \* as THREE[^;]+;/, 'const THREE = globalThis.__orbitViewPrimitives;');
source = source.replace("'./orbitViewMath.js'", JSON.stringify(new URL('../js/ui/orbitViewMath.js', import.meta.url).href));
const { OrbitView } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
delete globalThis.__orbitViewPrimitives;
function fixture(reduced = false) {
  const captured = new Set(), handlers = {};
  const element = { clientHeight: 800, addEventListener: (name, handler) => { handlers[name] = handler; },
    hasPointerCapture: id => captured.has(id), setPointerCapture: id => captured.add(id), releasePointerCapture: id => captured.delete(id) };
  const camera = new Camera(), control = new OrbitView(camera, element, { reducedMotion: () => reduced });
  control.minDistance = 5; control.maxDistance = 15;
  const send = (type, id = 1, x = 0, y = 0, time = 0) => handlers[type]({ type, pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y, timeStamp: time, preventDefault() {} });
  return { control, camera, captured, send };
}
test('background release carries inertia; new input, disable and cancellation stop it', () => {
  const { control, camera, captured, send } = fixture();
  send('pointerdown'); send('pointermove', 1, 50, 0, 50); send('pointerup', 1, 50, 0, 55);
  const q = camera.position.toArray(); control.update(.02);
  assert.notDeepEqual(camera.position.toArray(), q);
  send('pointerdown', 2); assert.deepEqual(control.velocity, [0, 0]);
  send('pointermove', 2, 50, 0, 50);
  control.enabled = false;
  assert.equal(captured.size, 0); assert.equal(control.pointers.size, 0);
  const frozen = camera.position.toArray();
  send('pointerdown', 3); send('pointermove', 3, 100, 0, 100); control.update(1);
  assert.deepEqual(camera.position.toArray(), frozen);
  control.enabled = true;
  send('pointerdown', 4); send('pointermove', 4, 20, 0, 20); send('pointercancel', 4, 20, 0, 21);
  assert.deepEqual(control.velocity, [0, 0]);
});
test('pinch clamps distance, twist does not rotate, lifting a finger produces no inertia, wheel respects enabled', () => {
  const { control, camera, send } = fixture();
  send('pointerdown', 1, 0, 0); send('pointerdown', 2, 100, 0);
  send('pointermove', 2, 0, 200, 20);
  assert.equal(control.distance, 5);
  assert.equal(control.yaw, 0); assert.equal(control.pitch, 0);
  send('pointerup', 2, 0, 200, 21);
  assert.deepEqual(control.velocity, [0, 0]);
  send('pointerup', 1, 0, 0, 22);
  control.wheel({ deltaY: 100000, deltaMode: 0, preventDefault() {} });
  assert.ok(Math.abs(control.distance-15) < 1e-10);
  control.enabled = false;
  const position = [...camera.position.values];
  control.wheel({ deltaY: -100000, deltaMode: 0, preventDefault() {} });
  assert.deepEqual(camera.position.values, position);
});
test('reset takes 500ms, restores world up exactly, reduced motion is instant; celebration completes at 1.8s', () => {
  const { control, camera } = fixture();
  control.pose(Math.PI, .5, 10);
  control.resetTo([0, 0, 1], 8);
  control.update(.25); assert.ok(control.animation); assert.ok(Math.abs(control.distance-9) < 1e-10);
  control.update(.25); assert.equal(control.animation, null);
  assert.ok(Math.abs(control.yaw) < 1e-10);
  assert.deepEqual(camera.up.values, [0, 1, 0]); assert.equal(control.distance, 8);
  control.pose(1, .5, 10);
  const yaw = control.yaw, pitch = control.pitch;
  control.celebrate(); control.update(.9);
  assert.equal(control.pitch, pitch); assert.equal(control.yaw, yaw+Math.PI);
  control.update(.9); assert.equal(control.yaw, yaw+2*Math.PI);
  const reduced = fixture(true).control;
  reduced.resetTo([0, 0, 1], 7); assert.equal(reduced.animation, null); assert.equal(reduced.distance, 7);
  reduced.celebrate(); assert.equal(reduced.animation, null);
});
