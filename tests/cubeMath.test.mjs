import test from 'node:test';
import assert from 'node:assert/strict';
import { layerToCoordinate, coordinateToLayer, snapCoordinate, generateScramble, angleToQuarterTurns, dragToAngle, quarterTurnDistance } from '../js/puzzles/cube/cubeMath.js';

for (const size of [2, 3, 4]) {
  test(`${size}: coordinate/index round trips and lattice snapping`, () => {
    for (let index = 0; index < size; index++) {
      const coordinate = index - (size - 1) / 2;
      assert.equal(layerToCoordinate(index, size), coordinate);
      assert.equal(coordinateToLayer(coordinate, size), index);
      for (const noise of [-1e-8, 0, 1e-8]) assert.equal(snapCoordinate(coordinate + noise, size), coordinate);
    }
  });
  test(`${size}: seeded scramble length, legal layers, no adjacent axis/layer repeats`, () => {
    const seeded = seed => () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32);
    assert.deepEqual(generateScramble(size, seeded(42)), generateScramble(size, seeded(42)));
    for (let seed = 0; seed < 100; seed++) {
      const moves = generateScramble(size, seeded(seed));
      assert.equal(moves.length, { 2: 11, 3: 25, 4: 40 }[size]);
      moves.forEach((move, index) => {
        assert.ok(['x', 'y', 'z'].includes(move.axis));
        assert.ok(Number.isInteger(move.layer) && move.layer >= 0 && move.layer < size);
        assert.ok([-1, 1].includes(move.direction));
        assert.equal(move.turns, 1);
        if (size !== 4) assert.ok([0, size - 1].includes(move.layer));
        if (index) assert.ok(move.axis !== moves[index - 1].axis || move.layer !== moves[index - 1].layer);
      });
      if (size === 4) assert.ok(moves.some(move => [1, 2].includes(move.layer)));
    }
  });
}

test('4x4 includes inner turns even for a constant RNG', () => {
  assert.ok(generateScramble(4, () => 0).some(move => move.layer === 1 || move.layer === 2));
});
test('rounding is symmetric, clamps to half turns, and normalizes zero', () => {
  const q = Math.PI / 2;
  for (const sign of [-1, 1]) {
    for (const [angle, expected] of [[.19, 0], [.49, 0], [.5, 1], [1.49, 1], [1.5, 2], [3, 2]]) {
      assert.equal(angleToQuarterTurns(sign * angle * q), expected ? sign * expected : 0);
    }
  }
});
test('flick requires speed and 20% displacement in its direction', () => {
  const q = Math.PI / 2;
  for (const sign of [-1, 1]) {
    assert.equal(angleToQuarterTurns(sign * .19 * q, sign * .01), 0);
    assert.equal(angleToQuarterTurns(sign * .2 * q, sign * .01), sign);
    assert.equal(angleToQuarterTurns(sign * .3 * q, sign * .002), 0);
    assert.equal(angleToQuarterTurns(sign * .3 * q, -sign * .01), 0);
    assert.equal(angleToQuarterTurns(sign * 1.2 * q, sign * .01), sign); // flick never forces a half turn
  }
});

test('drag sensitivity is the same at every size: dragging across a whole face is one quarter turn', () => {
  for (const size of [2, 3, 4]) {
    assert.equal(dragToAngle(quarterTurnDistance(size), size), Math.PI / 2);
    // Whole face height (N units), released slowly or flicked: exactly one quarter.
    assert.equal(angleToQuarterTurns(dragToAngle(size, size), 0), 1);
    assert.equal(angleToQuarterTurns(dragToAngle(size, size), .05), 1);
    // Two thirds of a face, flicked: one quarter (not two).
    assert.equal(angleToQuarterTurns(dragToAngle(size * 2 / 3, size), .05), 1);
  }
  assert.equal(dragToAngle(100, 3), Math.PI);
  assert.equal(dragToAngle(-100, 4), -Math.PI);
});

test('flicks complete a first quarter turn only; half turns need a deliberate drag', () => {
  const q = Math.PI / 2;
  assert.equal(angleToQuarterTurns(.25 * q, .05), 1);
  assert.equal(angleToQuarterTurns(-.25 * q, -.05), -1);
  assert.equal(angleToQuarterTurns(1.3 * q, .05), 1);
  assert.equal(angleToQuarterTurns(1.6 * q, 0), 2);
});
