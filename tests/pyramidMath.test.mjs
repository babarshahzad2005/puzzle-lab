import test from 'node:test';
import assert from 'node:assert/strict';
import { CELLS, VERTICES, AXES, FACE_NORMALS, ROTATIONS, TURN, TURN_DISTANCE,
  dot, add, scale, cross, rotate, nearestRotation, multiplyQuaternion, INNER_SCALE, DEFAULT_VIEW, layerThreshold,
  layerMembers, inLayer, createState, applyTurn, generateScramble,
  dragToAngle, angleToTurns, chooseDragAxis } from '../js/puzzles/pyramid/pyramidMath.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const vectorNear = (a, b) => a.forEach((v, i) => near(v, b[i]));

test('inner lattice is behind stickers and rotating fillers never cross the stationary cut plane', () => {
  for (const cell of CELLS) for (const face of cell.stickers) {
    const outer = add(cell.centroid, scale(add(face.vertices[0], scale(cell.centroid, -1)), .94));
    assert.ok(dot(scale(face.vertices[0], INNER_SCALE), face.normal) < dot(outer, face.normal));
  }
  for (let axis = 0; axis < 4; axis++) for (const layer of ['tip', 'block']) {
    const plane = layerThreshold(axis, layer) * INNER_SCALE;
    for (const cell of CELLS) for (const vertex of cell.vertices) {
      const selected = inLayer(cell.centroid, axis, layer);
      for (let step = 0; step <= 24; step++) {
        const a = step * TURN / 24;
        const q = [...scale(AXES[axis], Math.sin(a / 2)), Math.cos(a / 2)];
        const p = selected ? rotate(scale(vertex, INNER_SCALE), q) : scale(vertex, INNER_SCALE);
        assert.ok(selected ? dot(p, AXES[axis]) >= plane - 1e-9 : dot(p, AXES[axis]) <= plane + 1e-9);
      }
    }
  }
  near(Math.atan2(DEFAULT_VIEW[1], Math.hypot(DEFAULT_VIEW[0], DEFAULT_VIEW[2])) * 180 / Math.PI, 20);
});
const seeded = seed => () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32);
function sameState(a, b) {
  a.forEach((piece, i) => {
    vectorNear(piece.position, b[i].position);
    near(Math.abs(dot(piece.quaternion, b[i].quaternion)), 1);
  });
}

test('Pyramid lattice: regular centered edge-three tetrahedron; 4 tips, 6 edges, 4 axials, hidden core', () => {
  vectorNear(VERTICES.reduce(add, [0, 0, 0]), [0, 0, 0]);
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) near(Math.hypot(...add(VERTICES[i], scale(VERTICES[j], -1))), 3);
  for (let i = 1; i < 4; i++) near(VERTICES[i][1], VERTICES[1][1]);
  // Default camera sees two side faces, with L/R on their named screen sides.
  assert.equal(FACE_NORMALS.filter(normal => dot(normal, [6, 5, 7]) > 0).length, 2);
  assert.ok(dot(VERTICES[1], [7, 0, -6]) < 0);
  assert.ok(dot(VERTICES[2], [7, 0, -6]) > 0);
  assert.deepEqual(['tip', 'edge', 'axial', 'core'].map(kind => CELLS.filter(cell => cell.kind === kind).length), [4, 6, 4, 1]);
  for (const cell of CELLS) {
    assert.equal(cell.vertices.length, cell.kind === 'axial' ? 6 : 4);
    assert.equal(cell.stickers.length, { tip: 3, edge: 2, axial: 3, core: 0 }[cell.kind]);
  }
  const stickers = CELLS.flatMap(cell => cell.stickers);
  assert.equal(stickers.length, 36);
  for (let face = 0; face < 4; face++) {
    assert.equal(stickers.filter(sticker => sticker.face === face).length, 9);
    assert.equal(CELLS.filter(cell => cell.kind === 'axial').flatMap(cell => cell.stickers).filter(s => s.face === face).length, 3);
    for (const sticker of stickers.filter(s => s.face === face)) {
      for (const point of sticker.vertices) near(dot(point, FACE_NORMALS[face]), Math.sqrt(6) / 4);
      for (let i = 0; i < 3; i++) near(Math.hypot(...add(sticker.vertices[i], scale(sticker.vertices[(i + 1) % 3], -1))), 1);
    }
  }
});

test('Pyramid projection layers contain one tip or a tip, axial and three edges', () => {
  for (let axis = 0; axis < 4; axis++) {
    assert.deepEqual(layerMembers(CELLS, axis, 'tip').map(cell => cell.kind), ['tip']);
    assert.deepEqual(layerMembers(CELLS, axis, 'block').map(cell => cell.kind).sort(), ['axial', 'edge', 'edge', 'edge', 'tip']);
  }
});

