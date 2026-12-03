import { CubePuzzle } from './cube/CubePuzzle.js';
import { PyramidPuzzle } from './pyramid/PyramidPuzzle.js';
import { TilesPuzzle } from './tiles/TilesPuzzle.js';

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
    id: 'mirror', family: 'cube', navLabel: 'Cube', size: 3, sizeLabel: 'Mirror',
    headline: { title: 'The Mirror.', lines: ['Solved by shape.', 'No colours to help.'] },
    help: [
      { keys: 'U D L R F B', label: 'Turn faces' },
      { keys: 'Shift + key', label: 'Reverse' },
      { keys: 'M E S', label: 'Slices' },
      { keys: 'X Y Z', label: 'Rotate cube' },
    ],
    create: ctx => new CubePuzzle(ctx, 3, { finish: 'mirror' }),
  },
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
  ...[3, 4, 5].map(size => ({
    id: `tiles-${size}`, family: 'tiles', navLabel: 'Tiles', size,
    headline: { title: 'The Tiles.', lines: [{ 3: 'Eight tiles.', 4: 'Fifteen tiles.', 5: 'Twenty-four tiles.' }[size], 'One empty square.'] },
    help: [
      { keys: 'Click a tile', label: 'Slide it' },
      { keys: 'Drag a tile', label: 'Slide it' },
      { keys: 'Arrow keys', label: 'Slide into the gap' },
    ],
    create: ctx => new TilesPuzzle(ctx, size),
  })),
];
export function dailyDescriptor(puzzleId = 'cube-3') {
  const base = puzzles.find(item => item.id === puzzleId);
  return { ...base, id: 'daily', dailyPuzzleId: base.id,
    help: [...base.help, { keys: 'Restart', label: "Today's scramble again" }] };
}
export function learnDescriptor() {
  const base = puzzles.find(item => item.id === 'cube-3');
  return { ...base, id: 'learn', navLabel: 'Learn',
    headline: { title: 'Step 1 of 7.', lines: ['The white cross.', 'Edges match the centres.'] },
    help: [{ keys: 'Show me / Space', label: 'Make the next turn' },
      { keys: 'Drag a face', label: 'Turn it yourself' }, ...base.help] };
}
export const puzzleHash = descriptor => ['daily', 'learn', 'mirror'].includes(descriptor.id) ? `#${descriptor.id}` : `#${descriptor.family === 'cube' ? descriptor.size : descriptor.id}`;
export const puzzleForHash = hash => hash === '#learn' ? learnDescriptor() : hash === '#daily' ? dailyDescriptor() : puzzles.find(descriptor => puzzleHash(descriptor) === (hash === '#tiles' ? '#tiles-4' : hash))
  ?? puzzles.find(descriptor => descriptor.id === 'cube-3');
