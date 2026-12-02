import * as THREE from 'three';
import { DRAG_RADIANS, axisAngle, cameraBasis, dragRotation, multiply, slerp, decayInertia, turntableAxis } from './freeViewMath.js';

export class FreeView {
  constructor(camera, element, { reducedMotion = () => false, onRest = () => {} } = {}) {
    this.camera = camera;
    this.element = element;
    this.reducedMotion = reducedMotion;
    this.onRest = onRest;
    this.target = new THREE.Vector3();
    this.minDistance = 0;
    this.maxDistance = Infinity;
    this._enabled = true;
    this.pointers = new Map();
    this.velocity = [0, 0, 0];
    this.animation = null;
    this.turntable = false;
    for (const [name, handler] of Object.entries({ pointerdown: 'down', pointermove: 'move', pointerup: 'up', pointercancel: 'up', lostpointercapture: 'up', wheel: 'wheel' })) {
      element.addEventListener(name, event => this[handler](event), { passive: false });
    }
  }
  get enabled() { return this._enabled; }
  set enabled(value) {
    this._enabled = value;
    if (!value) this.cancel();
  }
  get basis() { return cameraBasis(this.camera.quaternion.toArray()); }
  get distance() { return this.camera.position.distanceTo(this.target); }
  stop() {
    this.velocity = [0, 0, 0];
    this.animation = null;
    this.turntable = false;
  }
  cancel() {
    this.stop();
    const ids = [...this.pointers.keys()];
    this.pointers.clear();
    for (const id of ids) if (this.element.hasPointerCapture(id)) this.element.releasePointerCapture(id);
  }
  pose(q, distance, worldUp = false) {
    this.camera.quaternion.fromArray(q);
    const basis = cameraBasis(q);
    this.camera.position.fromArray(basis.back).multiplyScalar(distance).add(this.target);
    this.camera.up.fromArray(worldUp ? [0, 1, 0] : basis.up);
    this.camera.updateMatrixWorld();
  }
  rotate(q) { this.pose(multiply(q, this.camera.quaternion.toArray()), this.distance); }
  zoom(factor) {
    this.pose(this.camera.quaternion.toArray(), Math.max(this.minDistance, Math.min(this.maxDistance, this.distance*factor)));
  }
  down(event) {
    if (!this.enabled || (event.pointerType !== 'touch' && event.button !== 0)) return;
    this.stop();
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, time: event.timeStamp });
    this.element.setPointerCapture(event.pointerId);
  }
  move(event) {
    const old = this.pointers.get(event.pointerId);
    if (!this.enabled || !old) return;
    event.preventDefault();
    const next = { x: event.clientX, y: event.clientY, time: event.timeStamp };
    const before = [...this.pointers.values()];
    this.pointers.set(event.pointerId, next);
    if (this.pointers.size === 1) {
      const dx = next.x-old.x, dy = next.y-old.y, basis = this.basis;
      this.rotate(dragRotation(dx, dy, basis));
      const dt = Math.max(1/240, (next.time-old.time)/1000);
      this.velocity = basis.right.map((v, i) => (-dy*v-dx*basis.up[i])*DRAG_RADIANS/dt);
    } else if (this.pointers.size === 2) {
      const after = [...this.pointers.values()];
      const span = points => [points[1].x-points[0].x, points[1].y-points[0].y];
      const a = span(before), b = span(after);
      if (Math.hypot(...a) > 1 && Math.hypot(...b) > 1) {
        this.zoom(Math.hypot(...a)/Math.hypot(...b));
        const angle = Math.atan2(b[1], b[0])-Math.atan2(a[1], a[0]);
        this.rotate(axisAngle(this.basis.back, angle));
      }
      this.velocity = [0, 0, 0];
    }
  }
  up(event) {
    const old = this.pointers.get(event.pointerId);
    if (!old) return;
    if (event.type !== 'pointerup' || this.pointers.size > 1 || event.timeStamp-old.time > 80) this.velocity = [0, 0, 0];
    this.pointers.delete(event.pointerId);
    // Rebase time when returning from pinch to a one-finger drag.
    for (const point of this.pointers.values()) point.time = event.timeStamp;
    if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
  }
  wheel(event) {
    if (!this.enabled) return;
    event.preventDefault();
    this.stop();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.element.clientHeight : 1);
    this.zoom(Math.pow(.95, -pixels/100));
  }
  resetTo(direction, distance, instant = this.reducedMotion()) {
    this.stop();
    const dummy = new THREE.PerspectiveCamera();
    dummy.position.fromArray(direction).normalize();
    dummy.lookAt(0, 0, 0);
    const to = dummy.quaternion.toArray();
    if (instant) { this.pose(to, distance, true); return; }
    this.animation = { kind: 'reset', elapsed: 0, from: this.camera.quaternion.toArray(), to, distance: this.distance, endDistance: distance };
  }
  celebrate() {
    this.stop();
    if (!this.reducedMotion()) this.animation = { kind: 'spin', elapsed: 0, from: this.camera.quaternion.toArray(), axis: turntableAxis(this.camera.quaternion.toArray()), distance: this.distance };
  }
  update(dt = 0) {
    if (!this.enabled) return;
    const animation = this.animation;
    if (animation) {
      animation.elapsed += dt;
      const t = Math.min(1, animation.elapsed/(animation.kind === 'reset' ? .5 : 1.8));
      const ease = t*t*(3-2*t);
      if (animation.kind === 'reset') this.pose(slerp(animation.from, animation.to, ease), animation.distance+(animation.endDistance-animation.distance)*ease, t === 1);
      else this.pose(t === 1 ? animation.from : multiply(axisAngle(animation.axis, 2*Math.PI*ease), animation.from), animation.distance);
      if (t === 1) { this.animation = null; this.onRest(); }
    } else if (!this.pointers.size && !this.reducedMotion()) {
      if (this.turntable) this.rotate(axisAngle(turntableAxis(this.camera.quaternion.toArray()), -Math.PI/50*dt));
      else {
        const step = decayInertia(this.velocity, dt);
        this.velocity = step.velocity;
        if (step.rotation[3] !== 1) this.rotate(step.rotation);
      }
    }
  }
}
