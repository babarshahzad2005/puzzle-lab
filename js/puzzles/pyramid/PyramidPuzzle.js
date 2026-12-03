import * as THREE from 'three';
import { reducedMotion } from '../../ui/motion.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { Puzzle } from '../Puzzle.js';
import { CELLS, VERTICES, AXES, FACE_NORMALS, TURN, inLayer, nearestRotation,
  generateScramble, chooseDragAxis, dragToAngle, angleToTurns, DEFAULT_VIEW, INNER_SCALE } from './pyramidMath.js';

function roundedTriangle(points) {
  const shape = new THREE.Shape();
  // Tangency distance for a 60-degree corner with radius 0.06.
  const distance = .06 * Math.sqrt(3);
  points.forEach((point, i) => {
    const before = point.clone().add(points[(i + 2) % 3].clone().sub(point).normalize().multiplyScalar(distance));
    const after = point.clone().add(points[(i + 1) % 3].clone().sub(point).normalize().multiplyScalar(distance));
    if (i === 0) shape.moveTo(before.x, before.y);
    else shape.lineTo(before.x, before.y);
    shape.quadraticCurveTo(point.x, point.y, after.x, after.y);
  });
  shape.closePath();
  return shape;
}

export class PyramidPuzzle extends Puzzle {
  constructor(ctx) {
    super(ctx);
    this.turnAxis = new THREE.Vector3();
    this.boundingRadius = Math.hypot(...VERTICES[0]);
    this.floorY = VERTICES[1][1] - .02;
    this.shadowScale = 2 * 1.15 * Math.hypot(VERTICES[1][0], VERTICES[1][2]) / 5;
    this.shadowAspect = 1;
    this.defaultView = DEFAULT_VIEW;
    this.fitVertices = VERTICES;
    this.group = new THREE.Group();
    this.pivot = new THREE.Object3D();
    this.group.add(this.pivot);
    this.cubies = [];
    this.stickers = [];
    this.geometries = [];
    this.queue = [];
    this.history = [];
    this.active = null;
    this.drag = null;
    this.scrambling = false;
  }

