// Exercise the real puzzle onPointerMove methods with world-space plane hits.
// This verifies sign/axis selection, not browser picking or WebGL rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { axisAngle, rotateVector } from '../js/ui/freeViewMath.js';
import { CELLS, AXES } from '../js/puzzles/pyramid/pyramidMath.js';

class Vector3 {
  constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); }
  toArray() { return [this.x, this.y, this.z]; }
  clone() { return new Vector3(...this.toArray()); }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  dot(v) { return this.x*v.x + this.y*v.y + this.z*v.z; }
  crossVectors(a, b) { this.x = a.y*b.z-a.z*b.y; this.y = a.z*b.x-a.x*b.z; this.z = a.x*b.y-a.y*b.x; return this; }
}
globalThis.__freeViewTestVector = Vector3;
async function puzzleClass(family, name) {
  let source = await readFile(new URL(`../js/puzzles/${family}/${name}.js`, import.meta.url), 'utf8');
  source = source.replace(/import \* as THREE[^;]+;/, 'const THREE = { Vector3: globalThis.__freeViewTestVector };');
  source = source.replace(/import \{ (RoundedBoxGeometry|ConvexGeometry) \}[^;]+;/, '');
  source = source.replace("'../Puzzle.js'", JSON.stringify(new URL('../js/puzzles/Puzzle.js', import.meta.url).href));
  source = source.replace(`'./${family}Math.js'`, JSON.stringify(new URL(`../js/puzzles/${family}/${family}Math.js`, import.meta.url).href));
  return (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`))[name];
}
const Cube = await puzzleClass('cube', 'CubePuzzle'), Pyramid = await puzzleClass('pyramid', 'PyramidPuzzle');
delete globalThis.__freeViewTestVector;
const vector = a => new Vector3(...a);
const hit = (point, delta) => ({ ray: { intersectPlane: () => vector(point.map((v, i) => v+delta[i])) } });
test('actual cube face-drag tangent follows screen-right upside-down and at quarter roll', () => {
  for (const roll of [0, Math.PI/2, Math.PI, -Math.PI/2]) for (const sign of [-1, 1]) {
    const right = rotateVector([1, 0, 0], axisAngle([0, 0, 1], roll));
    const cube = Object.create(Cube.prototype);
    Object.assign(cube, { size: 3, pivot: { rotation: {} }, attachLayer: () => [], sampleDrag() {},
      drag: { pointerId: 1, startX: 0, startY: 0, point: vector([0, 0, 1.5]), normal: vector([0, 0, 1]), cubie: { position: vector([0, 0, 1]) } } });
    cube.onPointerMove({ pointerId: 1, clientX: sign*20, clientY: 0 }, hit([0, 0, 1.5], right.map(v => v*sign*.1)));
    assert.ok(cube.drag.angle * cube.drag.directionVector.dot(vector(right)) * sign > 0);
  }
});
test('actual Pyramid face-drag tangent follows the pointer on every sticker in rolled and upside-down views', () => {
  for (const cell of CELLS) for (const sticker of cell.stickers) {
    const point = [0, 1, 2].map(i => sticker.vertices.reduce((sum, v) => sum+v[i]/3, 0));
    const normal = vector(sticker.normal);
    const reference = Math.abs(normal.y) < .9 ? vector([0, 1, 0]) : vector([1, 0, 0]);
    const base = new Vector3().crossVectors(reference, normal).toArray();
    const length = Math.hypot(...base);
    for (const roll of [.37, Math.PI/2, Math.PI, -Math.PI/2]) for (const sign of [-1, 1]) {
      const right = rotateVector(base.map(v => v/length), axisAngle(sticker.normal, roll));
      const puzzle = Object.create(Pyramid.prototype);
      Object.assign(puzzle, { group: { worldToLocal: p => p }, attachLayer: () => [], setPivotAngle() {}, sampleDrag() {},
        drag: { pointerId: 1, startX: 0, startY: 0, localPoint: vector(point), face: sticker.face, cubie: { position: vector(cell.centroid) } } });
      puzzle.onPointerMove({ pointerId: 1, clientX: sign*20, clientY: 0 }, hit(point, right.map(v => v*sign*.1)));
      const tangent = new Vector3().crossVectors(vector(AXES[puzzle.drag.axis]), vector(point));
      const projected = tangent.dot(vector(right));
      if (Math.abs(projected) < 1e-10) assert.ok(Math.abs(puzzle.drag.angle) < 1e-10); // Drag perpendicular to the only legal tip tangent.
      else assert.ok(puzzle.drag.angle * projected * sign > 0);
    }
  }
});
