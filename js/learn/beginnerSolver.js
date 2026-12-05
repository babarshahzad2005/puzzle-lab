// Layer-by-layer beginner method, solved on demand by small bounded searches.
// No precomputed tables: every step searches over a handful of "macro" moves
// (single turns or the classic beginner algorithms) from the CURRENT cube state,
// so the guide adapts to whatever the player did.
//
// Solver frame: faces are named by their centre colour (cubeState.colors):
// white centre = D, yellow centre = U. Steps 1–3 build the white layer and the
// middle layer from the bottom; steps 4–7 finish the yellow (top) layer.
import { moves, parse, inverse } from './cubeState.js';

export const steps = [
  ['The white cross.', 'Edges match the centres.'],
  ['The white corners.', 'Finish the first layer.'],
  ['The middle layer.', 'Four edges, into place.'],
  ['The yellow cross.', 'A cross on top.'],
  ['The yellow edges.', 'Match the side centres.'],
  ['The yellow corners.', 'Each corner to its place.'],
  ['Twist the corners.', 'Yellow up, and done.'],
];

const edgeHome = i => i * 2, cornerHome = i => i * 3;
const edgeSolved = (s, i) => s.edges[i] === edgeHome(i);
const cornerSolved = (s, i) => s.corners[i] === cornerHome(i);
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const bottom = range(0, 4), middle = range(4, 8), topEdges = range(8, 12);

export function currentStep(s) {
  if (!bottom.every(i => edgeSolved(s, i))) return 1;
  if (!bottom.every(i => cornerSolved(s, i))) return 2;
  if (!middle.every(i => edgeSolved(s, i))) return 3;
  // Top edges: all in the top layer (slots 16–23) with the yellow sticker up (even slot).
  if (!topEdges.every(i => s.edges[i] >= 16 && s.edges[i] % 2 === 0)) return 4;
  if (!topEdges.every(i => edgeSolved(s, i))) return 5;
  if (!middle.every(i => Math.floor(s.corners[i] / 3) === i)) return 6;
  return middle.every(i => cornerSolved(s, i)) ? 8 : 7;
}

// ---- macros -------------------------------------------------------------
const identity = () => Uint8Array.from({ length: 24 }, (_, i) => i);
function macro(sequence) {
  const tokens = parse(sequence);
  const edges = identity(), corners = identity();
  for (const token of tokens) {
    const m = moves[token];
    for (let i = 0; i < 24; i++) { edges[i] = m.edges[edges[i]]; corners[i] = m.corners[corners[i]]; }
  }
  return { tokens, edges, corners, face: tokens.length === 1 ? tokens[0][0] : null };
}
// Rotate an algorithm a quarter turn about the vertical (U/D) axis, n times.
const yaw = (tokens, n) => tokens.map(t => 'FRBL'.includes(t[0]) ? 'FRBL'[('FRBL'.indexOf(t[0]) + n) % 4] + t.slice(1) : t);
const yawed = algorithm => [0, 1, 2, 3].map(n => yaw(parse(algorithm), n));
const top = ['U', "U'", 'U2'];
const sexy = parse("R U R' U'");
const repeat = (tokens, k) => Array.from({ length: k }, () => tokens).flat();
const twist = parse("R' D' R D R' D' R D");

let cache = null;
function macroSets() {
  if (cache) return cache;
  const singles = Object.keys(moves).map(m => macro([m]));
  const tops = top.map(t => macro([t]));
  cache = {
    1: singles,
    2: [...tops, ...[1, 2, 3, 4, 5].flatMap(k => yawed(repeat(sexy, k).join(' ')).map(macro))],
    3: [...tops, ...yawed("U R U' R' U' F' U F").map(macro), ...yawed("U' L' U L U F U' F'").map(macro)],
    4: [...tops, macro("F R U R' U' F'")],
    5: [...tops, macro("R U R' U R U2 R'")],
    6: yawed("U R U' L' U R' U' L").flatMap(a => [macro(a), macro(inverse(a))]),
    // Twist one top corner one way and another the other way; everything else returns.
    7: [0, 1, 2, 3].flatMap(n => top.map(setup => macro(yaw([...twist, setup, ...inverse(twist), ...inverse([setup])], n)))),
  };
  return cache;
}

// Distance (in macros) between slots for one piece type, ignoring other pieces.
const distances = new Map();
function slotDistance(stage, type) {
  const key = `${stage}/${type}`;
  if (distances.has(key)) return distances.get(key);
  const list = macroSets()[stage];
  const table = Array.from({ length: 24 }, (_, from) => {
    const dist = new Array(24).fill(Infinity); dist[from] = 0;
    for (let frontier = [from], d = 0; frontier.length; d++) {
      const next = [];
      for (const slot of frontier) for (const m of list) {
        const to = m[type][slot];
        if (dist[to] === Infinity) { dist[to] = d + 1; next.push(to); }
      }
      frontier = next;
    }
    return dist;
  });
  distances.set(key, table);
  return table;
}