  mount() {
    this.bodyMaterial = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: .5, metalness: 0 });
    this.stickerMaterials = [0xFFD100, 0x00A35C, 0xD7263D, 0x0B5BD3].map(color =>
      new THREE.MeshStandardMaterial({ color, roughness: .32, metalness: 0, envMapIntensity: .7 }));
    // A closed inner lattice seals junctions. Its cut faces meet exactly and
    // follow their pieces, so no stationary tetrahedron protrudes during turns.
    const coreGeometry = new ConvexGeometry(CELLS.find(cell => cell.kind === 'core').vertices
      .map(vertex => new THREE.Vector3(...vertex).multiplyScalar(INNER_SCALE)));
    this.geometries.push(coreGeometry);
    this.group.add(new THREE.Mesh(coreGeometry, this.bodyMaterial));
    for (const cell of CELLS.filter(cell => cell.kind !== 'core')) {
      const home = new THREE.Vector3(...cell.centroid);
      const local = vertex => new THREE.Vector3(...vertex).sub(home).multiplyScalar(.94);
      const geometry = new ConvexGeometry(cell.vertices.map(local));
      this.geometries.push(geometry);
      const piece = new THREE.Mesh(geometry, this.bodyMaterial);
      piece.position.copy(home);
      piece.userData.home = home;
      this.group.add(piece);
      this.cubies.push(piece);
      const fillerGeometry = new ConvexGeometry(cell.vertices.map(vertex =>
        new THREE.Vector3(...vertex).multiplyScalar(INNER_SCALE).sub(home)));
      this.geometries.push(fillerGeometry);
      const filler = new THREE.Mesh(fillerGeometry, this.bodyMaterial);
      // Picking remains on the original outer bodies and stickers.
      filler.raycast = () => {};
      piece.add(filler);
      for (const face of cell.stickers) {
        const normal = new THREE.Vector3(...face.normal);
        const triangle = face.vertices.map(local);
        const center = triangle.reduce((sum, v) => sum.add(v), new THREE.Vector3()).multiplyScalar(1 / 3);
        const u = triangle[0].clone().sub(center).normalize();
        const v = new THREE.Vector3().crossVectors(normal, u);
        const points = triangle.map(point => {
          const delta = point.clone().sub(center).multiplyScalar(.88);
          return new THREE.Vector2(delta.dot(u), delta.dot(v));
        }).sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
        const shape = roundedTriangle(points);
        const stickerGeometry = new THREE.ShapeGeometry(shape, 6);
        this.geometries.push(stickerGeometry);
        const sticker = new THREE.Mesh(stickerGeometry, this.stickerMaterials[face.face]);
        sticker.position.copy(center).addScaledVector(normal, .004);
        sticker.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, normal));
        sticker.userData = { color: face.face, normal, cubie: piece };
        piece.add(sticker);
        this.stickers.push(sticker);
      }
    }
    this.ctx.scene.add(this.group);
    this.reset();
  }

  setPivotAngle(axis, angle) {
    this.pivot.quaternion.setFromAxisAngle(this.turnAxis.set(...AXES[axis]), angle);
  }

  enqueue(move) {
    if (this.queue.length >= 100) return;
    this.queue.push({ turns: 1, ...move });
    this.syncButtons();
  }

  attachLayer(move) {
    this.group.updateMatrixWorld(true);
    this.pivot.rotation.set(0, 0, 0);
    const selected = this.cubies.filter(piece => inLayer(piece.position.toArray(), move.axis, move.layer));
    selected.forEach(cubie => this.pivot.attach(cubie));
    return selected;
  }

  beginMove(move) {
    const selected = this.attachLayer(move);
    this.active = { ...move, turns: move.turns ?? 1, elapsed: 0, selected };
    // All tip and block turns count; undo takes a move back.
    if (move.layer !== null && move.source === 'user') this.ctx.hud.userMove();
    if (move.layer !== null && move.source === 'undo') this.ctx.hud.undoMove();
  }

  finishMove() {
    const move = this.active;
    this.setPivotAngle(move.axis, move.direction * move.turns * TURN);
    this.pivot.updateMatrixWorld(true);
    for (const cubie of move.selected) {
      this.group.attach(cubie);
      cubie.quaternion.fromArray(nearestRotation(cubie.quaternion.toArray()));
      cubie.position.copy(cubie.userData.home).applyQuaternion(cubie.quaternion);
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
  }

  update(dt) {
    // Pause move consumption throughout a live gesture.
    if (!this.active && this.queue.length && !this.drag) this.beginMove(this.queue.shift());
    if (!this.active) return;
    this.active.elapsed += dt;
    const duration = reducedMotion.matches ? .001 : this.active.duration ?? (this.active.source === 'scramble' ? .08 : .2);
    const t = Math.min(this.active.elapsed / duration, 1);
    const eased = t * t * (3 - 2 * t);
    const start = this.active.startAngle ?? 0;
    const target = this.active.direction * this.active.turns * TURN;
    this.setPivotAngle(this.active.axis, start + (target - start) * eased);
    if (t === 1) this.finishMove();
  }

  scramble(rng = Math.random) {
    if (this.active || this.queue.length || this.drag) return;
    this.history = [];
    this.scrambling = true;
    this.ctx.hud.scrambling();
    for (const move of generateScramble(rng)) if (move.turns) this.enqueue({ ...move, source: 'scramble' });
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
    const inverse = this.group.getWorldQuaternion(new THREE.Quaternion()).invert();
    const faces = new Map();
    for (const sticker of this.stickers) {
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(sticker.matrixWorld).applyQuaternion(inverse);
      const faceIndex = FACE_NORMALS.reduce((best, face, index) =>
        normal.dot(new THREE.Vector3(...face)) > normal.dot(new THREE.Vector3(...FACE_NORMALS[best])) ? index : best, 0);
      const face = faces.get(faceIndex);
      if (face && face.color !== sticker.userData.color) return false;
      faces.set(faceIndex, { color: sticker.userData.color, count: (face?.count ?? 0) + 1 });
    }
    return faces.size === 4 && [...faces.values()].every(face => face.count === 9);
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
    const block = ['KeyU', 'KeyL', 'KeyR', 'KeyB'].indexOf(event.code);
    const tip = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(event.code);
    if (block < 0 && tip < 0) return;
    event.preventDefault();
    // Negative right-hand rotation is clockwise viewed from outside the corner.
    this.enqueue({ axis: block < 0 ? tip : block, layer: block < 0 ? 'tip' : 'block',
      direction: event.shiftKey ? 1 : -1, source: 'user' });
  }

  onPointerDown(event, raycaster) {
    if (event.button !== 0 || !event.isPrimary) return false;
    if (this.drag) return true;
    this.group.updateMatrixWorld(true);
    const hit = raycaster.intersectObjects(this.cubies, true)[0];
    if (!hit) return false;
    // Consume puzzle hits even during animation, avoiding accidental camera jumps.
    if (this.active || this.queue.length) return true;
    const cubie = hit.object.userData.cubie ?? hit.object;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const inverse = this.group.getWorldQuaternion(new THREE.Quaternion()).invert();
    const localNormal = normal.clone().applyQuaternion(inverse);
    const face = FACE_NORMALS.findIndex(candidate => localNormal.dot(new THREE.Vector3(...candidate)) > .99);
    // Ignore interior plastic exposed through gaps; it must carry this outer face.
    if (face < 0 || !cubie.children.some(sticker => sticker.userData.normal?.clone().applyQuaternion(cubie.quaternion)
      .dot(new THREE.Vector3(...FACE_NORMALS[face])) > .99)) return true;
    this.drag = {
      pointerType: event.pointerType, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      point: hit.point.clone(), localPoint: this.group.worldToLocal(hit.point.clone()), face, cubie,
      samples: [{ distance: 0, time: event.timeStamp }], angle: 0,
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point),
    };
    this.ctx.controls.enabled = false;
    this.syncButtons();
    return true;
  }

  onPointerMove(event, raycaster) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (drag.axis === undefined && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    const point = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
    if (!point) return;
    const displacement = this.group.worldToLocal(point).sub(drag.localPoint);
    if (drag.axis === undefined) {
      const choice = chooseDragAxis(drag.face, drag.localPoint.toArray(), displacement.toArray(), drag.cubie.position.toArray());
      if (!choice) return;
      drag.axis = choice.axis;
      drag.layer = choice.layer;
      drag.directionVector = new THREE.Vector3(...choice.direction);
      drag.selected = this.attachLayer(drag);
    }
    const distance = displacement.dot(drag.directionVector);
    drag.angle = dragToAngle(distance);
    this.setPivotAngle(drag.axis, drag.angle);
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
    if (drag.axis !== undefined) {
      const first = drag.samples[0], last = drag.samples.at(-1);
      const worldVelocity = last && last.time > first.time ? (last.distance - first.distance) / (last.time - first.time) : 0;
      const turns = cancelled ? 0 : angleToTurns(drag.angle, worldVelocity);
      const target = turns * TURN;
      this.active = {
        axis: drag.axis, layer: drag.layer, selected: drag.selected,
        direction: Math.sign(turns), turns: Math.abs(turns), source: 'user',
        startAngle: drag.angle, elapsed: 0,
        duration: .09 + .07 * Math.min(1, Math.abs(target - drag.angle) / TURN),
      };
      if (turns) {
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
    this.geometries.forEach(geometry => geometry.dispose());
    this.bodyMaterial.dispose();
    this.stickerMaterials.forEach(material => material.dispose());
  }
}
