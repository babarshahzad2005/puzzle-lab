import test from 'node:test';
import assert from 'node:assert/strict';
import { LearnController } from '../js/learn/LearnController.js';
import { createState, applyMoves, physicalMove, inverse } from '../js/learn/cubeState.js';
import { currentStep } from '../js/learn/beginnerSolver.js';

// A beginner: half turns as two quarters, the odd stray turn (then Undo), and
// the odd Undo of a correct turn (then redo). The plan must survive all of it.
function play(seed, { quarters = true, strays = true, undos = true } = {}) {
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const faces = 'UDLRFB', suffixes = ['', "'", '2'];
  let state = applyMoves(createState(), Array.from({ length: 25 }, () => faces[Math.floor(random() * 6)] + suffixes[Math.floor(random() * 3)]));
  const c = new LearnController({}, { readState: () => state });
  Object.assign(c, { active: true, preparing: false, present() {}, setStep(step) { c.step = step; }, busy: () => false });
  c.state = state; c.loadGuidance();
  const turn = (token, source = 'user') => { state = applyMoves(state, [token]); c.turned({ ...physicalMove(token), source }); };
  let best = c.step, turns = 0;
  while (c.step !== 8) {
    assert.ok(turns++ < 900, 'solve finishes');
    assert.ok(c.step >= best, `step never goes back (${best} -> ${c.step})`);
    best = c.step;
    if (strays && random() < .04) {
      const options = [...faces].filter(f => f !== c.sequence[c.index][0]);
      const stray = options[Math.floor(random() * options.length)] + suffixes[Math.floor(random() * 2)];
      turn(stray); assert.ok(c.offTrack || c.index === 0, 'a stray turn mid-move asks for Undo');
      turn(inverse([stray])[0], 'undo'); continue;
    }
    const token = c.sequence[c.index];
    if (quarters && token.endsWith('2')) { turn(token[0]); turn(token[0]); }
    else turn(token);
    if (undos && random() < .03 && c.index > 0) {
      const done = c.sequence[c.index - 1];
      turn(inverse([done])[0], 'undo'); turn(done);
    }
  }
  assert.equal(currentStep(state), 8);
  return turns;
}

test('a beginner doing half turns as two quarters never falls back a step', () => {
  for (let seed = 1; seed <= 150; seed++) play(seed, { strays: false, undos: false });
});

test('stray turns ask for Undo and the plan resumes; undo-redo keeps the plan', () => {
  for (let seed = 1000; seed <= 1150; seed++) play(seed);
});
