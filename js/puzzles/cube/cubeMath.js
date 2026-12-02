export const layerToCoordinate = (index, size) => index - (size - 1) / 2;
export const coordinateToLayer = (coordinate, size) => Math.round(coordinate + (size - 1) / 2);
export const snapCoordinate = (coordinate, size) => layerToCoordinate(coordinateToLayer(coordinate, size), size);

// Drag distance (world units) that equals one quarter turn: three quarters of
// the face, scaled with N, so dragging a sticker across the whole face reads as
// one quarter turn on every size.
export const quarterTurnDistance = size => .75 * size;
export const dragToAngle = (distance, size) =>
  Math.max(-Math.PI, Math.min(Math.PI, distance * (Math.PI / 2) / quarterTurnDistance(size)));

// Velocity is signed quarter turns per millisecond along the locked direction.
// A flick only completes a FIRST quarter turn that is >= 20% underway; half
// turns always need a deliberate drag past 1.5 quarters.
export function angleToQuarterTurns(angle, velocity = 0) {
  const quarters = Math.max(-2, Math.min(2, angle / (Math.PI / 2)));
  const sign = Math.sign(quarters);
  const magnitude = Math.abs(quarters);
  const flick = Math.abs(velocity) > .002 && Math.sign(velocity) === sign && magnitude >= .2 - 1e-9 && magnitude < 1;
  const turns = sign * (flick ? 1 : Math.round(magnitude));
  return Math.max(-2, Math.min(2, turns)) || 0;
}

export function generateScramble(size, rng = Math.random) {
  const length = { 2: 11, 3: 25, 4: 40 }[size];
  if (!length) throw new RangeError('Cube size must be 2, 3 or 4');
  const layers = size === 4 ? [0, 1, 2, 3] : [0, size - 1];
  const choices = ['x', 'y', 'z'].flatMap(axis => layers.map(layer => ({ axis, layer })));
  const moves = [];
  for (let i = 0; i < length; i++) {
    const previous = moves.at(-1);
    let candidates = choices.filter(move => move.axis !== previous?.axis || move.layer !== previous?.layer);
    // Guarantee an inner turn, even with a constant seeded RNG.
    if (size === 4 && i === length - 1 && !moves.some(move => move.layer === 1 || move.layer === 2)) {
      candidates = candidates.filter(move => move.layer === 1 || move.layer === 2);
    }
    moves.push({ ...candidates[Math.floor(rng() * candidates.length)], direction: rng() < .5 ? -1 : 1, turns: 1 });
  }
  return moves;
}
