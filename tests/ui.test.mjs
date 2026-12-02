// Dependency-free state checks. These do not substitute for browser/WebGL QA.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HUD, moveLabel } from '../js/ui/hud.js';
import { initDialogs, openDialog, closeDialog, hasDialog } from '../js/ui/dialogs.js';
import { Sound } from '../js/ui/sound.js';

class Element extends EventTarget {
  constructor() { super(); this.dataset = {}; this.children = []; this.disabled = false; this.open = false; this.isConnected = true; this.attributes = {}; this.classList = new Set(); }
  replaceChildren(...children) { this.children = children; children.forEach(child => { child.parent = this; }); }
  replaceWith(next) { const parent = this.parent; next.parent = parent; parent.children[parent.children.indexOf(this)] = next; }
  set textContent(value) { this.text = value; this.children = []; }
  get textContent() { return this.children.length ? this.children.map(child => child.textContent).join('') : this.text || ''; }
  setAttribute(name, value) { this.attributes[name] = value; }
  focus() { document.activeElement = this; }
  click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatchEvent(new Event('close')); }
  querySelector() { return this.children[0] || null; }
  querySelectorAll(selector) { return selector === '[data-close]' ? [] : this.children.filter(child => !child.disabled); }
  getClientRects() { return [1]; }
}
const ids = ['timer', 'moves', 'move-label', 'status', 'scramble', 'reset', 'undo', 'solved-detail', 'default-headline', 'result-headline', 'hint', 'help-dialog', 'open-help'];
const nodes = Object.fromEntries(ids.map(id => [id, new Element()]));
const dialogs = [nodes['help-dialog']];
const doc = new EventTarget();
doc.body = new Element();
doc.getElementById = id => nodes[id];
doc.createElement = () => new Element();
doc.querySelector = selector => selector === 'dialog[open]' ? dialogs.find(dialog => dialog.open) : nodes[selector.slice(1)];
doc.querySelectorAll = selector => selector === 'dialog' ? dialogs : [];
doc.activeElement = nodes.scramble;
globalThis.document = doc;
let time = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => time }, configurable: true });

test('HUD preserves free play, arming, elapsed timing, solve freeze and replay', () => {
  const hud = new HUD();
  assert.equal(nodes.timer.textContent, '00:00.0');
  hud.userMove(); time = 4000; hud.update();
  assert.equal(nodes.moves.textContent, '1');
  assert.equal(nodes.timer.textContent, '00:00.0');
  hud.solved(); assert.equal(doc.body.dataset.solved, 'false');
  hud.scrambling(); hud.ready(); time = 5000; hud.userMove();
  time = 7234; hud.update(); assert.equal(nodes.timer.textContent, '00:02.2');
  hud.userMove(); hud.solved();
  assert.equal(doc.body.dataset.solved, 'true');
  assert.equal(nodes.scramble.textContent, 'Again');
  assert.equal(hasDialog(), false);
  assert.equal(nodes['solved-detail'].textContent, '2 moves, 2.2s.');
  time = 90000; hud.update(); assert.equal(nodes.timer.textContent, '00:02.2');
  let scrambles = 0;
  hud.bind(() => ({ scramble() { scrambles++; hud.scrambling(); }, reset() { hud.reset(); }, undo() {} }));
  nodes.scramble.click();
  assert.equal(scrambles, 1); assert.equal(doc.body.dataset.solved, 'false');
  assert.equal(nodes.scramble.textContent, 'Scramble');
  assert.equal(nodes.hint.classList.has('used'), true);
  assert.equal(nodes.moves.textContent, '0'); assert.equal(nodes.timer.textContent, '00:00.0');
  hud.setAvailability({ busy: true, canUndo: true });
  // Undo stays enabled while busy so rapid clicks can queue (the puzzle decides canUndo).
  assert.equal(nodes.scramble.disabled, true); assert.equal(nodes.undo.disabled, false);
  assert.equal(nodes.reset.disabled, false);
  hud.setAvailability({ busy: false, canUndo: true }); assert.equal(nodes.undo.disabled, false);
  hud.setAvailability({ busy: false, canUndo: false }); assert.equal(nodes.undo.disabled, true);
});

test('help traps both Tab directions and restores help button focus', () => {
  const first = new Element(), last = new Element();
  nodes['help-dialog'].replaceChildren(first, last);
  initDialogs(); nodes['open-help'].focus();
  openDialog(nodes['help-dialog']); assert.equal(hasDialog(), true); assert.equal(document.activeElement, first);
  const key = (name, shiftKey = false) => {
    const event = new Event('keydown', { cancelable: true });
    Object.assign(event, { key: name, shiftKey }); nodes['help-dialog'].dispatchEvent(event); return event;
  };
  assert.equal(key('Tab', true).defaultPrevented, true); assert.equal(document.activeElement, last);
  key('Tab'); assert.equal(document.activeElement, first);
  key('Escape'); assert.equal(hasDialog(), false); assert.equal(document.activeElement, nodes['open-help']);
  openDialog(nodes['help-dialog']); closeDialog(nodes['help-dialog']);
  assert.equal(document.activeElement, nodes['open-help']);
});

test('audio stays off by default and unsupported audio fails quietly', async () => {
  globalThis.window = {};
  const sound = new Sound(); assert.equal(sound.enabled, false);
  sound.click(); sound.solve();
  assert.equal(await sound.toggle(), false);
});

test('move labels use singular only for one', () => {
  for (const [count, label] of [[0, 'moves'], [1, 'move'], [2, 'moves'], [100, 'moves']]) assert.equal(moveLabel(count), label);
  const hud = new HUD(); hud.ready(); hud.userMove();
  assert.equal(nodes['move-label'].textContent, 'move');
  hud.solved();
  assert.match(nodes['solved-detail'].textContent, /^1 move, /);
  hud.reset();
  assert.equal(nodes['move-label'].textContent, 'moves');
});

test('HUD records only running armed solves, once, with the new-best headline', () => {
  const hud = new HUD();
  const recorded = [];
  hud.onSolve = solve => { recorded.push(solve); return true; };
  hud.userMove(); hud.solved();
  assert.equal(recorded.length, 0);
  hud.scrambling(); hud.ready(); hud.solved();
  assert.equal(recorded.length, 0);
  time = 100000; hud.userMove();
  time = 107399; hud.solved(); hud.solved();
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].time, 7399);
  assert.equal(recorded[0].moves, 1);
  assert.ok(Number.isSafeInteger(recorded[0].at));
  assert.equal(nodes['solved-detail'].textContent, '1 move, 7.3s. A new best.');
  hud.reset(); hud.solved();
  assert.equal(recorded.length, 1);
});