test('tetrahedral group has exactly 12 distinct closed rotations, permutes vertices, snaps either quaternion sign', () => {
  assert.equal(ROTATIONS.length, 12);
  ROTATIONS.forEach((q, i) => {
    near(Math.hypot(...q), 1);
    ROTATIONS.slice(i + 1).forEach(other => assert.ok(Math.abs(dot(q, other)) < 1 - 1e-9));
    for (const vertex of VERTICES) assert.ok(VERTICES.some(v => Math.hypot(...add(rotate(vertex, q), scale(v, -1))) < 1e-9));
    for (const sign of [-1, 1]) near(Math.abs(dot(q, nearestRotation(q.map((v, j) => sign * v + (j + 1) * 1e-6)))), 1);
    for (const other of ROTATIONS) near(Math.abs(dot(multiplyQuaternion(q, other), nearestRotation(multiplyQuaternion(q, other)))), 1);
  });
});

test('each layer has order three and inverse turns restore every position and orientation', () => {
  const initial = createState();
  for (let axis = 0; axis < 4; axis++) for (const layer of ['tip', 'block']) {
    const move = { axis, layer, direction: 1 };
    const once = applyTurn(initial, move);
    assert.ok(once.some((piece, i) => Math.abs(dot(piece.quaternion, initial[i].quaternion)) < .99));
    sameState(applyTurn(applyTurn(once, move), move), initial);
    sameState(applyTurn(once, { ...move, direction: -1 }), initial);
  }
});

test('mixed scrambles retain legal layers, sticker face counts, and undo exactly over 100 seeds', () => {
  for (let seed = 0; seed < 100; seed++) {
    const initial = createState(), moves = generateScramble(seeded(seed));
    let state = initial;
    for (const move of moves) {
      state = applyTurn(state, move);
      for (let axis = 0; axis < 4; axis++) {
        assert.equal(layerMembers(state, axis, 'tip').length, 1);
        assert.equal(layerMembers(state, axis, 'block').length, 5);
      }
      const counts = [0, 0, 0, 0];
      state.forEach(piece => CELLS[piece.id].stickers.forEach(sticker => {
        const normal = rotate(sticker.normal, piece.quaternion);
        const face = FACE_NORMALS.findIndex(candidate => dot(normal, candidate) > 1 - 1e-9);
        assert.ok(face >= 0);
        counts[face]++;
      }));
      assert.deepEqual(counts, [9, 9, 9, 9]);
    }
    for (const move of moves.toReversed()) state = applyTurn(state, { ...move, direction: -move.direction });
    sameState(state, initial);
  }
});

test('seedable scramble: 11 nonrepeating block axes then four independent tip choices, including constant RNG', () => {
  assert.deepEqual(generateScramble(seeded(42)), generateScramble(seeded(42)));
  for (const rng of [seeded(123), () => 0, () => .5, () => .9999]) {
    const moves = generateScramble(rng);
    assert.equal(moves.length, 15);
    moves.slice(0, 11).forEach((move, i) => {
      assert.equal(move.layer, 'block'); assert.equal(move.turns, 1);
      assert.ok([-1, 1].includes(move.direction));
      if (i) assert.notEqual(move.axis, moves[i - 1].axis);
    });
    moves.slice(11).forEach((move, axis) => {
      assert.equal(move.axis, axis); assert.equal(move.layer, 'tip');
      assert.ok([-1, 0, 1].includes(move.direction));
      assert.equal(move.turns, Math.abs(move.direction));
    });
  }
});

test('Pyramid drag calibration, symmetric rounding, clamp and first-turn flick threshold', () => {
  near(TURN_DISTANCE, 2);
  near(dragToAngle(TURN_DISTANCE), TURN);
  for (const sign of [-1, 1]) {
    assert.equal(angleToTurns(dragToAngle(sign)), sign);
    near(dragToAngle(sign * 100), sign * 2 * TURN);
    for (const [amount, turns] of [[.19, 0], [.49, 0], [.5, 1], [1.49, 1], [1.5, 2]])
      assert.equal(angleToTurns(sign * amount * TURN), turns ? sign * turns : 0);
    assert.equal(angleToTurns(sign * .19 * TURN, sign * .01), 0);
    assert.equal(angleToTurns(sign * .2 * TURN, sign * .01), sign);
    assert.equal(angleToTurns(sign * .3 * TURN, sign * .003), 0);
    assert.equal(angleToTurns(sign * .3 * TURN, -sign * .01), 0);
    assert.equal(angleToTurns(sign * 1.2 * TURN, sign * .01), sign);
  }
});

test('drag axis choice stays on the hit face, selects containing layers and respects tangent direction', () => {
  for (const cell of CELLS) for (const sticker of cell.stickers) {
    const point = scale(sticker.vertices.reduce(add, [0, 0, 0]), 1 / 3);
    for (let axis = 0; axis < 4; axis++) {
      if (axis === sticker.face || !inLayer(cell.centroid, axis, 'block')) continue;
      const tangent = cross(AXES[axis], point);
      const delta = add(tangent, scale(sticker.normal, -dot(tangent, sticker.normal)));
      const choice = chooseDragAxis(sticker.face, point, delta, cell.centroid);
      assert.ok(choice);
      assert.notEqual(choice.axis, sticker.face);
      assert.ok(inLayer(cell.centroid, choice.axis, choice.layer));
      assert.equal(choice.layer, cell.kind === 'tip' ? 'tip' : 'block');
      assert.ok(Math.abs(dot(choice.direction, delta)) > 0);
    }
  }
});
