import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createState, applyMoves, moves, inverse } from '../js/learn/cubeState.js';
import { currentStep, nextMoves, steps } from '../js/learn/beginnerSolver.js';
import { instruction } from '../js/learn/viewInstructions.js';

const root = new URL('../', import.meta.url);
function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
function scramble(random, length = 25) {
  const faces = 'UDLRFB', out = [];
  while (out.length < length) {
    const f = faces[Math.floor(random() * 6)];
    if (out.length && out.at(-1)[0] === f) continue;
    out.push(f + ['', "'", '2'][Math.floor(random() * 3)]);
  }
  return out;
}

function solveFully(state) {
  let s = state, total = 0, longest = 0, step = currentStep(s), calls = 0;
  while (step !== 8) {
    const seq = nextMoves(s);
    assert.ok(seq.length > 0, `step ${step} returned no moves`);
    longest = Math.max(longest, seq.length);
    total += seq.length;
    s = applyMoves(s, seq);
    const next = currentStep(s);
    assert.ok(next >= step, `step went back from ${step} to ${next}`);
    step = next;
    assert.ok(++calls < 80, 'too many guidance calls');
  }
  return { total, longest };
}

test('beginner guide solves 300 random scrambles, never goes back a step, within budgets', () => {
  const random = rng(7);
  let worstTotal = 0, worstSeq = 0, worstMs = 0;
  for (let i = 0; i < 300; i++) {
    const state = applyMoves(createState(), scramble(random));
    const t0 = performance.now();
    const { total, longest } = solveFully(state);
    worstMs = Math.max(worstMs, performance.now() - t0);
    worstTotal = Math.max(worstTotal, total);
    worstSeq = Math.max(worstSeq, longest);
  }
  assert.ok(worstTotal < 260, `longest solve ${worstTotal} moves`);
  assert.ok(worstSeq <= 25, `longest single sequence ${worstSeq} moves`);
  assert.ok(worstMs < 1500, `slowest full solve ${worstMs.toFixed(0)}ms`);
});

test('a single guidance call is fast', () => {
  const random = rng(99);
  let worst = 0;
  for (let i = 0; i < 100; i++) {
    let s = applyMoves(createState(), scramble(random));
    while (currentStep(s) !== 8) {
      const t0 = performance.now();
      const seq = nextMoves(s);
      worst = Math.max(worst, performance.now() - t0);
      s = applyMoves(s, seq);
    }
  }
  assert.ok(worst < 120, `slowest guidance call ${worst.toFixed(1)}ms`);
});

test('steps are detected in order on targeted states', () => {
  assert.equal(currentStep(createState()), 8);
  assert.equal(currentStep(applyMoves(createState(), ['F'])), 1);
  // Top-layer-only changes leave the first two layers intact.
  assert.equal(currentStep(applyMoves(createState(), parseAlg("F R U R' U' F'"))), 4);
  assert.equal(currentStep(applyMoves(createState(), parseAlg("R U R' U R U2 R'"))), 5);
  assert.equal(currentStep(applyMoves(createState(), ['U'])), 5);
  const twist = parseAlg("R' D' R D R' D' R D");
  assert.equal(currentStep(applyMoves(createState(), [...twist, 'U', ...inverse(twist), "U'"])), 7);
});
function parseAlg(text) { return text.split(' '); }

test('guidance continues correctly after the player goes off-plan', () => {
  const random = rng(3);
  for (let i = 0; i < 40; i++) {
    let s = applyMoves(createState(), scramble(random));
    // Follow part of the plan, then make a random turn, then keep following.
    for (let k = 0; k < 6 && currentStep(s) !== 8; k++) s = applyMoves(s, nextMoves(s).slice(0, 2));
    s = applyMoves(s, scramble(random, 1));
    solveFully(s);
  }
});

test('step copy is two short lines per step', () => {
  assert.equal(steps.length, 7);
  for (const [name, line] of steps) { assert.match(name, /\.$/); assert.ok(line.length <= 26, line); }
});

test('every move has a plain-language instruction', () => {
  for (const token of Object.keys(moves)) assert.match(instruction(token), /^Turn the (top|bottom|left|right|front|back) /);
  assert.equal(inverse(['R', 'U2', "F'"]).join(' '), "F U2 R'");
});

