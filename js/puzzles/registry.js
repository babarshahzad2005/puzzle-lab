import { CubePuzzle } from './cube/CubePuzzle.js';

export const puzzles = [
  { id: 'cube-3', name: 'Cube 3×3', description: 'Six colors. Endless possibilities.', create: ctx => new CubePuzzle(ctx) },
];
