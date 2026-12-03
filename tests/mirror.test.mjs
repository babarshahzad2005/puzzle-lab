import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MIRROR_CUTS, shapeCell, shapeLayer, turnShapePiece, transformShape, isShapeSolved, generateScramble } from '../js/puzzles/cube/cubeMath.js';
import { seededRng, puzzleForDay } from '../js/daily/dailyMath.js';
import { fitMobileCamera } from '../js/ui/viewMath.js';

const axes = ['x', 'y', 'z'];
function state() {
  return [0, 1, 2].flatMap(i => [0, 1, 2].flatMap(j => [0, 1, 2]
    .filter(k => i !== 1 || j !== 1 || k !== 1).map(k => shapeCell([i, j, k]))));
}
const apply = (pieces, move) => pieces.map(p => move.layer === null || shapeLayer(p, move.axis) === move.layer ? turnShapePiece(p, move) : p);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} != ${b}`);

test('Mirror cut planes make distinct pieces and the requested three-unit intervals', () => {
  const widths = [[1.35, 1, .65], [.7, 1, 1.3], [1.25, 1, .75]];
  axes.forEach((axis, a) => {
    const planes = [-1.5, ...MIRROR_CUTS[axis], 1.5];
    const actual = planes.slice(1).map((p, i) => p - planes[i]);
    actual.forEach((v, i) => near(v, widths[a][i]));
    near(actual.reduce((s, v) => s + v), 3);
    assert.equal(new Set(actual).size, 3);
  });
  const pieces = state();
  assert.equal(pieces.length, 26);
  assert.equal(new Set(pieces.map(p => [...p.dimensions].sort().map(v => v.toFixed(8)).join(','))).size, 26);
  pieces.forEach(p => p.home.forEach((v, a) => {
    assert.ok(v - p.dimensions[a] / 2 >= -1.5 - 1e-10);
    assert.ok(v + p.dimensions[a] / 2 <= 1.5 + 1e-10);
  }));
});

test('Mirror layer membership follows an independent 3x3 permutation model through random slices and rotations', () => {
  const rng = seededRng(423);
  let pieces = state(), model = pieces.map(p => [...p.homeSlot]);
  for (let n = 0; n < 1500; n++) {
    const axis = Math.floor(rng() * 3), layer = Math.floor(rng() * 4);
    const move = { axis: axes[axis], layer: layer === 3 ? null : layer, direction: rng() < .5 ? -1 : 1, turns: rng() < .3 ? 2 : 1 };
    const angle = move.direction * move.turns * Math.PI / 2;
    // Rodrigues rotation on the ordinary cube's integer coordinates.
    const u = [0, 0, 0]; u[axis] = 1;
    model = model.map(v => {
      if (move.layer !== null && v[axis] + 1 !== move.layer) return v;
      const cross = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
      return v.map((x, i) => Math.round(x*Math.cos(angle) + cross[i]*Math.sin(angle) + u[i]*v[axis]*(1-Math.cos(angle))) || 0);
    });
    pieces = apply(pieces, move);
    axes.forEach((a, i) => {
      for (let l = 0; l < 3; l++) {
        const expected = model.flatMap((p, id) => p[i] + 1 === l ? [id] : []);
        assert.deepEqual(pieces.flatMap((p, id) => shapeLayer(p, a) === l ? [id] : []), expected);
        assert.equal(expected.length, l === 1 ? 8 : 9);
      }
    });
  }
});

test('Mirror solves only with every position and orientation restored, allowing all 24 whole-cube frames', () => {
  assert.equal(isShapeSolved(state()), true);
  for (const axis of axes) for (const layer of [0, 1, 2]) for (const direction of [-1, 1]) for (const turns of [1, 2]) {
    const move = { axis, layer, direction, turns }, turned = apply(state(), move);
    assert.equal(isShapeSolved(turned), false);
    assert.deepEqual(apply(turned, { ...move, direction: -direction }), state());
  }
  const frames = new Map(), pending = [state()];
  while (pending.length) {
    const pieces = pending.pop(), key = JSON.stringify(pieces[0].basis);
    if (frames.has(key)) continue;
    frames.set(key, pieces);
    assert.equal(isShapeSolved(pieces), true);
    for (const axis of axes) pending.push(apply(pieces, { axis, layer: null, direction: 1 }));
  }
  assert.equal(frames.size, 24);
  const pieces = state(), centre = pieces.findIndex(p => p.homeSlot.join(',') === '0,1,0');
  pieces[centre] = turnShapePiece(pieces[centre], { axis: 'y', direction: 1 });
  assert.deepEqual(pieces[centre].slot, pieces[centre].homeSlot);
  assert.equal(isShapeSolved(pieces), false, 'a twisted centre must not be accepted');
  const wrongSlot = state(); wrongSlot[0].slot = [...wrongSlot[1].slot];
  assert.equal(isShapeSolved(wrongSlot), false);
});

test('Mirror scramble and inverse restore exact state; radial bounds enclose irregular shapes and live rotations', () => {
  for (let seed = 0; seed < 40; seed++) {
    const moves = generateScramble(3, seededRng(seed));
    assert.equal(moves.length, 25);
    let pieces = moves.reduce(apply, state());
    assert.equal(isShapeSolved(pieces), false);
    for (const piece of pieces) {
      const position = transformShape(piece.home, piece.basis);
      near(Math.hypot(...position), Math.hypot(...piece.home));
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const corner = piece.home.map((v, i) => v + [sx, sy, sz][i] * (piece.dimensions[i] - .02) / 2);
        const rotated = transformShape(corner, piece.basis);
        near(Math.hypot(...rotated), Math.hypot(...corner));
        assert.ok(Math.hypot(...rotated) <= Math.sqrt(3) * 1.49 + 1e-10);
      }
    }
    for (const move of moves.toReversed()) pieces = apply(pieces, { ...move, direction: -move.direction });
    assert.deepEqual(pieces, state());
  }
  const boundingRadius = Math.sqrt(3) * 1.49;
  for (const [width, height, freeHeight] of [[390, 844, 450], [740, 400, 160]]) {
    const distance = fitMobileCamera({ width, height, freeHeight, boundingRadius, direction: [6, 5, 7] });
    const diameter = height / Math.tan(Math.PI / 12) * boundingRadius / Math.sqrt(distance ** 2 - boundingRadius ** 2);
    assert.ok(diameter <= Math.min(width * .78, freeHeight) + 1e-8);
  }
});

// Exercise the real engine's layer selection with deliberately misleading
// physical centres; this catches accidentally using world positions for Mirror.
let source = await readFile(new URL('../js/puzzles/cube/CubePuzzle.js', import.meta.url), 'utf8');
source = source.replace(/import \* as THREE[^;]+;/, `const THREE = {
  Matrix4: class {
    elements = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
    makeRotationFromQuaternion() { return this; }
  },
};`);
source = source.replace(/import \{ RoundedBoxGeometry \}[^;]+;/, '');
source = source.replace("'../Puzzle.js'", JSON.stringify(new URL('../js/puzzles/Puzzle.js', import.meta.url).href));
source = source.replace("'./cubeMath.js'", JSON.stringify(new URL('../js/puzzles/cube/cubeMath.js', import.meta.url).href));
source = source.replace("'../../ui/motion.js'", JSON.stringify(new URL('../js/ui/motion.js', import.meta.url).href));
const { CubePuzzle } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
test('shared CubePuzzle selects Mirror layers by tracked slots and delegates shape solved detection', () => {
  const cube = Object.create(CubePuzzle.prototype);
  cube.size = 3; cube.cuts = MIRROR_CUTS;
  cube.group = { updateMatrixWorld() {} };
  cube.pivot = { rotation: { set() {} }, attach() {} };
  cube.cubies = state().map(shape => ({ userData: { shape }, position: { x: 99, y: -99, z: 42 } }));
  assert.equal(cube.isSolved(), true);
  for (const move of generateScramble(3, seededRng(9))) {
    const selected = cube.attachLayer(move);
    assert.equal(selected.length, 9);
    selected.forEach(p => { p.userData.shape = turnShapePiece(p.userData.shape, move); });
  }
  assert.equal(cube.isSolved(), false);
  assert.equal(cube.attachLayer({ axis: 'x', layer: null }).length, 26);
  for (let day = 1; day <= 60; day++) assert.notEqual(puzzleForDay(day), 'mirror');
});

test('Mirror real queue, finish, undo and reset preserve shape state and unsnapped home centroids', () => {
  const cube = Object.create(CubePuzzle.prototype), counts = { moves: 0, ready: 0 };
  Object.assign(cube, { size: 3, cuts: MIRROR_CUTS, queue: [], history: [], active: null, drag: null,
    scrambling: false, dynamicBounds: false, // Renderer bounds are covered by browser QA.
    ctx: { controls: {}, hud: { userMove() { counts.moves++; }, undoMove() { counts.moves--; },
      ready() { counts.ready++; }, scrambling() {}, solved() {}, reset() {}, setAvailability() {} } },
    group: { updateMatrixWorld() {}, attach() {}, add() {} },
    pivot: { rotation: { set() {} }, updateMatrixWorld() {}, attach() {} },
  });
  const vector = values => ({ values: [...values],
    fromArray(a) { this.values = [...a]; return this; }, copy(v) { return this.fromArray(v.values); } });
  cube.cubies = state().map(shape => ({
    userData: { shape, home: vector(shape.home) }, position: vector(shape.home),
    quaternion: { setFromRotationMatrix() { return this; }, normalize() {}, identity() {} },
    scale: { set() {} }, updateMatrix() {},
  }));
  const snapshot = () => cube.cubies.map(p => p.userData.shape);
  cube.scramble(seededRng(123));
  assert.equal(cube.queue.length, 25);
  while (cube.queue.length) cube.update(1);
  assert.equal(counts.ready, 1); assert.equal(counts.moves, 0);
  const scrambled = structuredClone(snapshot());
  for (const code of ['KeyR', 'KeyM', 'KeyY']) {
    cube.onKeyDown({ code, preventDefault() {} }); cube.update(1);
    cube.cubies.forEach(p => assert.deepEqual(p.position.values, transformShape(p.userData.shape.home, p.userData.shape.basis)));
  }
  assert.equal(counts.moves, 2);
  for (let n = 0; n < 3; n++) { cube.undo(); cube.update(1); }
  assert.deepEqual(snapshot(), scrambled); assert.equal(counts.moves, 0);
  cube.enqueue({ axis: 'z', layer: 0, direction: 1, source: 'user' });
  cube.update(.01); cube.reset(); cube.update(1);
  assert.deepEqual(snapshot(), state()); assert.equal(cube.isSolved(), true);
  assert.equal(cube.queue.length, 0); assert.equal(cube.history.length, 0);
  cube.cubies.forEach(p => assert.deepEqual(p.position.values, p.userData.shape.home));
});
