// Learn guidance contract (owned by the method/solver module).
//
// guide(state) -> Guidance
//   step        1..7 current lesson, 8 = solved
//   goal        { title, detail }   title <= 26 chars; detail one sentence <= 90 chars
//   stage       { id, title }       sub-goal inside the step, e.g. 'daisy' / 'Make the daisy.'
//   case        { id, name, spot } | null   the situation to recognise; spot = how to see it (<= 90 chars)
//   focus       { piece: { kind: 'edge'|'corner', id }, at: { kind, slot }, target: { kind, slot } } | null
//               id = piece identity (cubeState edgeNames/cornerNames index = its home slot);
//               at = where it is now; target = where this sequence puts it (slot indices)
//   front       'F'|'R'|'B'|'L'     state-frame face the player should look at for this sequence
//   algorithm   { id, name, moves: string[] (as seen with `front` facing you, e.g. ['R','U',"R'","U'"]),
//                 repeat: string|null ('Repeat until the corner is solved.') } | null
//   sequence    string[]            state-frame tokens to play now (setup turns, then the algorithm)
//   algorithmStart  index in sequence where the algorithm begins (== sequence.length if none)
//   hints       [find, where, which] short sentences for the hint ladder (<= 90 chars each)
//
// lessons: 7 entries { step, title, lines: [l1, l2], goal, algorithms: [{ id, name, moves, note }] }
// practiceState(step, random) -> state with steps < step solved and step unsolved (white on D)
// demoState(step, caseId) -> a typical state for the "Watch" stage of that step/case
//
// This is a PLACEHOLDER wrapping the old search solver; the method agent replaces it.
import { currentStep, nextMoves, steps } from './beginnerSolver.js';

export const lessons = steps.map((lines, i) => ({ step: i + 1, title: lines[0], lines, goal: lines[1], algorithms: [] }));

export function guide(state) {
  const step = currentStep(state);
  const sequence = step === 8 ? [] : nextMoves(state);
  const lines = steps[step - 1] ?? ['Solved.', ''];
  return { step, goal: { title: lines[0], detail: lines[1] }, stage: null, case: null, focus: null, front: 'F',
    algorithm: null, sequence, algorithmStart: sequence.length, hints: [] };
}
