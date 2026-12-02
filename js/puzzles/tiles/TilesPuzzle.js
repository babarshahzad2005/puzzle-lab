import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Puzzle } from '../Puzzle.js';
import { createState, indexToCell, slide, isSolved, scramble, arrowTileIndex, commitDrag } from './tilesMath.js';

export class TilesPuzzle extends Puzzle {
  constructor(ctx, size = 4) {
    super(ctx);
    this.viewLimits = { minElevation: 20, maxElevation: 88 };
    this.size = size;
    this.state = createState(size);
    this.group = new THREE.Group();
    this.tiles = new Map();
    this.resources = [];
    this.queue = [];
    this.history = [];
    this.active = this.drag = null;
    this.scrambling = false;
    // Near-frontal (~10° azimuth) so numbers read almost upright; 55° elevation.
    this.defaultView = [1.25, Math.hypot(1.25, 7) * Math.tan(55 * Math.PI / 180), 7];
    const half = (size + .5) / 2;
    this.floorY = -.23;
    this.shadowScale = (size + .5) / 3;
    this.shadowAspect = 1;
    this.fitVertices = [-half, half].flatMap(x => [-.22, .24].flatMap(y => [-half, half].map(z => [x, y, z])));
    this.boundingRadius = Math.hypot(half, half, .24);
    this.reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }
  own(resource) { this.resources.push(resource); return resource; }
  position(index) {
    const [row, col] = indexToCell(index, this.size);
    return new THREE.Vector3(col - (this.size - 1) / 2, .08, row - (this.size - 1) / 2);
  }
  mount() {
    this.disposed = false;
    const dark = this.own(new THREE.MeshStandardMaterial({ color: 0x161616, roughness: .5, metalness: 0 }));
    const white = this.own(new THREE.MeshStandardMaterial({ color: 0xF4F4F1, roughness: .32, metalness: 0, envMapIntensity: .7 }));
    const base = new THREE.Mesh(this.own(new RoundedBoxGeometry(this.size + .5, .22, this.size + .5, 3, .1)), dark);
    base.position.y = -.11;
    this.group.add(base);
    // A continuous rounded rectangular ring above the recessed base.
    const outline = (half, radius) => {
      const path = new THREE.Shape();
      path.moveTo(-half + radius, -half);
      path.lineTo(half - radius, -half); path.quadraticCurveTo(half, -half, half, -half + radius);
      path.lineTo(half, half - radius); path.quadraticCurveTo(half, half, half - radius, half);
      path.lineTo(-half + radius, half); path.quadraticCurveTo(-half, half, -half, half - radius);
      path.lineTo(-half, -half + radius); path.quadraticCurveTo(-half, -half, -half + radius, -half);
      return path;
    };
    const ring = outline((this.size + .46) / 2, .16);
    ring.holes.push(outline((this.size + .04) / 2, .045));
    const rim = new THREE.Mesh(this.own(new THREE.ExtrudeGeometry(ring, {
      depth: .14, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: .02, bevelThickness: .02, curveSegments: 8,
    })), dark);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = .02;
    this.group.add(rim);
    const slab = this.own(new RoundedBoxGeometry(.94, .24, .94, 3, .045));
    this.printGeometry = this.own(new THREE.PlaneGeometry(.78, .78));
    for (let tile = 1; tile < this.size ** 2; tile++) {
      const mesh = new THREE.Mesh(slab, white);
      mesh.userData.tile = tile;
      mesh.position.copy(this.position(tile - 1));
      this.tiles.set(tile, mesh);
      this.group.add(mesh);
    }
    this.ctx.scene.add(this.group);
    this.reset();
    document.fonts.ready.then(() => {
      if (this.disposed) return;
      for (const [tile, mesh] of this.tiles) {
        const canvas = document.createElement('canvas');
        const resolution = Math.max(256, Math.ceil(256 * 2 * (globalThis.devicePixelRatio || 1)));
        canvas.width = canvas.height = resolution;
        const context = canvas.getContext('2d');
        context.fillStyle = '#111';
        context.font = `500 ${resolution * .52}px Geist`;
        context.textAlign = 'center'; context.textBaseline = 'middle';
        context.fillText(String(tile), resolution / 2, resolution * .52);
        const texture = this.own(new THREE.CanvasTexture(canvas));
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = this.ctx.renderer.capabilities.getMaxAnisotropy();
        const material = this.own(new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: .32, depthWrite: false }));
        const print = new THREE.Mesh(this.printGeometry, material);
        print.rotation.x = -Math.PI / 2;
        print.position.y = .121;
        print.userData.tile = tile;
        mesh.add(print);
      }
    });
  }
  busy() { return Boolean(this.active || this.drag || this.queue.length); }
  canUndo() {
    return !this.drag && !this.scrambling && this.history.length > 0 &&
      [this.active, ...this.queue].filter(Boolean).every(move => move.source === 'undo');
  }
  syncButtons() { this.ctx.hud.setAvailability({ busy: this.busy(), canUndo: this.canUndo() }); }
  animate(state, source, count = 0, duration = .12) {
    const before = [...this.state];
    const paths = state.flatMap((tile, index) => tile ? [{ mesh: this.tiles.get(tile),
      from: this.tiles.get(tile).position.clone(), to: this.position(index) }] : []);
    this.active = { state, before, source, count, paths, elapsed: 0, duration };
    for (let i = 0; i < count; i++) {
      if (source === 'user') this.ctx.hud.userMove();
      if (source === 'undo') this.ctx.hud.undoMove();
    }
    if (count && (source === 'user' || source === 'undo')) this.ctx.onDragCommit?.();
    this.syncButtons();
  }
  // Board as it will be once the active slide and every queued slide finish.
  projectedState() {
    return this.queue.at(-1)?.target ?? this.active?.state ?? this.state;
  }
  move(index) {
    if (this.drag || this.scrambling) return;
    // Fast play: buffer slides made during an animation (like the cube's turn queue).
    if (this.active || this.queue.length) {
      if (this.queue.length >= 4 || this.queue.some(move => move.source !== 'user')) return;
      const result = slide(this.projectedState(), index);
      if (result.moved.length) this.queue.push({ state: result.state, target: result.state, source: 'user', count: result.moved.length });
      this.syncButtons();
      return;
    }
    const result = slide(this.state, index);
    if (result.moved.length) this.animate(result.state, 'user', result.moved.length);
  }
  update(dt) {
    if (!this.active && !this.drag && this.queue.length) {
      const next = this.queue.shift();
      this.animate(next.state, next.source, next.count);
    }
    const move = this.active;
    if (!move) return;
    move.elapsed += dt;
    const t = Math.min(1, move.elapsed / (this.reducedMotion ? .001 : move.duration));
    for (const path of move.paths) path.mesh.position.lerpVectors(path.from, path.to, t * t * (3 - 2 * t));
    if (t < 1) return;
    this.state = move.state;
    if (move.source === 'user') this.history.push({ state: move.before, count: move.count });
    this.active = null;
    if (move.source === 'scramble') { this.scrambling = false; this.ctx.hud.ready(); }
    else if (move.count && !this.queue.length && this.isSolved()) this.ctx.hud.solved();
    this.syncButtons();
  }
  scramble(rng = Math.random) {
    if (this.busy()) return;
    this.history = [];
    this.scrambling = true;
    this.ctx.hud.scrambling();
    this.animate(scramble(this.size, rng), 'scramble', 0, .5);
  }
  undo() {
    if (!this.canUndo()) return;
    // layer:null prevents the host's twisty queue click; animate owns slide audio.
    this.queue.push({ ...this.history.pop(), source: 'undo', layer: null });
    this.syncButtons();
  }
  reset() {
    this.drag = this.active = null;
    this.queue = []; this.history = []; this.scrambling = false;
    this.state = createState(this.size);
    for (const [tile, mesh] of this.tiles) mesh.position.copy(this.position(tile - 1));
    this.ctx.controls.enabled = true;
    this.ctx.hud.reset(); this.syncButtons();
  }
  isSolved() { return isSolved(this.state); }
  onKeyDown(event) {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.code === 'KeyZ') {
      event.preventDefault(); this.undo(); return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(event.code)) return;
    event.preventDefault();
    this.move(arrowTileIndex(this.projectedState(), event.code));
  }
  onPointerDown(event, raycaster) {
    if (event.button !== 0 || !event.isPrimary) return false;
    this.group.updateMatrixWorld(true);
    // Pick the whole object first so a hidden tile cannot steal a rim gesture.
    const hit = raycaster.intersectObjects(this.group.children, true)[0];
    const tile = hit?.object.userData.tile;
    if (!tile) return false;
    if (this.busy()) return true;
    const result = slide(this.state, this.state.indexOf(tile));
    const first = result.moved[0];
    this.drag = { pointerType: event.pointerType, pointerId: event.pointerId, x: event.clientX, y: event.clientY, movedPointer: false,
      result, amount: 0, point: hit.point.clone(),
      direction: first ? this.position(first.to).sub(this.position(first.from)) : null,
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), hit.point),
      samples: [{ amount: 0, time: event.timeStamp }] };
    this.syncButtons();
    return true;
  }
  onPointerMove(event, raycaster) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= 6) drag.movedPointer = true;
    if (!drag.movedPointer || !drag.direction) return;
    const point = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
    if (!point) return;
    drag.amount = Math.max(0, Math.min(1, point.sub(drag.point).dot(drag.direction)));
    for (const move of drag.result.moved) this.tiles.get(move.tile).position.copy(this.position(move.from)).addScaledVector(drag.direction, drag.amount);
    drag.samples.push({ amount: drag.amount, time: event.timeStamp });
    while (drag.samples.length > 1 && drag.samples[0].time < event.timeStamp - 80) drag.samples.shift();
  }
  onPointerUp(event, raycaster) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const cancelled = event.type !== 'pointerup';
    if (!cancelled && raycaster) this.onPointerMove(event, raycaster);
    const first = drag.samples[0], last = drag.samples.at(-1);
    const velocity = last.time > first.time ? (last.amount - first.amount) / (last.time - first.time) : 0;
    const commit = !cancelled && drag.result.moved.length > 0 && (!drag.movedPointer || commitDrag(drag.amount, velocity));
    this.drag = null;
    if (commit) this.ctx.onTouchCommit?.(drag.pointerType);
    this.ctx.controls.enabled = true;
    if (drag.result.moved.length) this.animate(commit ? drag.result.state : [...this.state], commit ? 'user' : 'cancel', commit ? drag.result.moved.length : 0);
    else this.syncButtons();
  }
  dispose() {
    this.disposed = true;
    this.reset();
    this.ctx.scene.remove(this.group);
    this.resources.forEach(resource => resource.dispose());
    this.tiles.clear();
  }
}
