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
      this.startedAt = performance.now();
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
    this.elapsed = performance.now() - this.startedAt;
    this.startedAt = null;
    this.armed = false;
    this.update();
    this.status.textContent = 'Solved';
    document.querySelector('#solved-detail').textContent = `${this.moves} ${moveLabel(this.moves)}, ${this.format(this.elapsed, true)}.`;
    this.showResult(true);
    document.dispatchEvent(new CustomEvent('puzzle:solved'));
  }
  format(ms, compact = false) {
    const tenths = Math.floor(ms / 100);
    if (compact && tenths < 600) return `${Math.floor(tenths / 10)}.${tenths % 10}s`;
    if (compact) return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
    return `${String(Math.floor(tenths / 600)).padStart(2, '0')}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
  }
  update() {
    const value = this.format(this.startedAt === null ? this.elapsed : performance.now() - this.startedAt);
    if (this.timer.textContent !== value) this.timer.textContent = value;
  }
  setAvailability({ busy, canUndo }) {
    this.buttons.scramble.disabled = busy;
    // Undo stays clickable during undo animations so rapid clicks queue up.
    this.buttons.undo.disabled = !canUndo;
    document.dispatchEvent(new CustomEvent('puzzle:availability'));
  }
}
