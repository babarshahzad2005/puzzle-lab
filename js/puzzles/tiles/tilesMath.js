// Boards are reading-order arrays; zero is the gap. All operations are immutable.
export function createState(size) {
  if (![3, 4, 5].includes(size)) throw new RangeError('Tiles size must be 3, 4 or 5');
  return Array.from({ length: size * size }, (_, i) => (i + 1) % (size * size));
}
export const indexToCell = (index, size) => [Math.floor(index / size), index % size];
export const cellToIndex = (row, col, size) => row * size + col;
export function slidableTiles(gap, size) {
  const [row, col] = indexToCell(gap, size);
  return Array.from({ length: size * size }, (_, i) => i)
    .filter(i => i !== gap && (Math.floor(i / size) === row || i % size === col));
}
export function slide(state, tileIndex) {
  const size = Math.sqrt(state.length), gap = state.indexOf(0), next = [...state], moved = [];
  if (!slidableTiles(gap, size).includes(tileIndex)) return { state: next, moved };
  const step = Math.floor(gap / size) === Math.floor(tileIndex / size)
    ? Math.sign(tileIndex - gap) : Math.sign(tileIndex - gap) * size;
  for (let to = gap; to !== tileIndex; to += step) {
    const from = to + step;
    moved.push({ tile: state[from], from, to });
    next[to] = state[from];
  }
  next[tileIndex] = 0;
  return { state: next, moved };
}
export const isSolved = state => state.every((tile, i) => tile === (i + 1) % state.length);
export function isSolvable(state) {
  const size = Math.sqrt(state.length);
  if (![3, 4, 5].includes(size) || new Set(state).size !== state.length ||
    !state.every(tile => Number.isInteger(tile) && tile >= 0 && tile < state.length)) return false;
  let inversions = 0;
  for (let i = 0; i < state.length; i++) for (let j = i + 1; j < state.length; j++)
    if (state[i] && state[j] && state[i] > state[j]) inversions++;
  const blankRowFromBottom = size - Math.floor(state.indexOf(0) / size);
  return size % 2 ? inversions % 2 === 0 : (inversions + blankRowFromBottom) % 2 === 1;
}
export function arrowTileIndex(state, key) {
  const size = Math.sqrt(state.length), [row, col] = indexToCell(state.indexOf(0), size);
  const delta = { ArrowRight: [0, -1], ArrowLeft: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[key];
  if (!delta) return -1;
  const r = row + delta[0], c = col + delta[1];
  return r < 0 || r >= size || c < 0 || c >= size ? -1 : cellToIndex(r, c, size);
}
export function scramble(size, rng = Math.random) {
  let state = createState(size), previous = -1;
  const steps = { 3: 60, 4: 150, 5: 250 }[size];
  for (let i = 0; i < steps || isSolved(state); i++) {
    const gap = state.indexOf(0);
    const choices = ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown']
      .map(key => arrowTileIndex(state, key)).filter(index => index >= 0 && index !== previous);
    state = slide(state, choices[Math.floor(rng() * choices.length)]).state;
    previous = gap;
  }
  if (!isSolvable(state)) throw new Error('Scramble parity failed');
  return state;
}
// Velocity is cells/ms, measured over the same 80ms window as twisty gestures.
export const commitDrag = (amount, velocity = 0) => amount >= .5 || (amount >= .2 - 1e-9 && velocity > .002);
