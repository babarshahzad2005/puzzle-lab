import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { puzzles, puzzleHash, puzzleForHash } from './puzzles/registry.js';
import { HUD } from './ui/hud.js';
import { initDialogs, hasDialog } from './ui/dialogs.js';
import { Sound } from './ui/sound.js';
import { Stats } from './ui/stats.js';
import { fitMobileCamera, fitVerticesCamera, shadowOpacity } from './ui/viewMath.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
initDialogs();
const sound = new Sound();
const viewport = document.querySelector('#viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
hud.onSolve = solve => stats.record(solve);
let currentPuzzle;
let currentDescriptor;
let lastCube = puzzles.find(descriptor => descriptor.id === 'cube-3');
let controls;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const capturedPointers = new Set();
const activePointers = new Set();
let lastInteraction = performance.now();
let introStart = null;
let solveOrbit = null;
let viewReset = null;
let fittedDistance = 19;
let mobileFit = null;
let backgroundTap = null;
let previousTap = null;
let silhouetteFit = null;

function interact() {
  lastInteraction = performance.now();
  introStart = null;
  solveOrbit = null;
  viewReset = null;
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  if (controls) controls.autoRotate = false;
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

// Capture-phase listeners run before OrbitControls sees the gesture.
canvas.addEventListener('pointerdown', event => {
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
  controls.enabled = true;
}
window.addEventListener('blur', cancelPointerInteraction);
document.addEventListener('ui:modal-open', cancelPointerInteraction);

controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = .08;
controls.enablePan = false;
controls.minPolarAngle = .05;
controls.maxPolarAngle = Math.PI - .05;
controls.target.set(0, 0, 0);
controls.autoRotateSpeed = .6;
controls.update();
controls.saveState();

function resetView() {
  interact();
  // Flush residual orbit damping before taking ownership of the camera.
  controls.enableDamping = false;
  controls.update();
  const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  const defaultView = currentPuzzle.defaultView ?? [6, 5, 7];
  const defaultDistance = silhouetteFit ? fitVerticesCamera({ ...silhouetteFit, direction: defaultView }).distance
    : mobileFit ? fitMobileCamera({ ...mobileFit, direction: defaultView }) : fittedDistance;
  controls.minDistance = Math.min(controls.minDistance, defaultDistance);
  controls.maxDistance = Math.max(controls.maxDistance, defaultDistance);
  const to = new THREE.Spherical().setFromVector3(new THREE.Vector3(...defaultView).normalize().multiplyScalar(defaultDistance));
  to.theta = from.theta + Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta));
  if (reducedMotion.matches) {
    camera.position.setFromSpherical(to).add(controls.target);
    controls.update();
  } else viewReset = { start: performance.now(), from, to };
}

const room = new RoomEnvironment();
const pmrem = new THREE.PMREMGenerator(renderer);
const environment = pmrem.fromScene(room, .04);
scene.environment = environment.texture;
scene.environmentIntensity = .8;
room.dispose();
pmrem.dispose();
const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
keyLight.position.set(-3, 7, 5);
scene.add(keyLight);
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

const ctx = { scene, camera, renderer, controls, hud, onDragCommit: () => sound.click() };
const nav = document.querySelector('#puzzle-nav');
const sizeSwitcher = document.querySelector('#size-switcher');
function switchPuzzle(descriptor) {
  history.replaceState(null, '', puzzleHash(descriptor));
  if (currentDescriptor?.id === descriptor.id) return;
  document.querySelectorAll('.size-outgoing').forEach(node => node.remove());
  const copy = document.querySelector('#default-headline');
  copy.getAnimations().forEach(animation => animation.cancel());
  const outgoing = currentPuzzle && !reducedMotion.matches
    ? document.querySelector(document.body.dataset.solved === 'true' ? '#result-headline' : '#default-headline').cloneNode(true) : null;
  cancelPointerInteraction();
  currentPuzzle?.dispose();
  controls.reset();
  hud.reset();
  currentDescriptor = descriptor;
  if (descriptor.family === 'cube') lastCube = descriptor;
  document.body.dataset.family = descriptor.family;
  currentPuzzle = descriptor.create(ctx);
  currentPuzzle.mount();
  if (currentPuzzle.defaultView) camera.position.set(...currentPuzzle.defaultView).normalize().multiplyScalar(19);
  stats.select(descriptor);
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
  canvas.setAttribute('aria-label', `${descriptor.navLabel} puzzle. Drag a face to turn; drag background to orbit. ${help.map(row => `${row.keys}: ${row.label}`).join('. ')}.`);
  sizeSwitcher.setAttribute('aria-hidden', String(descriptor.family !== 'cube'));
  for (const button of nav.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.family === descriptor.family));
  for (const button of sizeSwitcher.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.id === descriptor.id));
  shadow.position.y = currentPuzzle.floorY ?? -descriptor.size / 2 - .02;
  const shadowScale = currentPuzzle.shadowScale ?? descriptor.size / 3;
  shadow.scale.set(shadowScale, (currentPuzzle.shadowAspect ?? .85) * shadowScale, 1);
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
for (const family of [...new Set(puzzles.map(descriptor => descriptor.family))]) {
  const descriptor = puzzles.find(item => item.family === family);
  const button = document.createElement('button');
  button.textContent = descriptor.navLabel;
  button.dataset.family = family;
  button.addEventListener('click', () => switchPuzzle(family === 'cube' ? lastCube : descriptor));
  nav.append(button);
}
for (const descriptor of puzzles.filter(item => item.family === 'cube')) {
  const button = document.createElement('button');
  button.dataset.id = descriptor.id;
  button.textContent = `${descriptor.size}\u00d7${descriptor.size}`;
  button.addEventListener('click', () => switchPuzzle(descriptor));
  sizeSwitcher.append(button);
}
function restoreSize() { switchPuzzle(puzzleForHash(location.hash)); }
window.addEventListener('hashchange', restoreSize);
const SOON = ['Tiles'];
for (const name of SOON) {
  const item = document.createElement('span');
  item.className = 'soon-item';
  item.setAttribute('aria-label', `${name}, coming soon`);
  item.append(document.createTextNode(name));
  const soon = document.createElement('small');
  soon.textContent = 'Soon';
  item.append(soon);
  nav.append(item);
}
const soonCount = document.createElement('span');
soonCount.className = 'mobile-soon';
soonCount.textContent = `\u00b7 ${SOON.length} soon`;
nav.append(soonCount);
hud.bind(() => currentPuzzle);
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
  resize();
  sound.solve();
  if (!reducedMotion.matches) {
    controls.autoRotate = false;
    controls.enableDamping = false;
    controls.update();
    solveOrbit = {
      start: performance.now(),
      spherical: new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)),
    };
  }
});
document.addEventListener('puzzle:reset', interact);
document.addEventListener('puzzle:user-move', () => { solveOrbit = null; });
document.querySelector('#loading').hidden = true;
introStart = reducedMotion.matches ? null : performance.now();
document.body.classList.add('loaded');
window.addEventListener('keydown', event => {
  if (event.defaultPrevented || hasDialog()) return;
  if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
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
    const available = Math.max(40, bottom.top - height * .24 - 24 - sizeSwitcher.offsetHeight - (currentDescriptor.family === 'cube' ? 20 : 0));
    while ((copy.scrollHeight > available || Math.max(copy.scrollWidth, document.querySelector('#result-headline').scrollWidth) > headline.clientWidth) && size > 16) {
      headline.style.fontSize = `${--size}px`;
    }
  }
}

