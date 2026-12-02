// Order-three barycentric tetrahedral lattice. All vectors/quaternions are arrays.
export const TURN = 2 * Math.PI / 3;
export const EDGE_LENGTH = 3;
// World units: dragging two thirds of a full face edge gives one 120-degree turn.
export const TURN_DISTANCE = 2 * EDGE_LENGTH / 3;
export const DEFAULT_VIEW = [6, Math.hypot(6, 7) * Math.tan(20 * Math.PI / 180), 7];
// Behind even the most recessed (.94 local-scale) axial face and its sticker.
export const INNER_SCALE = .95;
export const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
export const add = (a, b) => a.map((v, i) => v + b[i]);
export const scale = (a, s) => a.map(v => v * s);
export const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
export const normalize = a => scale(a, 1 / Math.hypot(...a));
const mean = points => scale(points.reduce(add, [0, 0, 0]), 1 / points.length);
// Offset the base by 45 degrees from the camera azimuth to reveal two sides.
const front = normalize([13, 0, 1]), right = normalize([1, 0, -13]);
const bottomY = -Math.sqrt(6) / 4;
// U, L (front-left), R (front-right), B (back), relative to camera (6,5,7).
export const VERTICES = [
  [0, -3 * bottomY, 0],
  add(add(scale(front, Math.sqrt(3) / 2), scale(right, -1.5)), [0, bottomY, 0]),
  add(add(scale(front, Math.sqrt(3) / 2), scale(right, 1.5)), [0, bottomY, 0]),
  add(scale(front, -Math.sqrt(3)), [0, bottomY, 0]),
];
export const AXES = VERTICES.map(normalize);
// Face i is opposite corner i; face zero is the yellow bottom.
export const FACE_NORMALS = AXES.map(axis => scale(axis, -1));
const baryPoint = weights => weights.reduce((p, w, i) => add(p, scale(VERTICES[i], w / 3)), [0, 0, 0]);
const unit = i => [0, 1, 2, 3].map(j => Number(i === j));
function compositions(total, prefix = []) {
  if (prefix.length === 3) return [[...prefix, total]];
  return Array.from({ length: total + 1 }, (_, i) => compositions(total - i, [...prefix, i])).flat();
}
export function generateCells() {
  const cells = [];
  function cell(kind, lattice) {
    const vertices = lattice.map(baryPoint);
    const stickers = FACE_NORMALS.flatMap((normal, face) => {
      const triangle = vertices.filter((_, i) => lattice[i][face] === 0);
      return triangle.length === 3 ? [{ face, normal, vertices: triangle }] : [];
    });
    cells.push({ id: cells.length, kind, vertices, centroid: mean(vertices), stickers });
  }
  for (const base of compositions(2)) cell(base.includes(2) ? 'tip' : 'edge', AXES.map((_, i) => add(base, unit(i))));
  for (const base of compositions(1)) {
    const lattice = [];
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) lattice.push(add(add(base, unit(i)), unit(j)));
    cell('axial', lattice);
  }
  cell('core', AXES.map((_, i) => [0, 1, 2, 3].map(j => Number(i !== j))));
  return cells;
}
export const CELLS = generateCells();
// Cutting planes have barycentric axis coordinates 2 (tip) and 1 (block).
export function layerThreshold(axis, depth) {
  const corner = dot(VERTICES[axis], AXES[axis]);
  const opposite = dot(VERTICES[(axis + 1) % 4], AXES[axis]);
  return opposite + (corner - opposite) * (depth === 'tip' ? 2 : 1) / 3;
}
export const inLayer = (position, axis, depth) => dot(position, AXES[axis]) > layerThreshold(axis, depth) + 1e-8;
export const layerMembers = (pieces, axis, depth) => pieces.filter(piece => inLayer(piece.position ?? piece.centroid, axis, depth));
export const axisQuaternion = (axis, angle) => [...scale(axis, Math.sin(angle / 2)), Math.cos(angle / 2)];
export function multiplyQuaternion(a, b) {
  const xyz = add(add(scale(b.slice(0, 3), a[3]), scale(a.slice(0, 3), b[3])), cross(a, b));
  return [...xyz, a[3] * b[3] - dot(a.slice(0, 3), b.slice(0, 3))];
}
export function rotate(vector, quaternion) {
  const qv = quaternion.slice(0, 3);
  const t = scale(cross(qv, vector), 2);
  return add(vector, add(scale(t, quaternion[3]), cross(qv, t)));
}
export const ROTATIONS = [
  [0, 0, 0, 1],
  ...AXES.flatMap(axis => [axisQuaternion(axis, TURN), axisQuaternion(axis, -TURN)]),
  ...[1, 2, 3].map(i => axisQuaternion(normalize(add(VERTICES[0], VERTICES[i])), Math.PI)),
];
export function nearestRotation(quaternion) {
  return [...ROTATIONS.reduce((best, q) => Math.abs(dot(q, quaternion)) > Math.abs(dot(best, quaternion)) ? q : best)];
}
export const createState = () => CELLS.filter(cell => cell.kind !== 'core').map(cell => ({
  id: cell.id, home: [...cell.centroid], position: [...cell.centroid], quaternion: [0, 0, 0, 1],
}));
export function applyTurn(pieces, { axis, layer, direction, turns = 1 }) {
  const q = axisQuaternion(AXES[axis], direction * turns * TURN);
  return pieces.map(piece => {
    if (!inLayer(piece.position, axis, layer)) return piece;
    const quaternion = nearestRotation(multiplyQuaternion(q, piece.quaternion));
    return { ...piece, quaternion, position: rotate(piece.home, quaternion) };
  });
}
export const dragToAngle = distance => Math.max(-2 * TURN, Math.min(2 * TURN, distance / TURN_DISTANCE * TURN));
// Velocity is signed world units/ms. Flicks complete only the first turn.
export function angleToTurns(angle, velocity = 0) {
  const amount = Math.min(2, Math.abs(angle / TURN)), sign = Math.sign(angle);
  const flick = Math.abs(velocity) > .003 && Math.sign(velocity) === sign && amount >= .2 - 1e-9 && amount < 1;
  return sign * (flick ? 1 : Math.round(amount)) || 0;
}
export function chooseDragAxis(face, point, displacement, piecePosition) {
  const normal = FACE_NORMALS[face];
  return AXES.flatMap((axis, index) => {
    if (index === face || !inLayer(piecePosition, index, 'block')) return [];
    const tangent = cross(axis, point);
    const projected = add(tangent, scale(normal, -dot(tangent, normal)));
    if (Math.hypot(...projected) < 1e-8) return [];
    const direction = normalize(projected);
    return [{ axis: index, layer: inLayer(piecePosition, index, 'tip') ? 'tip' : 'block', direction,
      score: Math.abs(dot(direction, displacement)) }];
  }).sort((a, b) => b.score - a.score)[0] ?? null;
}
export function generateScramble(rng = Math.random) {
  const moves = [];
  for (let i = 0; i < 11; i++) {
    const choices = [0, 1, 2, 3].filter(axis => axis !== moves.at(-1)?.axis);
    moves.push({ axis: choices[Math.floor(rng() * choices.length)], layer: 'block', direction: rng() < .5 ? -1 : 1, turns: 1 });
  }
  // Include zero choices in the pure plan; playback skips them.
  for (let axis = 0; axis < 4; axis++) {
    const direction = Math.floor(rng() * 3) - 1;
    moves.push({ axis, layer: 'tip', direction, turns: Math.abs(direction) });
  }
  return moves;
}
