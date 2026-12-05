import * as THREE from 'three';
import { OrbitView } from './ui/orbitView.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { puzzles, puzzleHash, puzzleForHash, dailyDescriptor, learnDescriptor } from './puzzles/registry.js';
import { DailyController } from './daily/DailyController.js';
import { HUD } from './ui/hud.js';
import { initDialogs, hasDialog } from './ui/dialogs.js';
import { Sound } from './ui/sound.js';
import { Stats } from './ui/stats.js';
import { touchCommit } from './ui/haptics.js';
import { fitMobileCamera, fitVerticesCamera, shadowOpacity } from './ui/viewMath.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
initDialogs();
const sound = new Sound();
const viewport = document.querySelector('#viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, (navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4) ? 1.5 : 2));
renderer.setClearColor(0xECEAE6, 0);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = false;
const canvas = renderer.domElement;
canvas.tabIndex = 0;
canvas.setAttribute('aria-label', 'Interactive puzzle');
viewport.prepend(canvas);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, .1, 100);
camera.position.set(6, 5, 7).normalize().multiplyScalar(19);
const hud = new HUD();
const stats = new Stats();
const daily = new DailyController(hud);
// Learn is loaded only when the player opens it; until then a no-op stand-in.
let learn = { active: false, leave() {}, present() {}, update() {}, onKeyDown: () => false };
let learnModules = null;
const loadLearn = () => learnModules ??= Promise.all([import('./learn/LearnController.js'), import('./learn/LearnView.js')])
  .then(([{ LearnController }, { LearnView }]) => ({ controller: new LearnController(hud), LearnView }))
  .catch(error => { learnModules = null; throw error; });
hud.onSolve = solve => learn.active ? false : daily.active ? daily.record(solve) : stats.record(solve);
hud.onPresent = () => { daily.present(); learn.present(); };
let currentPuzzle;
let currentDescriptor;
let lastCube = puzzles.find(descriptor => descriptor.id === 'cube-3');
let lastTiles = puzzles.find(descriptor => descriptor.id === 'tiles-4');
let controls;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const capturedPointers = new Set();
const activePointers = new Set();
let lastInteraction = performance.now();
let introStart = null;
let fittedDistance = 19;
let mobileFit = null;
let backgroundTap = null;
let previousTap = null;
let silhouetteFit = null;
let silhouetteKey = null;
const fitDirection = new THREE.Vector3();
const fitDirectionArray = [0, 0, 0];
const learnPending = () => currentDescriptor?.id === 'learn' && !learn.active;

function interact(event) {
  lastInteraction = performance.now();
  introStart = null;
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  if (controls) {
    controls.turntable = false;
    controls.animation = null;
    if (event?.type !== 'pointermove') controls.velocity = [0, 0];
  }
}
window.addEventListener('pointerdown', event => { interact(); activePointers.add(event.pointerId); }, true);
window.addEventListener('keydown', interact, true);
window.addEventListener('wheel', interact, { capture: true, passive: true });
window.addEventListener('pointermove', interact, { capture: true, passive: true });
for (const name of ['pointerup', 'pointercancel']) window.addEventListener(name, event => {
  activePointers.delete(event.pointerId); lastInteraction = performance.now(); canvas.classList.remove('dragging');
}, true);
canvas.addEventListener('pointerdown', () => canvas.classList.add('dragging'), true);
reducedMotion.addEventListener('change', interact);

function cast(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(pointer, camera);
}

