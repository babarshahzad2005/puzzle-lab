import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Puzzle } from '../Puzzle.js';
import { layerToCoordinate, coordinateToLayer, snapCoordinate, generateScramble, angleToQuarterTurns, dragToAngle, quarterTurnDistance } from './cubeMath.js';

const AXES = ['x', 'y', 'z'];
// Positive quarter turns follow the right-hand rule; notation is clockwise
// when looking directly at the named face from outside the cube.
const NOTATION = {
  U: ['y', 1, -1], D: ['y', -1, 1], R: ['x', 1, -1], L: ['x', -1, 1],
  F: ['z', 1, -1], B: ['z', -1, 1], M: ['x', 0, 1], E: ['y', 0, 1],
  S: ['z', 0, -1], X: ['x', null, -1], Y: ['y', null, -1], Z: ['z', null, -1],
};
const FACES = [
  { normal: [0, 1, 0], color: 0xF4F4F1 }, { normal: [0, -1, 0], color: 0xFFD100 },
  { normal: [0, 0, 1], color: 0x00A35C }, { normal: [0, 0, -1], color: 0x0B5BD3 },
  { normal: [1, 0, 0], color: 0xD7263D }, { normal: [-1, 0, 0], color: 0xFF6A13 },
];

export class CubePuzzle extends Puzzle {
  constructor(ctx, size = 3) {
    super(ctx);
    if (![2, 3, 4].includes(size)) throw new RangeError('Cube size must be 2, 3 or 4');
    this.size = size;
    this.boundingRadius = 2.56 * size / 3;
    this.group = new THREE.Group();
    this.pivot = new THREE.Object3D();
    this.group.add(this.pivot);
    this.cubies = [];
    this.stickers = [];
    this.queue = [];
    this.history = [];
    this.active = null;
    this.drag = null;
    this.scrambling = false;
    this.reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  mount() {
    this.bodyGeometry = new RoundedBoxGeometry(.95, .95, .95, 3, .065);
    this.stickerGeometry = new THREE.PlaneGeometry(.77, .77);
    this.bodyMaterial = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: .5, metalness: 0 });
    this.stickerMaterials = FACES.map(face => new THREE.MeshStandardMaterial({ color: face.color, roughness: .32, metalness: 0, envMapIntensity: .7 }));
    const edge = (this.size - 1) / 2;
    for (let i = 0; i < this.size; i++) for (let j = 0; j < this.size; j++) for (let k = 0; k < this.size; k++) {
      if ([i, j, k].every(index => index > 0 && index < this.size - 1)) continue;
      const [x, y, z] = [i, j, k].map(index => layerToCoordinate(index, this.size));
      const cubie = new THREE.Mesh(this.bodyGeometry, this.bodyMaterial);
      cubie.position.set(x, y, z);
      cubie.userData.home = cubie.position.clone();
      cubie.castShadow = true;
      cubie.receiveShadow = true;
      this.group.add(cubie);
      this.cubies.push(cubie);
      FACES.forEach((face, index) => {
        const normal = new THREE.Vector3(...face.normal);
        if (cubie.position.dot(normal) !== edge) return;
        const sticker = new THREE.Mesh(this.stickerGeometry, this.stickerMaterials[index]);
        // Inset from the edges, just above the plastic to avoid z-fighting.
        sticker.position.copy(normal).multiplyScalar(.478);
        sticker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        sticker.userData.color = index;
        sticker.userData.normal = normal;
        sticker.userData.cubie = cubie;
        cubie.add(sticker);
        this.stickers.push(sticker);
      });
    }
    this.ctx.scene.add(this.group);
    this.reset();
  }

  enqueue(move) {
    if (this.queue.length >= 100) return;
    this.queue.push({ turns: 1, ...move });
    this.syncButtons();
  }

  attachLayer(move) {
    this.group.updateMatrixWorld(true);
    this.pivot.rotation.set(0, 0, 0);
    const selected = this.cubies.filter(cubie => move.layer === null || coordinateToLayer(cubie.position[move.axis], this.size) === move.layer);
    selected.forEach(cubie => this.pivot.attach(cubie));
    return selected;
  }

  beginMove(move) {
    const selected = this.attachLayer(move);
    this.active = { ...move, turns: move.turns ?? 1, elapsed: 0, selected };
    // Whole-cube rotations (layer null) never count. Undo takes a move back.
    if (move.layer !== null && move.source === 'user') this.ctx.hud.userMove();
    if (move.layer !== null && move.source === 'undo') this.ctx.hud.undoMove();
  }

  finishMove() {
    const move = this.active;
    this.pivot.rotation[move.axis] = move.direction * move.turns * Math.PI / 2;
    this.pivot.updateMatrixWorld(true);
    for (const cubie of move.selected) {
      this.group.attach(cubie);
      AXES.forEach(axis => { cubie.position[axis] = snapCoordinate(cubie.position[axis], this.size); });
      // Every cube orientation is a signed permutation matrix. Round the
      // matrix, not quaternion components (which may correctly be ±sqrt(.5)).
      const matrix = new THREE.Matrix4().makeRotationFromQuaternion(cubie.quaternion);
      for (const index of [0, 1, 2, 4, 5, 6, 8, 9, 10]) matrix.elements[index] = Math.round(matrix.elements[index]);
      cubie.quaternion.setFromRotationMatrix(matrix).normalize();
      cubie.scale.set(1, 1, 1);
      cubie.updateMatrix();
    }
    this.pivot.rotation.set(0, 0, 0);
    if (move.source === 'user' && move.turns) this.history.push({ axis: move.axis, layer: move.layer, direction: move.direction, turns: move.turns });
    this.active = null;
    const solved = this.isSolved();
    if (move.turns && move.source !== 'scramble' && solved && this.queue.length === 0) this.ctx.hud.solved();
    if (this.scrambling && this.queue.length === 0) {
      this.scrambling = false;
      this.ctx.hud.ready();
    }
    this.syncButtons();
    this.onTurn?.(move);
  }

  update(dt) {
    // Pause move consumption throughout a live gesture.
    if (!this.active && this.queue.length && !this.drag) this.beginMove(this.queue.shift());
    if (!this.active) return;
    this.active.elapsed += dt;
    const duration = this.reducedMotion ? .001 : this.active.duration ?? (this.active.source === 'scramble' ? .08 : .2);
    const t = Math.min(this.active.elapsed / duration, 1);
    const eased = t * t * (3 - 2 * t);
    const start = this.active.startAngle ?? 0;
    const target = this.active.direction * this.active.turns * Math.PI / 2;
    this.pivot.rotation[this.active.axis] = start + (target - start) * eased;
    if (t === 1) this.finishMove();
  }

  scramble(rng = Math.random) {
    if (this.active || this.queue.length || this.drag) return;
    this.history = [];
    this.scrambling = true;
    this.ctx.hud.scrambling();
    for (const move of generateScramble(this.size, rng)) this.enqueue({ ...move, source: 'scramble' });
  }

  reset() {
    this.cancelDrag();
    this.queue = [];
    this.active = null;
    this.history = [];
    this.scrambling = false;
    for (const cubie of this.cubies) {
      this.group.add(cubie);
      cubie.position.copy(cubie.userData.home);
      cubie.quaternion.identity();
      cubie.scale.set(1, 1, 1);
    }
    this.pivot.rotation.set(0, 0, 0);
    this.ctx.hud.reset();
    this.syncButtons();
  }

  // Undo may stack while earlier undos animate (history is popped at enqueue
  // time), but not while a user move or scramble is still pending, because
  // that move's history entry doesn't exist yet.
  canUndo() {
    if (this.drag || this.scrambling || !this.history.length) return false;
    const pending = [this.active, ...this.queue].filter(Boolean);
    return pending.every(move => move.source === 'undo');
  }

  undo() {
    if (!this.canUndo()) return;
    const move = this.history.pop();
    this.enqueue({ ...move, direction: -move.direction, source: 'undo' });
  }

  isSolved() {
    this.group.updateMatrixWorld(true);
    const faces = new Map();
    for (const sticker of this.stickers) {
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(sticker.matrixWorld);
      const key = AXES.map(axis => Math.round(normal[axis])).join(',');
      const face = faces.get(key);
      if (face && face.color !== sticker.userData.color) return false;
      faces.set(key, { color: sticker.userData.color, count: (face?.count ?? 0) + 1 });
    }
    return faces.size === 6 && [...faces.values()].every(face => face.count === this.size ** 2);
  }

  syncButtons() {
    this.ctx.hud.setAvailability({ busy: Boolean(this.active || this.queue.length || this.drag), canUndo: this.canUndo() });
  }

  onKeyDown(event) {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.code === 'KeyZ') {
      event.preventDefault();
      this.undo();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || this.scrambling || this.drag) return;
    const name = event.code.replace('Key', '');
    if (!NOTATION[name] || (this.size % 2 === 0 && ['M', 'E', 'S'].includes(name))) return;
    event.preventDefault();
    const [axis, side, direction] = NOTATION[name];
    const layer = side === null ? null : side === 0 ? (this.size - 1) / 2 : side > 0 ? this.size - 1 : 0;
    this.enqueue({ axis, layer, direction: direction * (event.shiftKey ? -1 : 1), source: 'user' });
  }

  onPointerDown(event, raycaster) {
    if (event.button !== 0 || !event.isPrimary) return false;
    if (this.drag) return true;
    this.group.updateMatrixWorld(true);
    const hit = raycaster.intersectObjects(this.cubies, true)[0];
    if (!hit) return false;
    // Consume cube hits even during animation, avoiding accidental camera jumps.
    if (this.active || this.queue.length) return true;
    const cubie = hit.object.userData.cubie ?? hit.object;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const majorAxis = AXES.reduce((best, axis) => Math.abs(normal[axis]) > Math.abs(normal[best]) ? axis : best, 'x');
    const faceNormal = new THREE.Vector3();
    faceNormal[majorAxis] = Math.sign(normal[majorAxis]);
    // Only accept an outer surface (not a side wall glimpsed through a gap).
    if (snapCoordinate(cubie.position[majorAxis], this.size) !== faceNormal[majorAxis] * (this.size - 1) / 2) return true;
    this.drag = {
      pointerType: event.pointerType, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      point: hit.point.clone(), normal: faceNormal, cubie, samples: [{ distance: 0, time: event.timeStamp }], angle: 0,
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(faceNormal, hit.point),
    };
    this.ctx.controls.enabled = false;
    this.syncButtons();
    return true;
  }

  onPointerMove(event, raycaster) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.axis && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    const point = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
    if (!point) return;
    const displacement = point.sub(drag.point);
    if (!drag.axis) {
      const rotation = new THREE.Vector3().crossVectors(drag.normal, displacement);
      const axis = AXES.reduce((best, candidate) => Math.abs(rotation[candidate]) > Math.abs(rotation[best]) ? candidate : best, 'x');
      if (Math.abs(rotation[axis]) < .0001) return;
      drag.axis = axis;
      drag.layer = coordinateToLayer(drag.cubie.position[axis], this.size);
      const axisVector = new THREE.Vector3();
      axisVector[axis] = 1;
      drag.directionVector = new THREE.Vector3().crossVectors(axisVector, drag.normal);
      drag.selected = this.attachLayer(drag);
    }
    const distance = displacement.dot(drag.directionVector);
    drag.angle = dragToAngle(distance, this.size);
    this.pivot.rotation[drag.axis] = drag.angle;
    this.sampleDrag(distance, event.timeStamp);
  }

  sampleDrag(distance, time) {
    this.drag.samples.push({ distance, time });
    while (this.drag.samples.length > 1 && this.drag.samples[0].time < time - 80) this.drag.samples.shift();
  }

  onPointerUp(event, raycaster) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    if (event.type !== 'pointerup') { this.cancelDrag(); return; }
    if (raycaster) this.onPointerMove(event, raycaster);
    this.releaseDrag(false);
  }

  releaseDrag(cancelled) {
    const drag = this.drag;
    if (!drag) return;
    if (drag.axis) {
      const first = drag.samples[0], last = drag.samples.at(-1);
      const worldVelocity = last && last.time > first.time ? (last.distance - first.distance) / (last.time - first.time) : 0;
      const velocity = worldVelocity / quarterTurnDistance(this.size);
      const quarters = cancelled ? 0 : angleToQuarterTurns(drag.angle, velocity);
      const target = quarters * Math.PI / 2;
      this.active = {
        axis: drag.axis, layer: drag.layer, selected: drag.selected,
        direction: Math.sign(quarters), turns: Math.abs(quarters), source: 'user',
        startAngle: drag.angle, elapsed: 0,
        duration: .09 + .07 * Math.min(1, Math.abs(target - drag.angle) / (Math.PI / 2)),
      };
      if (quarters) {
        this.ctx.hud.userMove();
        this.ctx.onDragCommit?.();
        this.ctx.onTouchCommit?.(drag.pointerType);
      }
    }
    this.drag = null;
    this.ctx.controls.enabled = true;
    this.syncButtons();
  }

  cancelDrag() { this.releaseDrag(true); }

  dispose() {
    this.reset();
    this.ctx.scene.remove(this.group);
    this.bodyGeometry.dispose();
    this.stickerGeometry.dispose();
    this.bodyMaterial.dispose();
    this.stickerMaterials.forEach(material => material.dispose());
  }
}