function resize() {
  const { width, height } = viewport.getBoundingClientRect();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
  const switcherTop = bottomBlock.offsetTop + sizeSwitcher.offsetTop;
  viewReset = null;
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
    size: currentPuzzle.size, boundingRadius: currentPuzzle.boundingRadius,
  } : null;
  fittedDistance = mobileFit ? fitMobileCamera({ ...mobileFit, direction: direction.toArray() }) : distanceForRadius(radius);
  silhouetteFit = currentPuzzle.fitVertices ? {
    vertices: currentPuzzle.fitVertices, focal: focalPixels,
    width: mobile ? width * .78 : radius * 1.6,
    height: mobile ? mobileFit.freeHeight : radius * 1.6,
    centerX, centerY, viewportWidth: width, viewportHeight: height, mobile,
  } : null;
  if (silhouetteFit) fittedDistance = fitVerticesCamera({ ...silhouetteFit, direction: direction.toArray() }).distance;
  controls.minDistance = mobile ? fittedDistance : distanceForRadius(maxRadius);
  if (silhouetteFit) controls.minDistance = fittedDistance;
  controls.maxDistance = fittedDistance * 1.35;
  camera.position.copy(direction).multiplyScalar(fittedDistance).add(controls.target);
  camera.clearViewOffset();
  camera.setViewOffset(width, height, width / 2 - centerX, height / 2 - centerY, width, height);
  camera.updateProjectionMatrix();
  solveOrbit = null;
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
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .1);
  const now = performance.now();
  if (introStart !== null) {
    const t = Math.min((now - introStart) / 800, 1);
    camera.zoom = .96 + .04 * ease(t);
    camera.updateProjectionMatrix();
    if (t === 1) { introStart = null; camera.zoom = 1; camera.updateProjectionMatrix(); }
  }
  const idle = !reducedMotion.matches && !solveOrbit && !viewReset && now - lastInteraction >= 6000 && !activePointers.size && !hasDialog() && !currentPuzzle?.active && !currentPuzzle?.queue?.length;
  controls.autoRotate = idle;
  controls.enableDamping = !idle && !solveOrbit && !viewReset && !reducedMotion.matches;
  if (viewReset) {
    const t = Math.min((now - viewReset.start) / 500, 1);
    const { from, to } = viewReset;
    const amount = ease(t);
    camera.position.setFromSpherical(new THREE.Spherical(
      THREE.MathUtils.lerp(from.radius, to.radius, amount),
      THREE.MathUtils.lerp(from.phi, to.phi, amount),
      THREE.MathUtils.lerp(from.theta, to.theta, amount),
    )).add(controls.target);
    if (t === 1) { viewReset = null; lastInteraction = now; }
  }
  if (solveOrbit) {
    const t = Math.min((now - solveOrbit.start) / 1800, 1);
    const spherical = solveOrbit.spherical.clone();
    spherical.theta += 2 * Math.PI * ease(t);
    camera.position.setFromSpherical(spherical).add(controls.target);
    if (t === 1) { solveOrbit = null; lastInteraction = now; }
  }
  if (controls.enabled) controls.update(dt);
  if (silhouetteFit) {
    const direction = camera.position.clone().sub(controls.target).normalize();
    const fit = fitVerticesCamera({ ...silhouetteFit, direction: direction.toArray(),
      distance: silhouetteFit.mobile && !viewReset ? undefined : camera.position.distanceTo(controls.target) });
    if (silhouetteFit.mobile && !viewReset) {
      camera.position.copy(direction).multiplyScalar(fit.distance).add(controls.target);
      controls.minDistance = fit.distance;
      controls.maxDistance = fit.distance * 1.35;
    }
    const { viewportWidth: w, viewportHeight: h, centerX: x, centerY: y } = silhouetteFit;
    camera.setViewOffset(w, h, w / 2 - x + fit.x, h / 2 - y - fit.y, w, h);
  }
  // Observe the queue without changing game behavior; one quiet click per layer.
  const beginningTurn = !currentPuzzle?.active && !currentPuzzle?.drag && currentPuzzle?.queue?.length && currentPuzzle.queue[0].layer !== null;
  if (beginningTurn) sound.click();
  currentPuzzle?.update(dt);
  hud.update();
  shadow.material.opacity = shadowOpacity(camera.position.y - controls.target.y, currentPuzzle.boundingRadius, shadow.position.y - controls.target.y);
  shadow.visible = camera.position.y > shadow.position.y;
  renderer.render(scene, camera);
});
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  renderer.setAnimationLoop(null);
  const loading = document.querySelector('#loading');
  loading.hidden = false;
  loading.textContent = 'The 3D context was interrupted. Reload to continue.';
});
