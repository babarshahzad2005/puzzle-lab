import * as THREE from 'three';
import { reducedMotion } from '../ui/motion.js';
import { normals, dot, cross, edgeNames, cornerNames, edgeSlots, cornerSlots, colors } from './cubeState.js';

const FADED = new THREE.Color(0xBDBAB3);
const FADE_KEEP = .1;
const axes = ['x', 'y', 'z'];

export function cueFace(move, eye, previous) {
  const axis = axes.indexOf(move.axis), side = move.layer - 1;
  const candidates = Object.keys(normals).filter(f => normals[f][axis] === 0 ||
    (move.axis !== 'y' && normals[f][axis] === side));
  const length = Math.hypot(...eye) || 1;
  const score = f => dot(normals[f], eye) / length;
  const best = candidates.reduce((a, b) => score(b) > score(a) ? b : a);
  // Compare angular distances, retaining the old face across a ten-degree seam.
  return candidates.includes(previous) && Math.acos(Math.max(-1, Math.min(1, score(previous)))) -
    Math.acos(Math.max(-1, Math.min(1, score(best)))) < Math.PI / 18 ? previous : best;
}

export function turnTangent(move, radial) {
  const axis = [0, 0, 0]; axis[axes.indexOf(move.axis)] = move.direction;
  return cross(axis, radial);
}

export function nudgeAngle(seconds) {
  if (seconds < 0) return 0;
  const t = seconds % 2.42, peak = Math.PI / 15;
  if (t < .45) return peak * (1 - (1 - t / .45) ** 3);
  if (t < .57) return peak;
  if (t >= 1.02) return 0;
  const u = (t - .57) / .45;
  return peak * (1 - u * u * (3 - 2 * u));
}

// The preview pivot is identity at attachment: add preserves local transforms.
// Restore saved components AND matrices, never accumulate a rotation into cubies.
export function previewLayer(puzzle, pivot, move) {
  const saved = puzzle.cubies.filter(c => Math.round(c.position[move.axis]) === move.layer - 1).map(c => ({
    c, parent: c.parent, position: c.position.clone(), quaternion: c.quaternion.clone(),
    scale: c.scale.clone(), matrix: c.matrix.clone(), auto: c.matrixAutoUpdate,
  }));
  puzzle.group.add(pivot);
  for (const { c } of saved) pivot.add(c);
  return () => {
    for (const s of saved) {
      s.parent.add(s.c); s.c.position.copy(s.position); s.c.quaternion.copy(s.quaternion);
      s.c.scale.copy(s.scale); s.c.matrix.copy(s.matrix); s.c.matrixAutoUpdate = s.auto;
      s.c.matrixWorldNeedsUpdate = true;
    }
    puzzle.group.remove(pivot);
  };
}