const opposite = { U: 'D', D: 'U', L: 'R', R: 'L', F: 'B', B: 'F' };

// Iterative deepening over macros. goal(state) decides success; bound(state)
// is an admissible lower bound on the macros still needed. Returns macro list.
function search(stage, start, goal, bound, maxDepth) {
  const list = macroSets()[stage];
  const path = [];
  const levels = Array.from({length: maxDepth}, () => ({
    edges: new Uint8Array(start.edges.length), corners: new Uint8Array(start.corners.length),
  }));
  let nodes = 0;
  function dfs(s, depth, last) {
    if (goal(s)) return true;
    if (depth === 0 || bound(s) > depth || ++nodes > 400000) return false;
    for (const m of list) {
      if (last && m.face && last.face) {
        // Never turn the same face twice in a row; order opposite faces once.
        if (m.face === last.face || (opposite[m.face] === last.face && m.face < last.face)) continue;
      }
      if (last && m.face === 'U' && last.tokens[0][0] === 'U' && last.tokens.length === 1 && stage > 1) continue;
      path.push(m);
      const next = levels[depth - 1];
      for (let i = 0; i < s.edges.length; i++) next.edges[i] = m.edges[s.edges[i]];
      for (let i = 0; i < s.corners.length; i++) next.corners[i] = m.corners[s.corners[i]];
      if (dfs(next, depth - 1, m)) return true;
      path.pop();
    }
    return false;
  }
  for (let depth = 0; depth <= maxDepth; depth++) {
    path.length = 0;
    if (dfs(start, depth, null)) return [...path];
  }
  return null;
}

const tokensOf = path => path.flatMap(m => m.tokens);

// Steps 1–3: place one more piece while keeping every already-placed piece.
function placeOne(stage, s, type, pieces, solvedFn, homeFn, keep, maxDepth) {
  const dist = slotDistance(stage, type);
  let best = null;
  for (const piece of pieces.filter(i => !solvedFn(s, i))) {
    const tracked = [...keep, { type, piece, home: homeFn(piece) }];
    const goal = t => tracked.every(p => t[p.type][p.piece] === p.home);
    const bound = t => tracked.reduce((h, p) => Math.max(h, slotDistance(stage, p.type)[t[p.type][p.piece]][p.home]), 0);
    if (dist[s[type][piece]][homeFn(piece)] === Infinity) continue;
    const path = search(stage, s, goal, bound, maxDepth);
    if (path && (!best || tokensOf(path).length < best.length)) best = tokensOf(path);
  }
  return best;
}

export function nextMoves(state) {
  const s = { edges: Uint8Array.from(state.edges), corners: Uint8Array.from(state.corners) };
  const stage = currentStep(s);
  if (stage === 8) return [];
  const solvedEdges = ids => ids.filter(i => edgeSolved(s, i)).map(i => ({ type: 'edges', piece: i, home: edgeHome(i) }));
  const solvedCorners = ids => ids.filter(i => cornerSolved(s, i)).map(i => ({ type: 'corners', piece: i, home: cornerHome(i) }));
  const all = (ids, type, home) => ids.map(i => ({ type, piece: i, home: home(i) }));
  let result = null;
  if (stage === 1) result = placeOne(1, s, 'edges', range(0, 4), edgeSolved, edgeHome, solvedEdges(range(0, 4)), 8);
  else if (stage === 2) result = placeOne(2, s, 'corners', range(0, 4), cornerSolved, cornerHome,
    [...all(range(0, 4), 'edges', edgeHome), ...solvedCorners(range(0, 4))], 3);
  else if (stage === 3) result = placeOne(3, s, 'edges', range(4, 8), edgeSolved, edgeHome,
    [...all(range(0, 4), 'edges', edgeHome), ...all(range(0, 4), 'corners', cornerHome), ...solvedEdges(range(4, 8))], 3);
  else {
    // Steps 4–7 keep the first two layers intact; hand out one algorithm (or one
    // top turn) at a time from the shortest plan, then re-read the cube.
    const goals = {
      4: t => currentStep(t) > 4,
      5: t => currentStep(t) > 5,
      6: t => currentStep(t) > 6,
      7: t => currentStep(t) === 8,
    };
    const path = search(stage, s, goals[stage], () => 0, stage === 5 ? 6 : 4);
    result = path?.length ? path[0].tokens : null;
  }
  if (!result) throw new Error(`No beginner move found for step ${stage}`);
  return [...result];
}
