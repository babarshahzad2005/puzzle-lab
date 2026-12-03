import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import vm from 'node:vm';
import { touchCommit } from '../js/ui/haptics.js';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const worker = await read('sw.js');
const VERSION = worker.match(/const VERSION = '([^']+)'/)[1];
test('service worker version is bumped for Learn', () => assert.ok(Number(VERSION.slice(1)) >= 6));
const precache = JSON.parse(worker.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1].replaceAll("'", '"').replace(/,\s*]/, ']'));
const manifest = JSON.parse(await read('manifest.webmanifest'));

test('haptics are touch-only, reduced-motion aware and optional', () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalMedia = globalThis.matchMedia;
  const pulses = [];
  let reduced = false;
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { vibrate: ms => pulses.push(ms) } });
    globalThis.matchMedia = () => ({ matches: reduced });
    for (const type of ['mouse', 'pen', undefined, 'touch']) touchCommit(type);
    assert.deepEqual(pulses, [8]);
    reduced = true; touchCommit('touch'); assert.deepEqual(pulses, [8]);
    reduced = false;
    delete navigator.vibrate;
    assert.doesNotThrow(() => touchCommit('touch'));
    navigator.vibrate = () => { throw new Error('Not supported'); };
    assert.doesNotThrow(() => touchCommit('touch'));
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
    if (originalMedia) globalThis.matchMedia = originalMedia;
    else delete globalThis.matchMedia;
  }
});

test('visibility pause resets animation delta and refreshes HUD before resuming, never after context loss', async () => {
  const source = await read('js/main.js');
  const sync = source.slice(source.indexOf('function syncVisibility()'), source.indexOf("document.addEventListener('visibilitychange'"));
  let time = 100;
  const events = [];
  const context = vm.createContext({ document: { hidden: true }, performance: { now: () => time },
    renderer: { setAnimationLoop: loop => events.push(loop ? 'loop' : 'stop') },
    clock: { start: () => events.push('clock') }, hud: { update: () => events.push('hud') } });
  vm.runInContext(`let hiddenAt = null, introStart = 50, lastInteraction = 20, contextLost = false;
    function renderFrame() {}\n${sync}\nsyncVisibility();`, context);
  time = 60100;
  context.document.hidden = false;
  vm.runInContext('syncVisibility()', context);
  assert.deepEqual(events, ['stop', 'clock', 'hud', 'loop']);
  assert.equal(vm.runInContext('introStart', context), 60050);
  assert.equal(vm.runInContext('lastInteraction', context), 60020);
  vm.runInContext('contextLost = true; syncVisibility()', context);
  assert.equal(events.length, 4);
});

test('manifest has install fields and only relative app/icon paths', () => {
  assert.equal(manifest.name, 'Puzzle Lab');
  assert.equal(manifest.short_name, 'Puzzle Lab');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'any');
  assert.equal(manifest.background_color, '#ECEAE6');
  assert.equal(manifest.theme_color, '#ECEAE6');
  for (const icon of manifest.icons) assert.match(icon.src, /^\.\//);
  assert.ok(manifest.icons.some(icon => icon.sizes === '192x192'));
  assert.ok(manifest.icons.some(icon => icon.sizes === '512x512' && icon.purpose === 'maskable'));
});

