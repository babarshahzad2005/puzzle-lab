import * as THREE from 'three';

// Faded stickers ease toward a soft studio grey (not the black body), so the
// pieces that matter read clearly without the cube looking dirty.
const FADED = new THREE.Color(0xBDBAB3);
const FADE_KEEP = .1; // how much of the original colour a faded sticker keeps
const INK = 0x111111;

export class LearnView {
  constructor(puzzle) {
    this.puzzle = puzzle;
    this.stickers = puzzle.stickers.map(sticker => {
      const original = sticker.material;
      sticker.material = original.clone();
      return { sticker, original, full: original.color.clone(), amount: 1 };
    });
    // A solid ink stroke (tube + head): WebGL lines are 1px and vanish on screen.
    this.material = new THREE.MeshBasicMaterial({ color: INK, depthTest: false, depthWrite: false, toneMapped: false });
    this.arrow = new THREE.Group();
    this.arrow.renderOrder = 10;
    this.arrow.raycast = () => {};
    puzzle.group.add(this.arrow);
  }
  relevant(colors, step) {
    if (step === 8 || colors.length === 1) return true;
    if (step === 1) return colors.length === 2 && colors.includes(0);
    if (step === 2) return colors.length === 3 && colors.includes(0);
    if (step === 3) return colors.length === 2 && !colors.includes(0) && !colors.includes(1);
    if (step <= 5) return colors.length === 2 && colors.includes(1);
    return colors.length === 3 && colors.includes(1);
  }
  update(dt, move, step, busy) {
    for (const entry of this.stickers) {
      const piece = entry.sticker.userData.cubie;
      const colors = piece.children.filter(s => s.userData.color !== undefined).map(s => s.userData.color);
      const target = this.relevant(colors, step) ? 1 : FADE_KEEP;
      entry.amount += Math.sign(target - entry.amount) * Math.min(Math.abs(target - entry.amount), dt / .25);
      entry.sticker.material.color.copy(FADED).lerp(entry.full, entry.amount);
    }
    this.arrow.visible = Boolean(move) && !busy;
    if (!move) return;
    // Centre the arc on the side of the layer that faces the camera, so the
    // arrowhead's on-screen direction matches the words ("to the left").
    const facing = this.facingAngle(move);
    const key = `${move.axis}/${move.layer}/${move.direction}/${move.turns}/${Math.round(facing / (Math.PI / 12))}`;
    if (key === this.key) return;
    this.key = key;
    this.build(move, facing);
  }
  basis(move) {
    const normal = new THREE.Vector3(); normal[move.axis] = move.layer - 1;
    const u = new THREE.Vector3(move.axis === 'x' ? 0 : 1, move.axis === 'x' ? 1 : 0, 0);
    return { normal, u, v: new THREE.Vector3().crossVectors(normal, u) };
  }
  facingAngle(move) {
    const camera = this.puzzle.ctx.camera;
    if (!camera) return Math.PI / 2;
    const { normal, u, v } = this.basis(move);
    const eye = this.puzzle.group.worldToLocal(camera.position.clone());
    const inPlane = eye.clone().addScaledVector(normal, -eye.dot(normal));
    // Looking straight at the face: any angle works; keep the arc along its top edge.
    if (inPlane.length() < .35 * eye.length()) {
      const toLocal = new THREE.Matrix4().copy(this.puzzle.group.matrixWorld).invert();
      const up = camera.up.clone().transformDirection(toLocal);
      return Math.atan2(up.dot(v), up.dot(u));
    }
    return Math.atan2(inPlane.dot(v), inPlane.dot(u));
  }
  build(move, facing) {
    for (const child of [...this.arrow.children]) { child.geometry.dispose(); this.arrow.remove(child); }
    const { normal, u, v } = this.basis(move);
    const direction = move.direction * (move.layer - 1);
    const sweep = (move.turns === 2 ? 1.2 : .7) * Math.PI;
    const radius = 1.32, lift = 1.12;
    const point = t => normal.clone().multiplyScalar(lift)
      .addScaledVector(u, radius * Math.cos(t)).addScaledVector(v, radius * Math.sin(t));
    const start = facing - direction * sweep / 2;
    const points = Array.from({ length: 48 }, (_, i) => point(start + direction * sweep * i / 47));
    const curve = new THREE.CatmullRomCurve3(points);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 72, .045, 10, false), this.material);
    const end = points.at(-1), tangent = curve.getTangent(1).normalize();
    const head = new THREE.Mesh(new THREE.ConeGeometry(.14, .32, 20), this.material);
    head.position.copy(end).addScaledVector(tangent, .1);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    for (const mesh of [tube, head]) { mesh.renderOrder = 10; mesh.raycast = () => {}; this.arrow.add(mesh); }
  }
  dispose() {
    for (const { sticker, original } of this.stickers) { sticker.material.dispose(); sticker.material = original; }
    for (const child of [...this.arrow.children]) child.geometry.dispose();
    this.puzzle.group.remove(this.arrow); this.material.dispose();
  }
}
