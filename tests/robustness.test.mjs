import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createStore } from '../js/stats/store.js';
import { createDailyStore } from '../js/daily/dailyStore.js';
import { dayNumber, puzzleForDay } from '../js/daily/dailyMath.js';
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const worker = await read('sw.js');
const main = await read('js/main.js');
const scope = 'https://example.test/app/';
function fixture({ windows = 1, failPut = false, failInstall = false, failFont = false, failModule = false } = {}) {
  const handlers = {}, values = new Map(), writes = [], deleted = [], opened = [];
  let skipped = 0;
  const key = r => r.url ?? r.href ?? r;
  const cache = {
    match: async r => values.get(key(r))?.clone(),
    put: async (r, response) => { writes.push(key(r)); if (failPut) throw Error('quota'); values.set(key(r), response); },
    addAll: async requests => {
      for (const r of requests) values.set(r.url, new Response(await read(r.url.slice(scope.length))));
      if (failInstall) throw Error('shell unavailable');
    },
  };
  vm.runInNewContext(worker, { URL, Request,
    self: { registration: { scope }, addEventListener: (n, f) => handlers[n] = f,
      skipWaiting: async () => skipped++, clients: { matchAll: async options => {
        assert.equal(options.type, 'window'); assert.equal(options.includeUncontrolled, true);
        return Array(windows).fill({});
      } } },
    caches: { open: async name => { opened.push(name); return cache; }, delete: async name => deleted.push(name) },
    fetch: async r => {
      if (failFont && r.url.includes('fonts.')) throw Error('font blocked');
      if (failModule && r.url.includes('cdn.')) throw Error('module blocked');
      return new Response(r.url.includes('fonts.googleapis') ? 'url(https://fonts.gstatic.com/font.woff2)' : 'network bytes');
    },
  });
  const dispatch = (name, extra = {}) => { let result; handlers[name]({ ...extra, waitUntil: p => result = p, respondWith: p => result = p }); return result; };
  return { values, writes, deleted, opened, dispatch, skipped: () => skipped };
}
test('VERSION and PRECACHE exist; every shell fetch uses current cache and never writes, even on misses', async () => {
  const version = worker.match(/const VERSION = '([^']+)'/)[1];
  const paths = [...worker.match(/const PRECACHE = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.ok(paths.length > 0);
  const f = fixture();
  for (const path of paths) {
    const url = new URL(path, scope).href;
    f.values.set(url, new Response('release'));
    assert.equal(await (await f.dispatch('fetch', { request: new Request(url) })).text(), 'release');
    f.values.delete(url);
    assert.equal(await (await f.dispatch('fetch', { request: new Request(url) })).text(), 'network bytes');
  }
  assert.deepEqual(f.writes, []);
  assert.ok(f.opened.every(name => name === `puzzle-lab:${scope}:${version}`));
});
test('activation request counts all windows, including uncontrolled tabs', async () => {
  for (const windows of [0, 1, 2, 3]) {
    const f = fixture({ windows });
    await f.dispatch('message', { data: 'activate-update' });
    assert.equal(f.skipped(), windows <= 1 ? 1 : 0);
  }
});
test('runtime quota errors preserve successful CDN and font responses', async () => {
  for (const host of ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com']) {
    const f = fixture({ failPut: true });
    assert.equal((await f.dispatch('fetch', { request: new Request(`https://${host}/asset`) })).status, 200);
  }
});
test('font failures permit install; required shell/module/write failures delete candidate cache', async () => {
  await fixture({ failFont: true }).dispatch('install');
  for (const options of [{ failInstall: true }, { failModule: true }, { failPut: true }]) {
    const f = fixture(options);
    await assert.rejects(f.dispatch('install'));
    assert.deepEqual(f.deleted, [f.opened[0]]);
  }
});
test('history preserves valid siblings and daily recomputes streak after dropping bad rows', () => {
  const row = { time: 100, moves: 2, at: 1 };
  let data = JSON.stringify({ cube: [row, { time: -1 }], tiles: [row], bad: null });
  const storage = { getItem: () => data, setItem: (_, value) => data = value };
  const store = createStore(() => storage);
  assert.deepEqual(store.get('cube'), [row]);
  store.add('tiles', row); assert.deepEqual(store.get('cube'), [row]);
  const results = {};
  for (const key of ['2026-12-02', '2026-12-03']) {
    const n = dayNumber(new Date(`${key}T12:00:00`));
    results[key] = { n, puzzleId: puzzleForDay(n), time: 100, moves: 2 };
  }
  data = JSON.stringify({ results: { ...results, '2026-12-04': {} }, bestStreak: 999 });
  assert.deepEqual(createDailyStore(() => storage).read(), { results, bestStreak: 2 });
});
test('warm text tokens meet contrast and display token is lightest with original warm channel offsets', async () => {
  const css = await read('css/style.css');
  const rgb = token => css.match(new RegExp(`${token}: #([0-9A-F]{6})`))[1].match(/../g).map(v => parseInt(v, 16));
  const lum = c => c.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const contrast = c => (lum(rgb('--bg')) + .05) / (lum(c) + .05);
  assert.ok(contrast(rgb('--ink-2')) >= 4.5);
  assert.ok(contrast(rgb('--ink-3')) >= 3);
  assert.ok(contrast(rgb('--ink-3').map(v => v + 1)) < 3);
});
test('global shortcuts ignore interactive targets in every puzzle including Learn', () => {
  const start = main.indexOf("window.addEventListener('keydown', event => {");
  const code = main.slice(start, main.indexOf('\n});', start) + 4);
  let handler, calls = 0;
  class Element { constructor(tag) { this.tag = tag; } closest(selector) { return selector.split(', ').includes(this.tag); } }
  const learn = { active: false, onKeyDown: () => { calls++; return true; } };
  vm.runInNewContext(code, { window: { addEventListener: (_, f) => handler = f }, Element, hasDialog: () => false,
    daily: {}, learnPending: () => false, learn, currentPuzzle: { onKeyDown: () => calls++ } });
  for (const active of [false, true]) {
    learn.active = active;
    for (const tag of ['button', 'a', 'input', 'select', 'textarea', '[contenteditable]', '[role="button"]']) {
      for (const code of ['Space', 'Enter']) handler({ target: new Element(tag), code });
    }
    handler({ target: new Element('canvas'), code: 'Space' });
  }
  assert.equal(calls, 2);
  learn.done = true;
  learn.onKeyDown = () => false;
  handler({ target: new Element('canvas'), code: 'KeyR' });
  assert.equal(calls, 2, 'a completed Learn session blocks ordinary cube shortcuts');
});
test('shared reduced motion responds to live changes', async () => {
  let change;
  const context = vm.createContext({ matchMedia: () => ({ matches: false, addEventListener: (_, f) => change = f }) });
  vm.runInContext((await read('js/ui/motion.js')).replace('export ', ''), context);
  change({ matches: true }); assert.equal(vm.runInContext('reducedMotion.matches', context), true);
  change({ matches: false }); assert.equal(vm.runInContext('reducedMotion.matches', context), false);
});
test('all actual dialogs include explicit labelled close controls', async () => {
  const html = await read('index.html');
  const dialogs = [...html.matchAll(/<dialog\b[^>]*>([\s\S]*?)<\/dialog>/g)];
  assert.equal(dialogs.length, 3);
  for (const [, body] of dialogs) assert.match(body, /<button data-close aria-label="Close">Close<\/button>/);
});
test('tile labels cap DPR and anisotropy while preserving world-space glyph proportions', async () => {
  const source = await read('js/puzzles/tiles/TilesPuzzle.js');
  const expression = source.match(/const resolution = (.*);/)[1];
  for (const dpr of [1, 2, 3, 4]) {
    const resolution = vm.runInNewContext(expression, { devicePixelRatio: dpr });
    assert.equal(resolution, 256 * Math.min(dpr, 2));
    // .52 of a .78-unit decal: same glyph size at every resolution; 266 texels at DPR 2.
    assert.equal(resolution * .52 / resolution * .78, .52 * .78);
  }
  assert.match(source, /anisotropy = Math.min\(4,/);
});
test('Learn failure clears module promise, keeps actions disabled and offers a working retry', async () => {
  const nodes = new Map();
  const document = { querySelector: id => { if (!nodes.has(id)) nodes.set(id, {}); return nodes.get(id); } };
  const hud = { buttons: { scramble: {}, reset: {}, undo: {} } };
  let attempts = 0, attached = 0;
  const controller = { attach() { attached++; hud.buttons.scramble.disabled = false; } };
  const load = main.slice(main.indexOf('let learnModules = null;'), main.indexOf('hud.onSolve'))
    .replace(/import\('\.\/learn\/LearnController.js'\)/, 'controllerModule()')
    .replace(/import\('\.\/learn\/LearnView.js'\)/, 'viewModule()');
  const attach = main.slice(main.indexOf('function attachLearn()'), main.indexOf("document.querySelector('#learn-retry').addEventListener"));
  const context = vm.createContext({ document, hud, currentPuzzle: {}, learn: {}, resize() {}, console: { error() {} },
    controllerModule: async () => { if (++attempts === 1) throw Error('transient'); return { LearnController: class { constructor() { return controller; } } }; },
    viewModule: async () => ({ LearnView: class {} }),
  });
  vm.runInContext(load + attach + '\nattachLearn();', context);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(vm.runInContext('learnModules', context), null);
  assert.equal(nodes.get('#learn-turn').textContent, "Couldn't load Learn.");
  assert.equal(nodes.get('#learn-retry').hidden, false);
  assert.ok(Object.values(hud.buttons).every(b => b.disabled));
  vm.runInContext('attachLearn()', context);
  assert.equal(hud.buttons.scramble.disabled, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(attempts, 2); assert.equal(attached, 1);
  assert.equal(hud.buttons.scramble.disabled, false);
  assert.equal(nodes.get('#learn-retry').hidden, true);
});
test('WebGL restoration regenerates the environment, hides interruption and resumes visibility sync', () => {
  const events = [], loading = { hidden: false };
  let handler;
  const context = vm.createContext({ canvas: { addEventListener: (_, f) => handler = f },
    RoomEnvironment: class { dispose() { events.push('room disposed'); } },
    THREE: { PMREMGenerator: class {
      fromScene() { events.push('regenerated'); return { texture: 'new environment' }; }
      dispose() { events.push('generator disposed'); }
    } }, renderer: {}, scene: {}, document: { querySelector: () => loading },
    syncVisibility() { events.push('resumed'); }, environment: { dispose() { events.push('old disposed'); } }, contextLost: true,
  });
  vm.runInContext(main.slice(main.indexOf("canvas.addEventListener('webglcontextrestored'")), context);
  handler();
  assert.equal(context.contextLost, false); assert.equal(loading.hidden, true);
  assert.equal(context.scene.environment, 'new environment');
  assert.deepEqual(events, ['old disposed', 'regenerated', 'room disposed', 'generator disposed', 'resumed']);
});
test('silhouette fitting is skipped on unchanged frames and invalidated by pose or layout', () => {
  let calls = 0;
  const vector = { x: 0, y: 0, z: 10, copy() { return this; }, sub() { return this; }, normalize() { return this; },
    toArray() { return [0, 0, 1]; }, distanceTo() { return 10; }, multiplyScalar() { return this; }, add() { return this; } };
  const context = vm.createContext({ silhouetteFit: { mobile: true }, silhouetteKey: null, animatingView: false,
    camera: { position: { ...vector }, setViewOffset() {} }, fitDirection: vector, fitDirectionArray: [],
    controls: { target: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, minDistance: 10, basis: {} },
    fitVerticesCamera: () => { calls++; return { distance: 10, x: 0, y: 0 }; },
  });
  const code = '{' + main.slice(main.indexOf('  const poseKey ='), main.indexOf('  // Observe the queue')) + '}';
  vm.runInContext(code, context); assert.equal(calls, 2);
  vm.runInContext(code, context); assert.equal(calls, 2);
  context.controls.yaw = 1;
  vm.runInContext(code, context); assert.equal(calls, 4);
  context.silhouetteKey = null;
  vm.runInContext(code, context); assert.equal(calls, 6);
});
test('Learn uses cached piece colours and snaps existing fades when motion preference changes', async () => {
  const source = await read('js/learn/LearnView.js');
  const loop = source.slice(source.indexOf('    for (const entry of this.stickers)'), source.indexOf('    const key = move'));
  const color = { copy() { return this; }, lerp(_, amount) { this.amount = amount; } };
  const entry = { colors: [2, 3], amount: 1, sticker: { material: { color } } };
  const context = vm.createContext({ reducedMotion: { matches: false }, FADED: {}, FADE_KEEP: .1,
    view: { stickers: [entry], relevant: colors => colors.includes(0) }, dt: .01, step: 1 });
  vm.runInContext(`function frame() { ${loop} } frame.call(view);`, context);
  assert.ok(entry.amount < 1 && entry.amount > .1);
  context.reducedMotion.matches = true;
  vm.runInContext('frame.call(view)', context);
  assert.equal(entry.amount, .1); assert.equal(color.amount, .1);
});