test('every precache path exists, stays relative, and covers all local modules/imports', async () => {
  for (const path of precache) {
    assert.match(path, /^\.\//);
    assert.ok(!path.includes('..'));
    assert.ok((await stat(new URL(path, root))).isFile(), path);
  }
  async function modules(directory) {
    const entries = await readdir(new URL(directory, root), { withFileTypes: true });
    return (await Promise.all(entries.map(entry => entry.isDirectory() ? modules(`${directory}/${entry.name}`)
      : [`${directory}/${entry.name}`]))).flat().filter(path => path.endsWith('.js'));
  }
  for (const path of ['index.html', ...await modules('js')]) {
    assert.ok(precache.includes(`./${path}`), path);
    const source = await read(path);
    for (const [, specifier] of source.matchAll(/(?:from\s*|import\s*\(?\s*)['"]([^'"]+)['"]/g)) {
      if (!specifier.startsWith('.')) continue;
      const resolved = new URL(specifier, new URL(path, root));
      assert.ok(precache.some(item => new URL(item, root).href === resolved.href), `${path}: ${specifier}`);
    }
  }
  const html = await read('index.html');
  for (const [, path] of html.matchAll(/(?:href|src)="((?:\.\/)?(?:css|icons)\/[^"?]+|\.\/manifest.webmanifest)"/g)) {
    assert.ok(precache.includes(path.startsWith('./') ? path : `./${path}`), path);
  }
});

test('PNG headers match every declared icon size, including Apple and favicon', async () => {
  const icons = [...manifest.icons, { src: './icons/apple-touch-icon.png', sizes: '180x180' },
    { src: './icons/favicon-32.png', sizes: '32x32' }];
  for (const icon of icons) {
    const png = await readFile(new URL(icon.src, root));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
    assert.ok(precache.includes(icon.src));
  }
});

function workerFixture({ offline = false } = {}) {
  const handlers = {}, values = new Map(), calls = [], removed = [];
  const key = request => typeof request === 'string' ? request : request.href ?? request.url;
  const cache = { match: async request => values.get(key(request))?.clone(),
    put: async (request, response) => { values.set(key(request), response); } };
  const scope = 'https://example.test/puzzle-lab/';
  const self = { registration: { scope }, clients: { claim: async () => calls.push('claim'),
    matchAll: async () => [{ id: 'open-page' }] },
    addEventListener: (name, handler) => { handlers[name] = handler; } };
  // Each release cache is separate; `values` is the current release.
  const named = new Map();
  const cacheFor = name => {
    if (name === `puzzle-lab:${scope}:${VERSION}`) return cache;
    if (!named.has(name)) { const m = new Map(); named.set(name, { values: m, match: async r => m.get(key(r))?.clone(), put: async (r, res) => { m.set(key(r), res); },
      keys: async () => [...m.keys()].map(url => ({ url })), delete: async r => m.delete(key(r)) }); }
    return named.get(name);
  };
  const caches = { open: async name => cacheFor(name), keys: async () => [
    `puzzle-lab:${scope}:older`, `puzzle-lab:${scope}:old`, `puzzle-lab:${scope}:${VERSION}`, 'other-app'],
    delete: async name => removed.push(name) };
  vm.runInNewContext(worker, { self, caches, URL, Request, fetch: async request => {
    calls.push(key(request));
    if (offline) throw new TypeError('Network unavailable');
    return new Response('fresh');
  } });
  async function fetchEvent(url, options = {}) {
    let response;
    const pending = [];
    const request = new Request(url, { method: options.method ?? 'GET' });
    if (options.mode) Object.defineProperty(request, 'mode', { value: options.mode });
    handlers.fetch({ request, clientId: options.clientId ?? '', resultingClientId: options.resultingClientId ?? '',
      respondWith: value => { response = value; }, waitUntil: value => pending.push(value) });
    const result = response ? await response : undefined;
    await Promise.all(pending);
    return result;
  }
  return { handlers, values, calls, removed, scope, fetchEvent, cacheFor };
}

test('SW serves immutable current shell and subpath navigation without fetching or writing', async () => {
  const f = workerFixture();
  f.values.set(`${f.scope}index.html`, new Response('cached'));
  assert.equal(await (await f.fetchEvent(f.scope, { mode: 'navigate' })).text(), 'cached');
  assert.equal(await f.values.get(`${f.scope}index.html`).text(), 'cached');
  assert.deepEqual(f.calls, []);
});

test('offline navigation and every shell asset survive a failed refresh', async () => {
  const f = workerFixture({ offline: true });
  for (const path of precache) f.values.set(new URL(path, f.scope).href, new Response(path));
  assert.equal(await (await f.fetchEvent(f.scope, { mode: 'navigate' })).text(), './index.html');
  for (const path of precache) {
    assert.equal(await (await f.fetchEvent(new URL(path, f.scope).href)).text(), path);
  }
});

test('first install warms unopened puzzle addons, transitive modules and font files', async () => {
  const scope = 'https://example.test/puzzle-lab/';
  const values = new Map(), fetched = [], handlers = {};
  const key = request => request.href ?? request.url ?? request;
  const html = await read('index.html');
  const imports = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  const fontURL = 'https://fonts.gstatic.com/test/geist.woff2';
  const dependency = new URL('../math/ConvexHull.js', imports['three/addons/'] + 'geometries/ConvexGeometry.js').href;
  const cache = {
    match: async request => values.get(key(request))?.clone(),
    put: async (request, response) => values.set(key(request), response),
    addAll: async requests => {
      for (const request of requests) {
        assert.equal(request.cache, 'reload');
        const path = new URL(request.url).pathname.slice('/puzzle-lab/'.length);
        values.set(request.url, new Response(await readFile(new URL(path, root))));
      }
    },
  };
  vm.runInNewContext(worker, {
    self: { registration: { scope }, addEventListener: (name, handler) => { handlers[name] = handler; } },
    caches: { open: async () => cache }, URL, Request,
    fetch: async request => {
      fetched.push(request.url);
      if (request.url.startsWith('https://fonts.googleapis.com/')) return new Response(`@font-face { src: url(${fontURL}); }`);
      if (request.url === fontURL) return new Response('font bytes');
      if (request.url.endsWith('/ConvexGeometry.js')) return new Response("import { ConvexHull } from '../math/ConvexHull.js';");
      if (request.url !== imports.three) return new Response("import * as THREE from 'three';");
      return new Response('export const THREE = {};');
    },
  });
  let installed;
  handlers.install({ waitUntil: promise => { installed = promise; } });
  await installed;
  for (const path of precache) assert.ok(values.has(new URL(path, scope).href), path);
  for (const url of [imports.three, dependency, fontURL,
    ...['environments/RoomEnvironment.js', 'geometries/RoundedBoxGeometry.js', 'geometries/ConvexGeometry.js']
      .map(path => imports['three/addons/'] + path)]) {
    assert.ok(values.has(url), url);
    assert.equal(fetched.filter(item => item === url).length, 1, `fetch once: ${url}`);
  }
});

test('SW cache-first external policy excludes non-GET, other hosts and other apps', async () => {
  const f = workerFixture();
  const url = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
  f.values.set(url, new Response('cached module'));
  assert.equal(await (await f.fetchEvent(url)).text(), 'cached module');
  for (const [url, options] of [[`${f.scope}index.html`, { method: 'POST' }],
    ['https://other.test/file.js', {}], ['https://example.test/elsewhere/index.html', {}]]) {
    assert.equal(await f.fetchEvent(url, options), undefined);
  }
  assert.deepEqual(f.calls, []);
});

test('activation deletes only this app’s old caches; updates never force activation/reload', async () => {
  const f = workerFixture();
  let done;
  f.handlers.activate({ waitUntil: promise => { done = promise; } });
  await done;
  // The release being replaced is kept for pages still open on it; older ones go.
  assert.deepEqual(f.removed, [`puzzle-lab:${f.scope}:older`]);
  // skipWaiting happens only on the page's explicit startup request, never during install.
  const install = worker.slice(worker.indexOf("addEventListener('install'"), worker.indexOf("addEventListener('message'"));
  assert.ok(!/skipWaiting/.test(install));
  assert.ok(!/location\.reload\s*\(/.test(await read('js/main.js')));
  const page = await read('index.html');
  // The app boots only after a waiting update is settled (no mixed releases),
  // reload loops are prevented by a time window, and play is never interrupted.
  assert.equal(page.split("import('./js/main.js')").length, 2);
  assert.match(page, /const boot = \(\) => import\('\.\/js\/main\.js'\)/);
  assert.match(page, /if \(!registration\.waiting \|\| !navigator\.serviceWorker\.controller \|\| recent\) return start\(\)/);
  assert.match(page, /if \(booted && touched\) return;/);
  assert.match(page, /Date\.now\(\) - Number\(sessionStorage\.getItem\('puzzle-lab:updated'\)/);
  // With other tabs open the worker declines and tells the page to start now.
  assert.match(worker, /else event\.source\?\.postMessage\('update-deferred'\)/);
  assert.match(page, /event\.data === 'update-deferred'\) start\(\)/);
});

test('pages open during an update keep loading modules from their own release', async () => {
  const f = workerFixture();
  const url = f.scope + 'js/learn/LearnController.js';
  f.values.set(url, new Response('new release'));
  await f.cacheFor(`puzzle-lab:${f.scope}:old`).put(url, new Response('old release'));
  let done; f.handlers.activate({ waitUntil: promise => { done = promise; } }); await done;
  await f.fetchEvent(f.scope, { mode: 'navigate', resultingClientId: 'new-page' });
  assert.equal(await (await f.fetchEvent(url, { clientId: 'open-page' })).text(), 'old release');
  assert.equal(await (await f.fetchEvent(url, { clientId: 'new-page' })).text(), 'new release');
});
