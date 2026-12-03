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