// Capture-phase listeners run before OrbitView sees the gesture.
canvas.addEventListener('pointerdown', event => {
  if (daily.locked || learnPending() || (learn.active && learn.done)) return;
  if (capturedPointers.size) { event.stopImmediatePropagation(); return; }
  cast(event);
  currentPuzzle?.group.updateMatrixWorld(true);
  const onPuzzle = currentPuzzle && raycaster.intersectObjects(currentPuzzle.group.children, true).length > 0;
  if (onPuzzle || activePointers.size !== 1 || event.button !== 0) {
    backgroundTap = previousTap = null;
  } else {
    backgroundTap = { id: event.pointerId, x: event.clientX, y: event.clientY, start: performance.now(), type: event.pointerType };
  }
  if (currentPuzzle?.onPointerDown(event, raycaster)) {
    controls.enabled = false;
    capturedPointers.add(event.pointerId);
    canvas.setPointerCapture(event.pointerId);
    // Native pointer focus avoids forcing a keyboard focus ring.
    event.stopImmediatePropagation();
  }
}, true);
canvas.addEventListener('pointermove', event => {
  if (backgroundTap && Math.hypot(event.clientX - backgroundTap.x, event.clientY - backgroundTap.y) > 6) backgroundTap = previousTap = null;
  if (!capturedPointers.has(event.pointerId)) return;
  cast(event);
  currentPuzzle?.onPointerMove(event, raycaster);
  event.stopImmediatePropagation();
}, true);
function release(event) {
  if (backgroundTap?.id === event.pointerId) {
    const tap = backgroundTap;
    backgroundTap = null;
    cast(event);
    currentPuzzle?.group.updateMatrixWorld(true);
    const onPuzzle = currentPuzzle && raycaster.intersectObjects(currentPuzzle.group.children, true).length > 0;
    const now = performance.now();
    if (event.type === 'pointerup' && !onPuzzle && now - tap.start < 300 && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= 6) {
      if (previousTap && previousTap.type === tap.type && now - previousTap.end < 350 && Math.hypot(tap.x - previousTap.x, tap.y - previousTap.y) < 24) {
        previousTap = null;
        resetView();
      } else previousTap = { ...tap, end: now };
    } else previousTap = null;
  }
  activePointers.delete(event.pointerId);
  canvas.classList.remove('dragging');
  if (!capturedPointers.delete(event.pointerId)) return;
  cast(event);
  currentPuzzle?.onPointerUp(event, raycaster);
  controls.enabled = true;
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  event.stopImmediatePropagation();
}
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(name, release, true);
function cancelPointerInteraction() {
  backgroundTap = previousTap = null;
  activePointers.clear();
  canvas.classList.remove('dragging');
  interact();
  for (const pointerId of capturedPointers) {
    currentPuzzle?.onPointerUp({ pointerId, type: 'pointercancel' }, raycaster);
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
  }
  capturedPointers.clear();
  controls.cancel();
  controls.enabled = true;
}
window.addEventListener('blur', cancelPointerInteraction);
document.addEventListener('ui:modal-open', cancelPointerInteraction);

controls = new OrbitView(camera, canvas, {
  reducedMotion: () => reducedMotion.matches,
  getViewLimits: () => currentPuzzle?.viewLimits,
  onRest: () => { lastInteraction = performance.now(); },
});

function resetView() {
  interact();
  const defaultView = currentPuzzle.defaultView ?? [6, 5, 7];
  const defaultDistance = silhouetteFit ? fitVerticesCamera({ ...silhouetteFit, direction: defaultView }).distance
    : mobileFit ? fitMobileCamera({ ...mobileFit, direction: defaultView }) : fittedDistance;
  controls.minDistance = Math.min(controls.minDistance, defaultDistance);
  controls.maxDistance = Math.max(controls.maxDistance, defaultDistance);
  controls.resetTo(defaultView, defaultDistance);
  if (silhouetteFit?.mobile && reducedMotion.matches) {
    controls.minDistance = defaultDistance;
    controls.maxDistance = defaultDistance * 1.35;
  }
}

const room = new RoomEnvironment();
const pmrem = new THREE.PMREMGenerator(renderer);
let environment = pmrem.fromScene(room, .04);
scene.environment = environment.texture;
scene.environmentIntensity = .8;
room.dispose();
pmrem.dispose();
const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
keyLight.position.set(-3, 7, 5);
scene.add(keyLight, keyLight.target);
const bottomFill = new THREE.DirectionalLight(0xffffff, .3);
bottomFill.position.set(0, -5, 0);
scene.add(bottomFill);

