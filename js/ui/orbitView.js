import * as THREE from 'three';
import { DRAG_RADIANS, orbitBasis, orbitPosition, anglesFromDirection, clampPitch, dragAngles, shortestYaw, decayInertia } from './orbitViewMath.js';

export class OrbitView {
  constructor(camera, element, { reducedMotion = () => false, onRest = () => {}, getViewLimits = () => undefined } = {}) {
    this.camera = camera;
    this.element = element;
    this.reducedMotion = reducedMotion;
    this.onRest = onRest;
    this.getViewLimits = getViewLimits;
    Object.assign(this, anglesFromDirection(camera.position.toArray()));
    this.target = new THREE.Vector3();
    this.minDistance = 0;
    this.maxDistance = Infinity;
    this._enabled = true;
    this.pointers = new Map();
    this.velocity = [0, 0];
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
  get basis() { return orbitBasis(this.yaw, this.pitch); }
  get limits() { return this.getViewLimits(); }
  get distance() { return this.camera.position.distanceTo(this.target); }
  stop() {
    this.velocity = [0, 0];
    this.animation = null;
    this.turntable = false;
  }
  cancel() {
    this.stop();
    const ids = [...this.pointers.keys()];
    this.pointers.clear();
    for (const id of ids) if (this.element.hasPointerCapture(id)) this.element.releasePointerCapture(id);
  }
  pose(yaw, pitch, distance) {
    this.yaw = yaw;
    this.pitch = clampPitch(pitch, this.limits);
    this.camera.position.fromArray(orbitPosition(this.yaw, this.pitch, distance)).add(this.target);
    this.camera.up.fromArray([0, 1, 0]);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }
  zoom(factor) {
    this.pose(this.yaw, this.pitch, Math.max(this.minDistance, Math.min(this.maxDistance, this.distance*factor)));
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
      const dx = next.x-old.x, dy = next.y-old.y;
      const angles = dragAngles(this.yaw, this.pitch, dx, dy, this.limits);
      const dt = Math.max(1/240, (next.time-old.time)/1000);
      this.velocity = [-dx*DRAG_RADIANS/dt, (angles.pitch-this.pitch)/dt];
      this.pose(angles.yaw, angles.pitch, this.distance);
    } else if (this.pointers.size === 2) {
      const after = [...this.pointers.values()];
      const span = points => [points[1].x-points[0].x, points[1].y-points[0].y];
      const a = span(before), b = span(after);
      if (Math.hypot(...a) > 1 && Math.hypot(...b) > 1) {
        this.zoom(Math.hypot(...a)/Math.hypot(...b));
      }
      this.velocity = [0, 0];
    }
  }
  up(event) {
    const old = this.pointers.get(event.pointerId);
    if (!old) return;
    if (event.type !== 'pointerup' || this.pointers.size > 1 || event.timeStamp-old.time > 80) this.velocity = [0, 0];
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
    const to = anglesFromDirection(direction);
    to.yaw = shortestYaw(this.yaw, to.yaw);
    to.pitch = clampPitch(to.pitch, this.limits);
    if (instant) { this.pose(to.yaw, to.pitch, distance); return; }
    this.animation = { kind: 'reset', elapsed: 0, yaw: this.yaw, pitch: this.pitch, to,
      distance: this.distance, endDistance: distance };
  }
  celebrate() {
    this.stop();
    if (!this.reducedMotion()) this.animation = { kind: 'spin', elapsed: 0,
      yaw: this.yaw, pitch: this.pitch, distance: this.distance };
  }
  update(dt = 0) {
    if (!this.enabled) return;
    const animation = this.animation;
    if (animation) {
      animation.elapsed += dt;
      const t = Math.min(1, animation.elapsed/(animation.kind === 'reset' ? .5 : 1.8));
      const ease = t*t*(3-2*t);
      if (animation.kind === 'reset') this.pose(animation.yaw+(animation.to.yaw-animation.yaw)*ease,
        animation.pitch+(animation.to.pitch-animation.pitch)*ease,
        animation.distance+(animation.endDistance-animation.distance)*ease);
      else this.pose(animation.yaw+2*Math.PI*ease, animation.pitch, animation.distance);
      if (t === 1) { this.animation = null; this.onRest(); }
    } else if (!this.pointers.size && !this.reducedMotion()) {
      if (this.turntable) this.pose(this.yaw-Math.PI/50*dt, this.pitch, this.distance);
      else {
        const step = decayInertia(this.yaw, this.pitch, this.velocity, dt, this.limits);
        this.velocity = step.velocity;
        this.pose(step.yaw, step.pitch, this.distance);
      }
    }
  }
}
