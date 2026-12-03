// Bump on EVERY release. Waiting workers activate only after all app windows close.
const VERSION = 'v11';
const PREFIX = `puzzle-lab:${self.registration.scope}:`;
const CACHE = `${PREFIX}${VERSION}`;
const PRECACHE = [
  './index.html',
  './css/style.css',
  './js/main.js',
  './js/learn/cubeState.js',
  './js/learn/beginnerSolver.js',
  './js/learn/method.js',
  './js/learn/progress.js',
  './js/learn/viewInstructions.js',
  './js/learn/LearnController.js',
  './js/learn/LearnView.js',
  './js/daily/dailyMath.js',
  './js/daily/dailyStore.js',
  './js/daily/DailyController.js',
  './js/puzzles/Puzzle.js',
  './js/puzzles/registry.js',
  './js/puzzles/cube/CubePuzzle.js',
  './js/puzzles/cube/cubeMath.js',
  './js/puzzles/pyramid/PyramidPuzzle.js',
  './js/puzzles/pyramid/pyramidMath.js',
  './js/puzzles/tiles/TilesPuzzle.js',
  './js/puzzles/tiles/tilesMath.js',
  './js/stats/statsMath.js',
  './js/stats/store.js',
  './js/ui/dialogs.js',
  './js/ui/haptics.js',
  './js/ui/hud.js',
  './js/ui/motion.js',
  './js/ui/orbitView.js',
  './js/ui/orbitViewMath.js',
  './js/ui/sound.js',
  './js/ui/stats.js',
  './js/ui/viewMath.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/favicon.svg',
];
const EXTERNAL_HOSTS = new Set(['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com']);
const shellURLs = new Set(PRECACHE.map(path => new URL(path, self.registration.scope).href));

async function storeFetch(cache, request, required = false) {
  const response = await fetch(request);
  if (response.ok || response.type === 'opaque') {
    try { await cache.put(request, response.clone()); } catch (error) { if (required) throw error; }
  }
  return response;
}

// The first page loads before SW control. Warm its entire pinned module graph
// (including addon dependencies) and font files, not just resources it requests later.
async function requiredAll(tasks) {
  const results = await Promise.allSettled(tasks);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
}

async function warmExternal(cache, html) {
  const imports = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  const seen = new Set();
  async function module(url) {
    if (seen.has(url)) return;
    seen.add(url);
    if (!EXTERNAL_HOSTS.has(new URL(url).hostname)) throw new Error('Unexpected module host');
    const response = await storeFetch(cache, new Request(url, { mode: 'cors' }), true);
    if (!response.ok) throw new Error(`Offline dependency unavailable: ${url}`);
    const source = await response.text();
    // Only real static import/export statements at line start (not text inside code or comments).
    const dependencies = [...source.matchAll(/^\s*(?:import|export)\b[^'";]*?(?:from\s*)?['"]([^'"]+)['"]/gm)];
    await requiredAll(dependencies.map(([, specifier]) => {
      const mapped = imports[specifier] ?? (specifier.startsWith('three/addons/')
        ? imports['three/addons/'] + specifier.slice('three/addons/'.length) : new URL(specifier, url).href);
      return module(mapped);
    }));
  }
  const localSources = await Promise.all(PRECACHE.filter(path => path.endsWith('.js')).map(async path =>
    (await cache.match(new URL(path, self.registration.scope))).text()));
  const roots = new Set([imports.three]);
  for (const source of localSources) for (const [, addon] of source.matchAll(/from\s*['"]three\/addons\/([^'"]+)['"]/g)) {
    roots.add(imports['three/addons/'] + addon);
  }
  await requiredAll([...roots].map(module));
  try {
    const fontCSS = html.match(/href="(https:\/\/fonts.googleapis.com\/[^\"]+)"/)[1].replaceAll('&amp;', '&');
    const cssResponse = await storeFetch(cache, new Request(fontCSS, { mode: 'cors' }));
    if (!cssResponse.ok) throw new Error('Offline fonts unavailable');
    const css = await cssResponse.text();
    await Promise.all([...css.matchAll(/url\((https:\/\/fonts.gstatic.com\/[^)]+)\)/g)].map(([, url]) =>
      storeFetch(cache, new Request(url, { mode: 'cors' })).then(response => {
        if (!response.ok) throw new Error('Offline font unavailable');
      })));
  } catch { /* Fonts are optional; system fallback remains usable offline. */ }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      await cache.addAll(PRECACHE.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' })));
      const html = await (await cache.match(new URL('./index.html', self.registration.scope))).text();
      await warmExternal(cache, html);
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
    // Never activates itself here: an open solve is never interrupted (see the message handler).
  })());
});

// Only the page asks for this, and only at startup before any input (see index.html).
self.addEventListener('message', event => {
  if (event.data === 'activate-update') event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (windows.length <= 1) await self.skipWaiting();
    else event.source?.postMessage('update-deferred'); // other tabs open: keep the old release for now
  })());
});

// A page keeps loading modules from the release that served it, even after a
// newer release takes over, so one page never mixes two releases. Each release
// records the pages it served itself; any other page is from the previous release.
const META = `${PREFIX}meta`;
const SERVED_URL = new URL(`./__served-${VERSION}`, self.registration.scope).href;
let served = null, loading = null;
function servedPages() {
  return loading ??= (async () => {
    let saved = [];
    try { const r = await (await caches.open(META)).match(SERVED_URL); if (r) saved = await r.json(); } catch {}
    served ??= new Set();
    for (const id of saved) served.add(id);
    return served;
  })();
}
function rememberPage(id) {
  if (!id) return;
  (served ??= new Set()).add(id); // synchronously, before the page asks for anything
  return (async () => {
    const pages = await servedPages();
    try { await (await caches.open(META)).put(SERVED_URL, new Response(JSON.stringify([...pages].slice(-100)))); } catch {}
  })();
}
async function previousRelease() {
  const releases = (await caches.keys()).filter(key => key.startsWith(PREFIX) && key !== CACHE && key !== META);
  return releases.at(-1) ?? null; // caches are listed in creation order
}

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Keep the release being replaced for pages still open on it; drop older ones.
    const previous = await previousRelease();
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE && key !== META && key !== previous)
      .map(key => caches.delete(key)));
    const meta = await caches.open(META);
    for (const request of await meta.keys()) if (!request.url.endsWith(`__served-${VERSION}`)) await meta.delete(request);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin) {
    if (url.protocol !== 'https:' || !EXTERNAL_HOSTS.has(url.hostname)) return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      return await cache.match(request) || storeFetch(cache, request);
    })());
    return;
  }
  if (!url.pathname.startsWith(scope.pathname)) return;
  const navigation = request.mode === 'navigate';
  const key = navigation ? new URL('./index.html', scope).href : request.url;
  if (!navigation && !shellURLs.has(key)) return;
  // Release shell entries are immutable after installation, including navigation.
  if (navigation) { const saving = rememberPage(event.resultingClientId); if (saving) event.waitUntil(saving); }
  event.respondWith((async () => {
    if (!navigation && event.clientId && !(await servedPages()).has(event.clientId)) {
      const previous = await previousRelease();
      const old = previous && await (await caches.open(previous)).match(key);
      if (old) return old;
    }
    const cache = await caches.open(CACHE);
    return await cache.match(key) || fetch(new Request(navigation ? key : request, { cache: 'no-cache' }));
  })());
});