const shadowCanvas = document.createElement('canvas');
shadowCanvas.width = shadowCanvas.height = 256;
const shadowContext = shadowCanvas.getContext('2d');
const shadowGradient = shadowContext.createRadialGradient(128, 128, 0, 128, 128, 128);
shadowGradient.addColorStop(0, 'rgba(0,0,0,.28)');
shadowGradient.addColorStop(.4, 'rgba(0,0,0,.14)');
shadowGradient.addColorStop(1, 'rgba(0,0,0,0)');
shadowContext.fillStyle = shadowGradient;
shadowContext.fillRect(0, 0, 256, 256);
const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshBasicMaterial({
  map: shadowTexture, transparent: true, depthWrite: false, toneMapped: false,
}));
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = -1.52;
shadow.scale.y = .85;
scene.add(shadow);

const ctx = { scene, camera, renderer, controls, hud, onDragCommit: () => sound.click(), onTouchCommit: touchCommit };
const nav = document.querySelector('#puzzle-nav');
const sizeSwitcher = document.querySelector('#size-switcher');
function switchPuzzle(descriptor) {
  history.replaceState(null, '', puzzleHash(descriptor));
  if (currentDescriptor?.id === descriptor.id && descriptor.id !== 'daily') return;
  document.querySelectorAll('.size-outgoing').forEach(node => node.remove());
  const copy = document.querySelector('#default-headline');
  copy.getAnimations().forEach(animation => animation.cancel());
  const outgoing = currentPuzzle && !reducedMotion.matches
    ? document.querySelector(document.body.dataset.solved === 'true' ? '#result-headline' : '#default-headline').cloneNode(true) : null;
  cancelPointerInteraction();
  daily.leave();
  learn.leave();
  currentPuzzle?.dispose();
  hud.reset();
  if (descriptor.id === 'daily') descriptor = dailyDescriptor(daily.prepare());
  currentDescriptor = descriptor;
  if (!['daily', 'learn'].includes(descriptor.id) && descriptor.family === 'cube') lastCube = descriptor;
  if (!['daily', 'learn'].includes(descriptor.id) && descriptor.family === 'tiles') lastTiles = descriptor;
  document.body.dataset.family = descriptor.family;
  currentPuzzle = descriptor.create(ctx);
  currentPuzzle.mount();
  controls.resetTo(currentPuzzle.defaultView ?? [6, 5, 7], 19, true);
  stats.select(descriptor, descriptor.id === 'daily' ? daily : null);
  copy.querySelector('h1').textContent = descriptor.headline.title;
  copy.querySelector('p').replaceChildren(...descriptor.headline.lines.map(sentence => {
    const line = document.createElement('span');
    line.textContent = sentence.trim();
    return line;
  }));
  const help = descriptor.help.filter(row => !row.when || row.when(descriptor));
  document.querySelector('#puzzle-help').replaceChildren(...help.map(row => {
    const element = document.createElement('div');
    element.className = 'help-row';
    const keys = document.createElement('span');
    keys.className = 'number';
    keys.textContent = row.keys;
    const label = document.createElement('span');
    label.textContent = row.label;
    element.append(keys, label);
    return element;
  }));
  const gestureHint = descriptor.family === 'tiles' ? 'Click or drag a tile to slide it.' : 'Drag a face to turn it.';
  canvas.setAttribute('aria-label', `${descriptor.navLabel} puzzle. ${gestureHint} Drag background to turn the view. ${help.map(row => `${row.keys}: ${row.label}`).join('. ')}.`);
  document.querySelector('#hint').textContent = gestureHint;
  document.querySelector('#face-help').hidden = descriptor.family === 'tiles' || descriptor.id === 'learn';
  sizeSwitcher.setAttribute('aria-hidden', String(['daily', 'learn'].includes(descriptor.id) || descriptor.size === undefined));
  sizeSwitcher.setAttribute('aria-label', `${descriptor.navLabel} size`);
  if (sizeSwitcher.dataset.family !== descriptor.family) {
    sizeSwitcher.dataset.family = descriptor.family;
    sizeSwitcher.replaceChildren(...puzzles.filter(item => item.family === descriptor.family && item.size).map(item => {
      const button = document.createElement('button');
      button.dataset.id = item.id;
      button.textContent = item.sizeLabel ?? `${item.size}\u00d7${item.size}`;
      button.addEventListener('click', () => switchPuzzle(item));
      return button;
    }));
  }
  for (const button of nav.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.family === (['daily', 'learn'].includes(descriptor.id) ? descriptor.id : descriptor.family)));
  for (const button of sizeSwitcher.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.id === descriptor.id));
  shadow.position.y = currentPuzzle.floorY ?? -descriptor.size / 2 - .02;
  const shadowScale = currentPuzzle.shadowScale ?? descriptor.size / 3;
  shadow.scale.set(shadowScale, (currentPuzzle.shadowAspect ?? .85) * shadowScale, 1);
  if (descriptor.id === 'daily') daily.attach(currentPuzzle);
  document.body.dataset.learn = String(descriptor.id === 'learn');
  document.querySelector('#learn-retry').hidden = true;
  if (descriptor.id === 'learn') attachLearn();
  resize();
  if (outgoing) {
    outgoing.removeAttribute('id');
    outgoing.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
    outgoing.className = 'headline-copy size-outgoing';
    outgoing.setAttribute('aria-hidden', 'true');
    document.querySelector('.headline').append(outgoing);
    const options = { duration: 300, easing: 'cubic-bezier(.2,.7,.2,1)' };
    outgoing.animate([{ opacity: 1 }, { opacity: 0 }], options).onfinish = () => outgoing.remove();
    copy.animate([{ opacity: 0 }, { opacity: 1 }], options);
  }
}
function attachLearn() {
  const puzzle = currentPuzzle;
  document.querySelector('#learn-retry').hidden = true;
  document.querySelector('#learn-turn').textContent = 'Loading Learn...';
  document.querySelector('#learn-notation').textContent = '';
  document.querySelector('#learn-count').textContent = '';
  hud.buttons.scramble.textContent = 'Show me';
  for (const button of Object.values(hud.buttons)) button.disabled = true;
  loadLearn().then(({ controller, LearnView }) => {
    if (currentPuzzle !== puzzle) return;
    learn = controller;
    learn.attach(puzzle, new LearnView(puzzle));
    resize();
  }).catch(error => {
    if (currentPuzzle !== puzzle) return;
    document.querySelector('#learn-turn').textContent = "Couldn't load Learn.";
    document.querySelector('#learn-retry').hidden = false;
    console.error('Learn failed to load', error);
  });
}
document.querySelector('#learn-retry').addEventListener('click', attachLearn);
const dailyButton = document.createElement('button');
dailyButton.textContent = 'Daily';
dailyButton.dataset.family = 'daily';
dailyButton.addEventListener('click', () => switchPuzzle(dailyDescriptor()));
nav.append(dailyButton);
for (const family of [...new Set(puzzles.map(descriptor => descriptor.family))]) {
  const descriptor = puzzles.find(item => item.family === family);
  const button = document.createElement('button');
  button.textContent = descriptor.navLabel;
  button.dataset.family = family;
  button.addEventListener('click', () => switchPuzzle(family === 'cube' ? lastCube : family === 'tiles' ? lastTiles : descriptor));
  nav.append(button);
}
const learnButton = document.createElement('button');
learnButton.textContent = 'Learn';
learnButton.dataset.family = 'learn';
learnButton.addEventListener('click', () => switchPuzzle(learnDescriptor()));
nav.append(learnButton);
function restoreSize() { switchPuzzle(puzzleForHash(location.hash)); }
window.addEventListener('hashchange', restoreSize);
hud.bind(() => learnPending() ? null : learn.active ? {
  scramble: () => learn.primary(), reset: () => learn.newScramble(), undo: () => learn.undo(),
} : daily.active ? {
  scramble: () => daily.action(), undo: () => { if (!daily.locked) currentPuzzle.undo(); }, reset() {},
} : currentPuzzle);
document.querySelector('#daily-practice').addEventListener('click', () => { daily.restart(true); resize(); });
document.querySelector('#daily-next').addEventListener('click', () => switchPuzzle(dailyDescriptor()));
setInterval(() => daily.tick(), 60000);
daily.onNext = () => switchPuzzle(dailyDescriptor());
restoreSize();
const soundButton = document.querySelector('#sound');
soundButton.addEventListener('click', async () => {
  soundButton.disabled = true;
  const enabled = await sound.toggle();
  soundButton.textContent = enabled ? 'On' : 'Off';
  soundButton.setAttribute('aria-pressed', String(enabled));
  soundButton.setAttribute('aria-label', enabled ? 'Disable sound' : 'Enable sound');
  soundButton.disabled = false;
});
document.addEventListener('puzzle:solved', () => {
  if (daily.active) stats.render();
  resize();
  sound.solve();
  if (!learn.active) controls.celebrate();
});
document.addEventListener('puzzle:reset', interact);
document.addEventListener('puzzle:user-move', () => controls.stop());
document.querySelector('#loading').hidden = true;
introStart = reducedMotion.matches ? null : performance.now();
document.body.classList.add('loaded');
window.addEventListener('keydown', event => {
  if (event.defaultPrevented || hasDialog()) return;
  if (event.target instanceof Element && event.target.closest('button, a, input, textarea, select, [contenteditable], [role="button"]')) return;
  if (daily.locked || learnPending()) return;
  if (learn.active && (learn.onKeyDown(event) || learn.done)) return;
  currentPuzzle?.onKeyDown(event);
});

