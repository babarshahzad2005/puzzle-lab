import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fitMobileCamera } from '../js/ui/viewMath.js';
let source = await readFile(new URL('../js/puzzles/registry.js', import.meta.url), 'utf8');
source = source.replace(/import \{ CubePuzzle \}[^;]+;/, 'class CubePuzzle {}');
source = source.replace(/import \{ PyramidPuzzle \}[^;]+;/, 'class PyramidPuzzle {}');
source = source.replace(/import \{ TilesPuzzle \}[^;]+;/, 'class TilesPuzzle {}');
const { puzzles, puzzleHash, puzzleForHash, dailyDescriptor } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('Daily route reuses each registry factory and puzzle-specific help', () => {
  assert.equal(puzzleForHash('#daily').id, 'daily');
  for (const base of puzzles) {
    const daily = dailyDescriptor(base.id);
    assert.equal(puzzleHash(daily), '#daily');
    assert.equal(daily.create, base.create);
    assert.equal(daily.dailyPuzzleId, base.id);
    assert.deepEqual(daily.help.at(-1), { keys: 'Restart', label: "Today's scramble again" });
  }
});

test('Tiles routes are distinct from cubes and the family alias defaults to four', () => {
  assert.equal(puzzleForHash('#tiles').id, 'tiles-4');
  for (const size of [3, 4, 5]) {
    const descriptor = puzzleForHash(`#tiles-${size}`);
    assert.equal(descriptor.id, `tiles-${size}`);
    assert.equal(puzzleHash(descriptor), `#tiles-${size}`);
  }
});

test('Mirror has its own hash and history label within the cube switcher', () => {
  const mirror = puzzleForHash('#mirror');
  assert.equal(mirror.id, 'mirror');
  assert.equal(mirror.family, 'cube');
  assert.equal(mirror.sizeLabel, 'Mirror');
  assert.equal(puzzleHash(mirror), '#mirror');
  assert.deepEqual(mirror.help, puzzleForHash('#3').help.map(({ when, ...row }) => row));
  assert.deepEqual(puzzles.filter(p => p.family === 'cube').map(p => p.id), ['cube-2', 'cube-3', 'cube-4', 'mirror']);
});

test('descriptor routing preserves cube hashes, adds Pyramid, and normalizes unknown hashes to #3', () => {
  for (const [hash, id] of [['#2', 'cube-2'], ['#3', 'cube-3'], ['#4', 'cube-4'], ['#pyramid', 'pyramid']]) {
    assert.equal(puzzleForHash(hash).id, id);
    assert.equal(puzzleHash(puzzleForHash(hash)), hash);
  }
  for (const hash of ['', '#5', '#unknown', '#Pyramid']) assert.equal(puzzleForHash(hash).id, 'cube-3');
  assert.equal(new Set(puzzles.map(item => item.id)).size, puzzles.length);
});
test('descriptors supply complete headlines, family navigation, factories and conditional help', () => {
  for (const descriptor of puzzles) {
    assert.ok(descriptor.navLabel); assert.equal(typeof descriptor.create, 'function');
    assert.ok(descriptor.headline.title); assert.equal(descriptor.headline.lines.length, 2);
    const help = descriptor.help.filter(row => !row.when || row.when(descriptor));
    help.forEach(row => { assert.ok(row.keys); assert.ok(row.label); });
    if (descriptor.family === 'cube') assert.equal(help.some(row => row.keys === 'M E S'), descriptor.size === 3);
    else if (descriptor.family === 'pyramid') {
      assert.equal(descriptor.size, undefined);
      assert.deepEqual(help.map(row => row.keys), ['U L R B', '1 2 3 4', 'Shift + key']);
    } else {
      assert.equal(descriptor.family, 'tiles');
      assert.ok([3, 4, 5].includes(descriptor.size));
      assert.deepEqual(help.map(row => row.keys), ['Click a tile', 'Drag a tile', 'Arrow keys']);
    }
  }
});
test('non-cube mobile fitting uses boundingRadius and clears width and available height at all angles', () => {
  for (const [width, height, freeHeight] of [[390, 844, 550], [375, 667, 380], [740, 400, 160]]) {
    const boundingRadius = 3 * Math.sqrt(6) / 4;
    const distance = fitMobileCamera({ width, height, freeHeight, boundingRadius, direction: [6, 5, 7] });
    const focal = height / (2 * Math.tan(Math.PI / 12));
    const diameter = 2 * focal * boundingRadius / Math.sqrt(distance ** 2 - boundingRadius ** 2);
    assert.ok(diameter <= width * .78 + 1e-9);
    assert.ok(diameter <= freeHeight + 1e-9);
    assert.equal(distance, fitMobileCamera({ width, height, freeHeight, boundingRadius, direction: [0, -1, 0] }));
  }
});