export class LearnView {
  constructor(puzzle) {
    this.puzzle = puzzle;
    this.eye = new THREE.Vector3();
    this.eyeArray = [0, 0, 0];
    this.stickers = puzzle.stickers.map(sticker => {
      const original = sticker.material;
      sticker.material = original.clone();
      const colors = sticker.userData.cubie.children.filter(s => s.userData.color !== undefined).map(s => s.userData.color);
      return { sticker, original, colors, full: original.color.clone(), amount: 1 };
    });
    this.arrow = new THREE.Group(); puzzle.group.add(this.arrow);
    this.pivot = new THREE.Group();
    this.time = 0; this.readyAt = .6; this.opacity = 0;
    this.pointers = new Set();
    this.down = event => { this.pointers.add(event.pointerId); this.interrupt(); };
    this.up = event => { this.pointers.delete(event.pointerId); this.interrupt(); };
    this.visibility = () => { this.pointers.clear(); this.interrupt(); };
    document.addEventListener('pointerdown', this.down, true);
    for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, this.up, true);
    document.addEventListener('visibilitychange', this.visibility);
    window.addEventListener('blur', this.visibility);
    this.dialogObserver = new MutationObserver(() => {
      if (document.querySelector('dialog[open]')) this.interrupt();
    });
    this.dialogObserver.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  }
  setTeaching(focus, frame, rung) {
    this.focus = rung >= 1 ? focus : null;
    const key = JSON.stringify([focus?.target, frame, rung >= 2]);
    if (key === this.targetKey) return;
    this.targetKey = key;
    if (this.targetOutline) {
      for (const child of this.targetOutline.children) { child.geometry.dispose(); child.material.dispose(); }
      this.puzzle.group.remove(this.targetOutline);
    }
    this.targetOutline = new THREE.Group(); this.puzzle.group.add(this.targetOutline);
    if (!focus?.target || rung < 2) return;
    const { kind, slot } = focus.target;
    const slots = kind === 'edge' ? edgeSlots : cornerSlots;
    const p = slots[slot * (kind === 'edge' ? 2 : 3)]?.p; // slots lists stickers, 2 per edge / 3 per corner
    if (!p) return;
    const transform = v => frame ? v.map((_, i) => frame.reduce((sum, axis, j) => sum + axis[i]*v[j], 0)) : v;
    for (const face of slots.filter(s => s.p.every((v, i) => v === p[i]))) {
      const n = face.n, u = Math.abs(n[0]) ? [0,1,0] : [1,0,0], v = cross(n,u);
      // A solid ink frame lying on the slot's sticker (WebGL lines are 1px and vanish).
      const square = (h) => [[-h,-h],[h,-h],[h,h],[-h,h]].map(([a,b]) => new THREE.Vector2(a, b));
      // Inset on the sticker itself: the body around stickers is already black.
      const shape = new THREE.Shape(square(.36)); shape.holes.push(new THREE.Path(square(.29).reverse()));
      const frameMesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0x111111,
        transparent: true, opacity: .92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }));
      const [U, V, N] = [u, v, n].map(w => new THREE.Vector3(...transform(w)));
      frameMesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(U, V, N));
      frameMesh.position.set(...transform(p.map((x, i) => x + n[i] * .492)));
      frameMesh.raycast = () => {}; this.targetOutline.add(frameMesh);
    }
  }
  clearPreview() {
    if (!this.restore) return;
    this.puzzle.group.add(this.arrow);
    this.restore(); this.restore = null;
    this.pivot.rotation.set(0, 0, 0);
  }
  guidanceChanged() { this.clearPreview(); this.key = null; }
  interrupt() { this.clearPreview(); this.readyAt = this.time + 1.2; this.quietUntil = this.readyAt; }
  relevant(colors, step) {
    if (step === 8 || colors.length === 1) return true;
    if (step === 1) return colors.length === 2 && colors.includes(0);
    if (step === 2) return colors.length === 3 && colors.includes(0);
    if (step === 3) return colors.length === 2 && !colors.includes(0) && !colors.includes(1);
    if (step <= 5) return colors.length === 2 && colors.includes(1);
    return colors.length === 3 && colors.includes(1);
  }
  update(dt, move, step, busy) {
    this.time += dt;
    if (this.targetOutline) this.targetOutline.visible = !busy;
    for (const entry of this.stickers) {
      const colors = entry.colors;
      const name = this.focus ? (this.focus.piece.kind === 'edge' ? edgeNames : cornerNames)[this.focus.piece.id] : null;
      const selected = name && name.length === colors.length && [...name].every(f => colors.includes(({ D:0, U:1, F:2, B:3, L:4, R:5 })[f]));
      const target = step === 8 ? 1 : this.focus ? selected ? 1 : .035 : this.relevant(colors, step) ? 1 : FADE_KEEP;
      if (entry.sticker.material.emissive) entry.sticker.material.emissive.copy(entry.full).multiplyScalar(selected ? .08 : 0);
      if (step === 8 || reducedMotion.matches) entry.amount = target;
      entry.amount += Math.sign(target - entry.amount) * Math.min(Math.abs(target - entry.amount), dt / .25);
      entry.sticker.material.color.copy(FADED).lerp(entry.full, entry.amount);
    }
    const key = move ? `${move.axis}/${move.layer}/${move.direction}/${move.turns}/${step}` : '';
    if (key !== this.key) {
      this.clearPreview(); this.key = key; this.readyAt = Math.max(this.time + .6, this.quietUntil || 0);
      this.face = null;
    }
    const controls = this.puzzle.ctx.controls;
    const pose = `${controls.yaw}/${controls.pitch}/${controls.distance}`;
    const moving = controls.animation || controls.turntable || controls.pointers?.size ||
      controls.velocity?.some(v => Math.abs(v) > .00001) || (this.pose !== undefined && pose !== this.pose);
    this.pose = pose;
    if (busy || moving || this.pointers.size || document.hidden || document.querySelector('dialog[open]')) {
      this.interrupt(); this.quietUntil = this.readyAt;
    }
    const reduced = reducedMotion.matches;
    const angle = move && !reduced ? nudgeAngle(this.time - this.readyAt) : 0;
    if (angle) {
      if (!this.restore) { this.restore = previewLayer(this.puzzle, this.pivot, move); this.pivot.add(this.arrow); }
      this.pivot.rotation[move.axis] = move.direction * angle;
    } else this.clearPreview();

    const eye = this.puzzle.group.worldToLocal(this.eye.copy(this.puzzle.ctx.camera.position)).toArray(this.eyeArray);
    const face = move ? cueFace(move, eye, this.face) : null;
    const decalKey = move ? `${key}/${face}` : '';
    const visible = Boolean(move) && !busy && !document.hidden;
    const changing = decalKey !== this.decalKey;
    const target = visible && !changing ? 1 : 0;
    if (reducedMotion.matches) this.opacity = target;
    this.opacity += Math.sign(target - this.opacity) * Math.min(Math.abs(target - this.opacity), dt / .18);
    if (this.opacity === 0 && changing) {
      this.clearDecal(); this.decalKey = decalKey; this.face = face;
      if (move) this.build(move, face);
    }
    this.arrow.visible = visible && this.opacity > 0;
    for (const child of this.arrow.children) child.material.opacity = this.opacity;
  }
  clearDecal() {
    for (const child of [...this.arrow.children]) {
      child.geometry.dispose(); child.material.map.dispose(); child.material.dispose(); this.arrow.remove(child);
    }
  }
  build(move, face) {
    const n = normals[face], axial = n[axes.indexOf(move.axis)] !== 0;
    const u = axial ? (move.axis === 'x' ? [0, 1, 0] : [1, 0, 0]) : turnTangent(move, n);
    const v = cross(n, u);
    const size = axial ? 2.6 : 2.4;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d'), unit = canvas.width / size;
    ctx.translate(512, 512); ctx.scale(unit, -unit);
    const direction = move.direction * (move.layer - 1);
    const sweep = 80 * Math.PI / 180;
    const points = axial ? Array.from({ length: 41 }, (_, i) => {
      const a = Math.PI / 2 + direction * sweep * (i / 40 - .5);
      return [.88 * Math.cos(a), .88 * Math.sin(a)];
    }) : [[-.88, 0], [.88, 0]];
    const end = points.at(-1), prev = points.at(-2);
    const heading = Math.atan2(end[1] - prev[1], end[0] - prev[0]);
    const draw = (color, width) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath(); points.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...p)); ctx.stroke();
      for (let i = 0; i < (move.turns === 2 ? 2 : 1); i++) {
        const tip = end.map((x, j) => x - i * .19 * (j ? Math.sin(heading) : Math.cos(heading)));
        ctx.beginPath();
        for (const [j, sign] of [-1, 1].entries()) {
          const a = heading + sign * 38 * Math.PI / 180;
          const p = [tip[0] - .28 * Math.cos(a), tip[1] - .28 * Math.sin(a)];
          if (!j) { ctx.moveTo(...p); ctx.lineTo(...tip); } else ctx.lineTo(...p);
        }
        ctx.stroke();
      }
    };
    draw('rgba(244,244,241,.9)', .77 * .09 + .04);
    draw('rgba(17,17,17,.92)', .77 * .09);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: true,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...u), new THREE.Vector3(...v), new THREE.Vector3(...n)));
    mesh.position.set(...n).multiplyScalar(1.484);
    if (!axial) mesh.position[move.axis] = move.layer - 1;
    mesh.raycast = () => {}; this.arrow.add(mesh);
  }
  dispose() {
    this.setTeaching(null, null, 0);
    this.puzzle.group.remove(this.targetOutline);
    this.clearPreview(); this.clearDecal(); this.dialogObserver.disconnect();
    document.removeEventListener('pointerdown', this.down, true);
    for (const type of ['pointerup', 'pointercancel']) document.removeEventListener(type, this.up, true);
    document.removeEventListener('visibilitychange', this.visibility); window.removeEventListener('blur', this.visibility);
    for (const { sticker, original } of this.stickers) { sticker.material.dispose(); sticker.material = original; }
    this.puzzle.group.remove(this.arrow);
  }
}
