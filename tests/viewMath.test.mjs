import test from 'node:test';
import assert from 'node:assert/strict';
import { fitMobileCamera, fitVerticesCamera, shadowOpacity } from '../js/ui/viewMath.js';
import { VERTICES, DEFAULT_VIEW } from '../js/puzzles/pyramid/pyramidMath.js';

test('pyramid silhouette fills mobile width or free height, including underside and pole views', () => {
  for (const [width, height, freeHeight] of [[390, 844, 550], [375, 667, 380], [740, 400, 160]]) {
    for (const direction of [DEFAULT_VIEW, [0, 1, 0], [0, -1, 0], [-3, -2, 7], [1, 0, 0]]) {
      const fit = fitVerticesCamera({ vertices: VERTICES, direction,
        focal: height / (2 * Math.tan(Math.PI / 12)), width: width * .78, height: freeHeight });
      assert.ok(fit.width <= width * .78 + 1e-8);
      assert.ok(fit.height <= freeHeight + 1e-8);
      assert.ok(Math.abs(fit.width - width * .78) < 1e-8 || Math.abs(fit.height - freeHeight) < 1e-8);
    }
  }
});

test('mobile cube fits 78% width for every size with vertical orbit clearance', () => {
  for (const size of [2, 3, 4]) for (const [width, height, freeHeight] of [[390, 844, 550], [375, 667, 380], [740, 400, 160]]) {
    const direction = [6, 5, 7];
    const distance = fitMobileCamera({ width, height, freeHeight, size, direction });
    const n = direction.map(v => v / Math.hypot(...direction));
    const focal = height / (2 * Math.tan(Math.PI / 12));
    let extent = 0;
    for (const x of [-size / 2, size / 2]) for (const y of [-size / 2, size / 2]) for (const z of [-size / 2, size / 2]) {
      const across = (x * n[2] - z * n[0]) / Math.hypot(n[0], n[2]);
      extent = Math.max(extent, Math.abs(focal * across / (distance - x * n[0] - y * n[1] - z * n[2])));
    }
    assert.ok(extent * 2 <= width * .78 + 1e-8);
    if (width === 390) assert.ok(extent * 2 > width * .77);
    const radius = Math.sqrt(3) * size / 2;
    assert.ok(2 * focal * radius / Math.sqrt(distance ** 2 - radius ** 2) <= freeHeight + 1e-8);
    assert.ok(Number.isFinite(fitMobileCamera({ width, height, freeHeight, size, direction: [0, -1, 0] })));
  }
});

test('shadow fades continuously and disappears at and below its plane', () => {
  assert.equal(shadowOpacity(2, 3, -1.5), 1);
  assert.equal(shadowOpacity(1.5, 3, -1.5), 1);
  assert.equal(shadowOpacity(0, 3, -1.5), .5);
  assert.equal(shadowOpacity(-1.5, 3, -1.5), 0);
  assert.equal(shadowOpacity(-3, 3, -1.5), 0);
});
