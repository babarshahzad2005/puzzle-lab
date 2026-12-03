// Integer cubie coordinates. Each piece stores its position and the direction of
// its first sticker as one of 24 oriented slots. No renderer or move history.
export const normals = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
export const colors = { U: 1, D: 0, R: 5, L: 4, F: 2, B: 3 };
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const same = (a, b) => a.every((v, i) => v === b[i]);
export const edgeNames = ['DF', 'DR', 'DB', 'DL', 'FR', 'BR', 'BL', 'FL', 'UF', 'UR', 'UB', 'UL'];
export const cornerNames = ['DFR', 'DRB', 'DBL', 'DLF', 'URF', 'UBR', 'ULB', 'UFL'];
const position = name => [...name].reduce((p, f) => p.map((v, i) => v + normals[f][i]), [0, 0, 0]);
export const slots = names => names.flatMap(name => [...name].map(face => ({ p: position(name), n: normals[face] })));
export const edgeSlots = slots(edgeNames), cornerSlots = slots(cornerNames);
export const createState = () => ({ edges: Uint8Array.from(edgeNames, (_, i) => i * 2), corners: Uint8Array.from(cornerNames, (_, i) => i * 3) });
export const inverse = sequence => [...sequence].reverse().map(m => m.endsWith('2') ? m : m.endsWith("'") ? m[0] : m + "'");
export const parse = sequence => typeof sequence === 'string' ? sequence.trim().split(/\s+/).filter(Boolean) : sequence;
function rotate(v, n) { const c = cross(n, v), d = dot(n, v); return v.map((_, i) => n[i] * d - c[i]); }
function permutation(list, face) {
  const n = normals[face];
  return Uint8Array.from(list, slot => {
    if (dot(slot.p, n) !== 1) return list.indexOf(slot);
    const p = rotate(slot.p, n), normal = rotate(slot.n, n);
    return list.findIndex(s => same(s.p, p) && same(s.n, normal));
  });
}
export const moves = Object.fromEntries(Object.keys(normals).flatMap(face => {
  const e = permutation(edgeSlots, face), c = permutation(cornerSlots, face);
  return ['', '2', "'"].map((suffix, i) => {
    const power = table => Uint8Array.from(table, (_, slot) => { for (let j = 0; j <= i; j++) slot = table[slot]; return slot; });
    return [face + suffix, { edges: power(e), corners: power(c) }];
  });
}));
export function applyMoves(state, sequence) {
  let edges = state.edges.slice(), corners = state.corners.slice();
  for (const token of parse(sequence)) {
    const move = moves[token];
    if (!move) throw new RangeError(`Invalid move: ${token}`);
    edges = edges.map(v => move.edges[v]); corners = corners.map(v => move.corners[v]);
  }
  return { edges, corners, frame: state.frame };
}
export function transform(v, q) {
  const a = [q.x, q.y, q.z], t = cross(a, v).map(n => 2*n), u = cross(a, t);
  return v.map((n, i) => Math.round(n + q.w*t[i] + u[i]) || 0);
}
const array = v => [v.x, v.y, v.z];
export function fromPuzzle(puzzle) {
  const stickers = puzzle.stickers.map(s => ({ color: s.userData.color, cubie: s.userData.cubie,
    n: transform(array(s.userData.normal), s.userData.cubie.quaternion) }));
  const centre = color => stickers.find(s => s.color === color && array(s.cubie.position).filter(v => Math.abs(v) > .5).length === 1).n;
  const frame = [centre(colors.R), centre(colors.U), centre(colors.F)];
  const project = v => frame.map(axis => Math.round(dot(v, axis)) || 0);
  function read(names, list) {
    return Uint8Array.from(names, name => {
      const wanted = [...name].map(f => colors[f]);
      // Match the piece by its exact sticker set: an edge's two colours also
      // appear on two corners, so the sticker count must match too.
      const anchor = stickers.find(s => s.color === wanted[0] &&
        stickers.filter(t => t.cubie === s.cubie).length === wanted.length &&
        wanted.every(color => stickers.some(t => t.cubie === s.cubie && t.color === color)));
      const p = project(array(anchor.cubie.position)), n = project(anchor.n);
      const slot = list.findIndex(s => same(s.p, p) && same(s.n, n));
      if (slot < 0) throw new Error('Read the cube only after a completed turn');
      return slot;
    });
  }
  return { edges: read(edgeNames, edgeSlots), corners: read(cornerNames, cornerSlots), frame };
}
export function physicalMove(token, frame = [[1,0,0], [0,1,0], [0,0,1]]) {
  const n = normals[token[0]], normal = [0,1,2].map(i => frame.reduce((s, axis, j) => s + axis[i]*n[j], 0));
  const axis = normal.findIndex(v => v !== 0), side = normal[axis];
  return { axis: ['x','y','z'][axis], layer: side + 1, direction: -side * (token.endsWith("'") ? -1 : 1), turns: token.endsWith('2') ? 2 : 1 };
}