test('Learn is lazy-loaded and small', async () => {
  const main = await readFile(new URL('js/main.js', root), 'utf8');
  assert.ok(!/^import .*learn\//m.test(main), 'main.js must not statically import js/learn');
  let bytes = 0;
  for (const f of ['cubeState.js', 'beginnerSolver.js', 'viewInstructions.js', 'LearnController.js', 'LearnView.js']) {
    bytes += (await stat(new URL(`js/learn/${f}`, root))).size;
  }
  assert.ok(bytes < 150_000, `Learn payload ${bytes} bytes`);
});

// Load the real cue helpers without needing the browser's Three.js import map.
const cueSource = (await readFile(new URL('js/learn/LearnView.js', root), 'utf8'))
  .replace(/import \* as THREE[^;]+;/, 'const THREE = { Color: class {} };')
  .replace("'../ui/motion.js'", JSON.stringify(new URL('js/ui/motion.js', root).href))
  .replace("'./cubeState.js'", JSON.stringify(new URL('js/learn/cubeState.js', root).href));
const { cueFace, turnTangent, nudgeAngle, previewLayer } = await import(`data:text/javascript;base64,${Buffer.from(cueSource).toString('base64')}`);
const { normals, physicalMove } = await import('../js/learn/cubeState.js');

test('decal selects the most facing eligible surface for every move, including below', () => {
  for (const token of Object.keys(moves)) {
    const move = physicalMove(token), axis = ['x', 'y', 'z'].indexOf(move.axis);
    for (const eye of [[6,5,7], [-6,5,7], [6,-8,-7], [-6,-8,-7], [0,-10,1], [10,0,0]]) {
      const eligible = Object.keys(normals).filter(f => normals[f][axis] === 0 || normals[f][axis] === move.layer - 1);
      const score = f => normals[f].reduce((s, n, i) => s + n * eye[i], 0);
      assert.equal(score(cueFace(move, eye)), Math.max(...eligible.map(score)), token);
    }
  }
  const move = physicalMove('U');
  assert.equal(cueFace(move, [0, 10, 1]), 'U');
  assert.equal(cueFace(physicalMove('D'), [0, -10, 1]), 'D');
  assert.equal(cueFace(move, [1.05, 0, 1], 'F'), 'F');
  assert.equal(cueFace(move, [2, 0, 1], 'F'), 'R');
});

test('nudge has exact rest, peak, easing and repeated zero endpoints', () => {
  const peak = Math.PI / 15;
  assert.equal(nudgeAngle(-.001), 0); assert.equal(nudgeAngle(0), 0);
  assert.ok(Math.abs(nudgeAngle(.225) - peak * .875) < 1e-15);
  assert.equal(nudgeAngle(.45), peak); assert.equal(nudgeAngle(.56), peak);
  assert.ok(Math.abs(nudgeAngle(.795) - peak / 2) < 1e-15);
  assert.equal(nudgeAngle(1.02), 0); assert.equal(nudgeAngle(2.4), 0);
  for (let i = 0; i < 1000; i++) assert.equal(nudgeAngle(i * 2.42 + 1.03), 0);
});

test('decal tangents match CubePuzzle right-hand turns for faces, primes and doubles', async () => {
  const cube = await readFile(new URL('js/puzzles/cube/CubePuzzle.js', root), 'utf8');
  for (const [face, axis, side, sign] of [['U','y',1,-1], ['D','y',-1,1], ['R','x',1,-1], ['L','x',-1,1], ['F','z',1,-1], ['B','z',-1,1]]) {
    assert.ok(cube.includes(`${face}: ['${axis}', ${side}, ${sign}]`));
    for (const suffix of ['', "'", '2']) {
      const move = physicalMove(face + suffix), direction = sign * (suffix === "'" ? -1 : 1);
      assert.equal(move.direction, direction);
      for (const radial of Object.values(normals)) {
        const [x,y,z] = radial;
        const expected = { x: [0,-z,y], y: [z,0,-x], z: [-y,x,0] }[axis].map(n => n * direction || 0);
        assert.deepEqual(turnTangent(move, radial).map(n => n || 0), expected);
      }
    }
  }
});

test('preview restores bit-exact components and matrices for 1000 cycles without state events', () => {
  class Value {
    constructor(value) { this.value = [...value]; }
    clone() { return new Value(this.value); }
    copy(other) { this.value = [...other.value]; return this; }
  }
  class Group {
    constructor() { this.children = []; }
    add(c) { c.parent?.remove(c); this.children.push(c); c.parent = this; }
    remove(c) { this.children = this.children.filter(x => x !== c); c.parent = null; }
  }
  const group = new Group(), pivot = new Group();
  const position = new Value([1, -0, .125]); position.x = 1;
  const c = { position, quaternion: new Value([0, Math.SQRT1_2, 0, Math.SQRT1_2]), scale: new Value([1,1,1]), matrix: new Value([1, -0, 1e-17]), matrixAutoUpdate: true };
  group.add(c);
  const fail = () => assert.fail('preview must not emit state events');
  const puzzle = { group, cubies: [c], history: [], queue: [], onTurn: fail, ctx: { hud: { userMove: fail }, onDragCommit: fail, onTouchCommit: fail } };
  const snapshot = () => JSON.stringify([c.position.value, c.quaternion.value, c.scale.value, c.matrix.value, puzzle.history, puzzle.queue]);
  const before = snapshot();
  for (let i = 0; i < 1000; i++) {
    const restore = previewLayer(puzzle, pivot, physicalMove('R'));
    assert.equal(c.parent, pivot); assert.equal(snapshot(), before);
    // Even accidental component changes during a preview must be restored.
    c.quaternion.value[1] += .123; c.matrix.value[2] += .4;
    restore(); assert.equal(c.parent, group); assert.equal(snapshot(), before);
    assert.ok(Object.is(c.position.value[1], -0)); assert.ok(Object.is(c.matrix.value[1], -0));
    assert.equal(group.children.length, 1);
  }
});
