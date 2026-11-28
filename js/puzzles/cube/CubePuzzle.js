import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Puzzle } from '../Puzzle.js';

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
  constructor(ctx) {
    super(ctx);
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
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const cubie = new THREE.Mesh(this.bodyGeometry, this.bodyMaterial);
      cubie.position.set(x, y, z);
      cubie.userData.home = cubie.position.clone();
      cubie.castShadow = true;
      cubie.receiveShadow = true;
      this.group.add(cubie);
      this.cubies.push(cubie);
      FACES.forEach((face, index) => {
        const normal = new THREE.Vector3(...face.normal);
        if (cubie.position.dot(normal) !== 1) return;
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
    this.queue.push(move);
    this.syncButtons();
  }

  beginMove(move) {
    this.group.updateMatrixWorld(true);
    this.pivot.rotation.set(0, 0, 0);
    const selected = this.cubies.filter(cubie => move.layer === null || Math.round(cubie.position[move.axis]) === move.layer);
    selected.forEach(cubie => this.pivot.attach(cubie));
    this.active = { ...move, elapsed: 0, selected };
    if (move.source !== 'scramble' && move.layer !== null) this.ctx.hud.userMove();
  }

  finishMove() {
    const move = this.active;
    this.pivot.rotation[move.axis] = move.direction * Math.PI / 2;
    this.pivot.updateMatrixWorld(true);
    for (const cubie of move.selected) {
      this.group.attach(cubie);
      AXES.forEach(axis => { cubie.position[axis] = Math.round(cubie.position[axis]); });
      // Every cube orientation is a signed permutation matrix. Round the
      // matrix, not quaternion components (which may correctly be ±sqrt(.5)).
      const matrix = new THREE.Matrix4().makeRotationFromQuaternion(cubie.quaternion);
      for (const index of [0, 1, 2, 4, 5, 6, 8, 9, 10]) matrix.elements[index] = Math.round(matrix.elements[index]);
      cubie.quaternion.setFromRotationMatrix(matrix).normalize();
      cubie.scale.set(1, 1, 1);
      cubie.updateMatrix();
    }
    this.pivot.rotation.set(0, 0, 0);
    if (move.source === 'user') this.history.push({ axis: move.axis, layer: move.layer, direction: move.direction });
    this.active = null;
    const solved = this.isSolved();
    if (move.source !== 'scramble' && solved && this.queue.length === 0) this.ctx.hud.solved();
    if (this.scrambling && this.queue.length === 0) {
      this.scrambling = false;
      this.ctx.hud.ready();
    }
    this.syncButtons();
  }

  update(dt) {
    // Pause move consumption while a gesture is selecting its layer.
    if (!this.active && this.queue.length && !this.drag) this.beginMove(this.queue.shift());
    if (!this.active) return;
    this.active.elapsed += dt;
    const duration = this.reducedMotion ? .001 : this.active.source === 'scramble' ? .08 : .2;
    const t = Math.min(this.active.elapsed / duration, 1);
    const eased = t * t * (3 - 2 * t);
    this.pivot.rotation[this.active.axis] = this.active.direction * Math.PI / 2 * eased;
    if (t === 1) this.finishMove();
  }

  scramble() {
    if (this.active || this.queue.length || this.drag) return;
    this.history = [];
    this.scrambling = true;
    this.ctx.hud.scrambling();
    const names = ['U', 'D', 'L', 'R', 'F', 'B'];
    let previous = null;
    for (let i = 0; i < 25; i++) {
      const candidates = names.filter(name => name !== previous);
      const name = candidates[Math.floor(Math.random() * candidates.length)];
      const [axis, layer, direction] = NOTATION[name];
      this.enqueue({ axis, layer, direction: direction * (Math.random() < .5 ? -1 : 1), source: 'scramble' });
      previous = name;
    }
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

  undo() {
    if (this.active || this.queue.length || this.drag || !this.history.length) return;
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
    return faces.size === 6 && [...faces.values()].every(face => face.count === 9);
  }

  syncButtons() {
    this.ctx.hud.setAvailability({ busy: Boolean(this.active || this.queue.length || this.drag), canUndo: this.history.length > 0 });
  }

  onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || this.scrambling || this.drag) return;
    const name = event.code.replace('Key', '');
    if (!NOTATION[name]) return;
    event.preventDefault();
    const [axis, layer, direction] = NOTATION[name];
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
    if (Math.round(cubie.position[majorAxis]) !== faceNormal[majorAxis]) return true;
    this.drag = {
      pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      point: hit.point.clone(), normal: faceNormal, cubie,
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(faceNormal, hit.point),
    };
    this.ctx.controls.enabled = false;
    this.syncButtons();
    return true;
  }

  onPointerMove(event, raycaster) {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    if (Math.hypot(event.clientX - this.drag.startX, event.clientY - this.drag.startY) < 10) return;
    const point = raycaster.ray.intersectPlane(this.drag.plane, new THREE.Vector3());
    if (!point) return;
    const displacement = point.sub(this.drag.point);
    const rotation = new THREE.Vector3().crossVectors(this.drag.normal, displacement);
    const axis = AXES.reduce((best, candidate) => Math.abs(rotation[candidate]) > Math.abs(rotation[best]) ? candidate : best, 'x');
    if (Math.abs(rotation[axis]) < .08) return;
    const move = { axis, layer: Math.round(this.drag.cubie.position[axis]), direction: Math.sign(rotation[axis]), source: 'user' };
    this.drag = null;
    // The app keeps OrbitControls disabled until this pointer is released.
    this.enqueue(move);
  }

  onPointerUp(event) {
    if (!this.drag || event.pointerId === this.drag.pointerId) this.cancelDrag();
  }

  cancelDrag() {
    this.drag = null;
    this.ctx.controls.enabled = true;
    this.syncButtons();
  }

  dispose() {
    this.reset();
    this.ctx.scene.remove(this.group);
    this.bodyGeometry.dispose();
    this.stickerGeometry.dispose();
    this.bodyMaterial.dispose();
    this.stickerMaterials.forEach(material => material.dispose());
  }
}
