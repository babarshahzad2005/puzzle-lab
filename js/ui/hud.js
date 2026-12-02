import { formatTime } from '../stats/statsMath.js';

export const moveLabel = count => count === 1 ? 'move' : 'moves';

export class HUD {
  constructor() {
    this.timer = document.querySelector('#timer');
    this.counter = document.querySelector('#moves');
    this.status = document.querySelector('#status');
    this.buttons = Object.fromEntries(['scramble', 'reset', 'undo'].map(id => [id, document.getElementById(id)]));
    this.reset();
  }
  bind(getPuzzle) {
    for (const action of Object.keys(this.buttons)) this.buttons[action].addEventListener('click', () => getPuzzle()?.[action]());
    this.buttons.reset.disabled = false;
  }
  showResult(solved) {
    document.body.dataset.solved = String(solved);
    document.querySelector('#default-headline').setAttribute('aria-hidden', String(solved));
    document.querySelector('#result-headline').setAttribute('aria-hidden', String(!solved));
    this.buttons.scramble.textContent = solved ? 'Again' : 'Scramble';
    this.onPresent?.();
  }
  reset() {
    this.elapsed = 0;
    this.startedAt = null;
    this.armed = false;
    this.moves = 0;
    this.showResult(false);
    this.status.textContent = 'Free play';
    this.counter.textContent = '0';
    document.querySelector('#move-label').textContent = moveLabel(0);
    this.update();
    document.dispatchEvent(new CustomEvent('puzzle:reset'));
  }
  scrambling() { this.reset(); this.status.textContent = 'Scrambling'; }
  ready() { this.armed = true; this.status.textContent = 'Ready'; }
  userMove() {
    this.showResult(false);
    document.querySelector('#hint').classList.add('used');
    if (!this.armed) this.status.textContent = 'Free play';
    if (this.armed && this.startedAt === null) {
      this.startedAt = Date.now();
      this.status.textContent = 'Solving';
    }
    this.setMoves(this.moves + 1);
    document.dispatchEvent(new CustomEvent('puzzle:user-move'));
  }
  // Undo takes a move back; it never starts the timer.
  undoMove() {
    this.showResult(false);
    this.setMoves(Math.max(0, this.moves - 1));
    document.dispatchEvent(new CustomEvent('puzzle:user-move'));
  }
  setMoves(count) {
    this.moves = count;
    this.counter.textContent = String(count);
    document.querySelector('#move-label').textContent = moveLabel(count);
  }
  solved() {
    if (!this.armed || this.startedAt === null) return;
    this.elapsed = Date.now() - this.startedAt;
    this.startedAt = null;
    this.armed = false;
    this.update();
    this.status.textContent = 'Solved';
    const newBest = this.onSolve?.({ time: this.elapsed, moves: this.moves, at: Date.now() });
    document.querySelector('#solved-detail').textContent = `${this.moves} ${moveLabel(this.moves)}, ${formatTime(this.elapsed)}.${newBest ? ' A new best.' : ''}`;
    this.showResult(true);
    document.dispatchEvent(new CustomEvent('puzzle:solved'));
  }
  format(ms, compact = false) {
    if (compact) return formatTime(ms);
    const tenths = Math.floor(ms / 100);
    return `${String(Math.floor(tenths / 600)).padStart(2, '0')}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
  }
  update() {
    const value = this.format(this.startedAt === null ? this.elapsed : Date.now() - this.startedAt);
    if (this.timer.textContent !== value) this.timer.textContent = value;
  }
  setAvailability({ busy, canUndo }) {
    this.buttons.scramble.disabled = busy;
    // Undo stays clickable during undo animations so rapid clicks queue up.
    this.buttons.undo.disabled = !canUndo;
    document.dispatchEvent(new CustomEvent('puzzle:availability'));
  }
}