function fitHeadline() {
  const { width, height } = viewport.getBoundingClientRect();
  const headline = document.querySelector('.headline');
  const bottom = document.querySelector('.bottom-block').getBoundingClientRect();
  // Preserve the requested 76px type whenever it fits the reserved left column.
  // Short desktops need smaller type to leave 24px above the statistics.
  if (width >= 760) {
    headline.style.fontSize = '76px';
    const copy = document.querySelector('#default-headline');
    let size = 76;
    const available = Math.max(40, bottom.top - height * .24 - 24 - sizeSwitcher.offsetHeight - (currentDescriptor.size ? 20 : 0));
    while ((copy.scrollHeight > available || Math.max(copy.scrollWidth, document.querySelector('#result-headline').scrollWidth) > headline.clientWidth) && size > 16) {
      headline.style.fontSize = `${--size}px`;
    }
  }
}

function resize() {
  silhouetteKey = null;
  const { width, height } = viewport.getBoundingClientRect();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, (navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4) ? 1.5 : 2));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  const mobile = width < 760;
  const bottomBlock = document.querySelector('.bottom-block');
  const headline = document.querySelector('.headline');
  // Mobile: the size switcher heads the bottom block, and the solved headline
  // takes over that same slot, so solving never overlaps or shifts anything.
  if (mobile) {
    bottomBlock.prepend(sizeSwitcher);
    bottomBlock.prepend(headline);
  } else {
    bottomBlock.before(headline);
    headline.append(sizeSwitcher);
  }
  // Layout offsets exclude the bottom block's entrance animation translation.
  const switcherTop = (daily.active || learn.active) && mobile ? bottomBlock.offsetTop : bottomBlock.offsetTop + sizeSwitcher.offsetTop;
  controls.stop();
  fitHeadline();
  let centerX = width * .72;
  let centerY = height * .46;
  let radius = Math.min(height * .259, width * .26 - 16);
  let maxRadius = Math.min(height * .29, width * .26 - 16);
  if (mobile) {
    centerX = width / 2;
    const top = document.querySelector('.site-header').getBoundingClientRect().bottom + 16;
    const floor = switcherTop - 16;
    centerY = (top + floor) / 2;
    radius = Math.max(1, Math.min((floor - top) / 2, width * .39));
    maxRadius = radius;
  }
  // Each puzzle supplies its bounding sphere; never scale the puzzle group.
  // Projected sphere radius = focalPixels * R / sqrt(distance^2 - R^2).
  // Desktop left edge is always >= .46W + 16, text ends at .40W - 16.
  const focalPixels = height / (2 * Math.tan(THREE.MathUtils.degToRad(15)));
  const distanceForRadius = pixels => currentPuzzle.boundingRadius * Math.sqrt(1 + (focalPixels / pixels) ** 2);
  const direction = camera.position.clone().sub(controls.target).normalize();
  mobileFit = mobile ? {
    width, height, freeHeight: Math.max(1, switcherTop - document.querySelector('.site-header').getBoundingClientRect().bottom - 32),
    size: currentPuzzle.dynamicBounds ? undefined : currentPuzzle.size, boundingRadius: currentPuzzle.boundingRadius,
  } : null;
  fittedDistance = mobileFit ? fitMobileCamera({ ...mobileFit, direction: direction.toArray(), right: controls.basis.right }) : distanceForRadius(radius);
  silhouetteFit = currentPuzzle.fitVertices ? {
    vertices: currentPuzzle.fitVertices, focal: focalPixels,
    width: mobile ? width * .78 : radius * 1.6,
    height: mobile ? mobileFit.freeHeight : radius * 1.6,
    centerX, centerY, viewportWidth: width, viewportHeight: height, mobile,
  } : null;
  if (silhouetteFit) fittedDistance = fitVerticesCamera({ ...silhouetteFit, direction: direction.toArray(), ...controls.basis }).distance;
  controls.minDistance = mobile ? fittedDistance : distanceForRadius(maxRadius);
  if (silhouetteFit) controls.minDistance = fittedDistance;
  controls.maxDistance = fittedDistance * 1.35;
  camera.position.copy(direction).multiplyScalar(fittedDistance).add(controls.target);
  camera.clearViewOffset();
  camera.setViewOffset(width, height, width / 2 - centerX, height / 2 - centerY, width, height);
  camera.updateProjectionMatrix();
  controls.update();
}
new ResizeObserver(resize).observe(viewport);
document.addEventListener('stats:layout', resize);
document.fonts.ready.then(resize);
// Evaluate the same cubic-bezier(.2,.7,.2,1) used by CSS.
function ease(t) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 16; i++) {
    const u = (lo + hi) / 2;
    const x = 3 * (1 - u) ** 2 * u * .2 + 3 * (1 - u) * u * u * .2 + u ** 3;
    if (x < t) lo = u; else hi = u;
  }
  const u = (lo + hi) / 2;
  return 3 * (1 - u) ** 2 * u * .7 + 3 * (1 - u) * u * u + u ** 3;
}
const clock = new THREE.Clock();
let contextLost = false;
let hiddenAt = null;
function renderFrame() {
  if (document.hidden || contextLost) return;
  const dt = Math.min(clock.getDelta(), .1);
  const now = performance.now();
  if (introStart !== null) {
    const t = Math.min((now - introStart) / 800, 1);
    camera.zoom = .96 + .04 * ease(t);
    camera.updateProjectionMatrix();
    if (t === 1) { introStart = null; camera.zoom = 1; camera.updateProjectionMatrix(); }
  }
  controls.turntable = !learn.active && !reducedMotion.matches && !controls.animation && now - lastInteraction >= 6000 && !activePointers.size && !hasDialog() && !currentPuzzle?.active && !currentPuzzle?.queue?.length;
  const animatingView = Boolean(controls.animation);
  controls.update(dt);
  const poseKey = silhouetteFit ? [camera.position.x, camera.position.y, camera.position.z,
    controls.target.x, controls.target.y, controls.target.z, controls.yaw, controls.pitch, animatingView].join('/') : null;
  if (silhouetteFit && poseKey !== silhouetteKey) {
    const direction = fitDirection.copy(camera.position).sub(controls.target).normalize();
    if (silhouetteFit.mobile && !animatingView) {
      // Preserve the player's pinch/wheel zoom while the silhouette changes.
      const zoomRatio = camera.position.distanceTo(controls.target) / controls.minDistance;
      const fitted = fitVerticesCamera({ ...silhouetteFit, direction: direction.toArray(fitDirectionArray), ...controls.basis });
      controls.minDistance = fitted.distance;
      controls.maxDistance = fitted.distance * 1.35;
      camera.position.copy(direction).multiplyScalar(fitted.distance * Math.max(1, Math.min(1.35, zoomRatio))).add(controls.target);
    }
    if (silhouetteFit.mobile && animatingView && !controls.animation) {
      controls.minDistance = fitVerticesCamera({ ...silhouetteFit, direction: direction.toArray(fitDirectionArray), ...controls.basis }).distance;
      controls.maxDistance = controls.minDistance * 1.35;
    }
    const fit = fitVerticesCamera({ ...silhouetteFit, direction: direction.toArray(fitDirectionArray), ...controls.basis,
      distance: camera.position.distanceTo(controls.target) });
    const { viewportWidth: w, viewportHeight: h, centerX: x, centerY: y } = silhouetteFit;
    camera.setViewOffset(w, h, w / 2 - x + fit.x, h / 2 - y - fit.y, w, h);
    silhouetteKey = [camera.position.x, camera.position.y, camera.position.z,
      controls.target.x, controls.target.y, controls.target.z, controls.yaw, controls.pitch, Boolean(controls.animation)].join('/');
  }
  // Observe the queue without changing game behavior; one quiet click per layer.
  const beginningTurn = !currentPuzzle?.active && !currentPuzzle?.drag && currentPuzzle?.queue?.length && currentPuzzle.queue[0].layer !== null;
  if (beginningTurn) sound.click();
  currentPuzzle?.update(dt);
  if (currentPuzzle.dynamicBounds) {
    shadow.position.y = currentPuzzle.floorY;
    shadow.scale.set(currentPuzzle.shadowScale, (currentPuzzle.shadowAspect ?? .85) * currentPuzzle.shadowScale, 1);
  }
  learn.update(dt);
  hud.update();
  shadow.material.opacity = shadowOpacity(camera.position.y - controls.target.y, currentPuzzle.boundingRadius, shadow.position.y - controls.target.y);
  shadow.visible = camera.position.y > shadow.position.y;
  keyLight.position.set(-3, 7, 5).applyQuaternion(camera.quaternion).add(controls.target);
  keyLight.target.position.copy(controls.target);
  renderer.render(scene, camera);
}
function syncVisibility() {
  if (document.hidden) {
    hiddenAt ??= performance.now();
    renderer.setAnimationLoop(null);
  } else if (!contextLost) {
    const pause = hiddenAt === null ? 0 : performance.now() - hiddenAt;
    if (introStart !== null) introStart += pause;
    lastInteraction += pause;
    hiddenAt = null;
    clock.start(); // Discard hidden time for animations, never for the solve clock.
    hud.update();
    renderer.setAnimationLoop(renderFrame);
  }
}
document.addEventListener('visibilitychange', syncVisibility);
document.addEventListener('visibilitychange', () => daily.tick());
syncVisibility();
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  contextLost = true;
  renderer.setAnimationLoop(null);
  const loading = document.querySelector('#loading');
  loading.hidden = false;
  loading.textContent = 'The 3D context was interrupted. Waiting for recovery...';
});

canvas.addEventListener('webglcontextrestored', () => {
  const room = new RoomEnvironment();
  const generator = new THREE.PMREMGenerator(renderer);
  environment.dispose();
  environment = generator.fromScene(room, .04);
  scene.environment = environment.texture;
  room.dispose(); generator.dispose();
  contextLost = false;
  document.querySelector('#loading').hidden = true;
  syncVisibility();
});
