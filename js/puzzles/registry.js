import { CubePuzzle } from './cube/CubePuzzle.js';
import { PyramidPuzzle } from './pyramid/PyramidPuzzle.js';

const cubeLines = {
  2: ['Eight pieces.', 'No centers to lean on.'],
  3: ['Twenty-six pieces.', 'One way home.'],
  4: ['Fifty-six pieces.', 'No fixed center.'],
};
export const puzzles = [
  ...[2, 3, 4].map(size => ({
    id: `cube-${size}`, family: 'cube', navLabel: 'Cube', size,
    headline: { title: 'The Cube.', lines: cubeLines[size] },
    help: [
      { keys: 'U D L R F B', label: 'Turn faces' },
      { keys: 'Shift + key', label: 'Reverse' },
      { keys: 'M E S', label: 'Slices', when: descriptor => descriptor.size === 3 },
      { keys: 'X Y Z', label: 'Rotate cube' },
    ],
    create: ctx => new CubePuzzle(ctx, size),
  })),
  {
    id: 'pyramid', family: 'pyramid', navLabel: 'Pyramid',
    headline: { title: 'The Pyramid.', lines: ['Fourteen pieces.', 'Four sides to settle.'] },
    help: [
      { keys: 'U L R B', label: 'Turn corners' },
      { keys: '1 2 3 4', label: 'Turn tips' },
      { keys: 'Shift + key', label: 'Reverse' },
    ],
    create: ctx => new PyramidPuzzle(ctx),
  },
];
export const puzzleHash = descriptor => `#${descriptor.size ?? descriptor.id}`;
export const puzzleForHash = hash => puzzles.find(descriptor => puzzleHash(descriptor) === hash)
  ?? puzzles.find(descriptor => descriptor.id === 'cube-3');
