import { CubePuzzle } from './cube/CubePuzzle.js';

export const puzzles = [2, 3, 4].map(size => ({
  id: `cube-${size}`, size, name: `Cube ${size}\u00d7${size}`,
  description: 'Six colors. Endless possibilities.',
  create: ctx => new CubePuzzle(ctx, size),
}));
