import { fromPuzzle, physicalMove, normals } from './cubeState.js';
import { currentStep, nextMoves, steps } from './beginnerSolver.js';
import { viewFaces, viewToken, instruction } from './viewInstructions.js';

export class LearnController {
  constructor(hud, { readState = fromPuzzle, solve = nextMoves } = {}) {
    Object.assign(this, { hud, readState, solve, active: false, sequence: [], index: 0 });
  }
  attach(puzzle, view) {
    this.active = true; this.puzzle = puzzle; this.view = view;
    this.originalContext = puzzle.ctx;
    // Learn has no timing/statistics lifecycle, including during manual turns.
    puzzle.ctx = { ...puzzle.ctx, hud: {
      reset: () => this.hud.reset(), scrambling() {}, ready() {}, solved() {},
      userMove: () => document.dispatchEvent(new CustomEvent('puzzle:user-move')),
      undoMove: () => document.dispatchEvent(new CustomEvent('puzzle:user-move')),
      setAvailability: () => this.availability(),
    } };
    puzzle.onTurn = move => this.turned(move);
    document.body.dataset.learn = 'true';
    this.newScramble();
  }
  leave() {
    this.active = false;
    if (this.puzzle) { this.puzzle.onTurn = null; this.puzzle.ctx = this.originalContext; }
    this.view?.dispose(); this.view = null; this.puzzle = null;
    document.body.dataset.learn = 'false';
    this.hud.buttons.reset.textContent = 'Reset';
    this.hud.buttons.reset.disabled = false;
  }
  busy() { return Boolean(this.puzzle?.active || this.puzzle?.drag || this.puzzle?.queue.length); }
  availability() {
    if (!this.active) return;
    this.hud.buttons.scramble.disabled = this.busy() || (this.step !== 8 && !this.sequence[this.index]);
    this.hud.buttons.undo.disabled = !this.puzzle.canUndo();
    this.hud.buttons.reset.disabled = this.busy();
  }
  newScramble() {
    if (this.busy()) return;
    this.view?.clearPreview();
    this.preparing = true; this.sequence = []; this.index = 0; this.step = null;
    this.puzzle.reset();
    // Rotate the initial cube so white is physically underneath. Outer turns
    // leave centres fixed; later slice/whole-cube turns are read via centres.
    this.puzzle.enqueue({ axis: 'z', layer: null, direction: 1, turns: 2, source: 'scramble' });
    while (this.busy()) this.puzzle.update(1);
    this.puzzle.scramble();
    while (this.busy()) this.puzzle.update(1);
    this.preparing = false;
    this.refresh();
  }
  refresh() {
    this.view?.guidanceChanged();
    this.state = this.readState(this.puzzle);
    this.sequence = this.solve(this.state); this.index = 0;
    this.setStep(currentStep(this.state));
    this.present();
  }
  turned(move) {
    if (!this.active || this.preparing || !move.turns) return;
    this.view?.guidanceChanged();
    const expected = this.next;
    // Always reread transforms; never infer the state from history or the plan.
    this.state = this.readState(this.puzzle);
    const exact = move.source !== 'undo' && expected && ['axis','layer','turns'].every(k => move[k] === expected[k]) &&
      (move.turns === 2 || move.direction === expected.direction);
    if (exact && this.index + 1 < this.sequence.length) this.index++;
    else { this.sequence = this.solve(this.state); this.index = 0; this.setStep(currentStep(this.state)); }
    this.present();
  }
  get next() { return this.sequence[this.index] ? physicalMove(this.sequence[this.index], this.state?.frame) : null; }
  showMe() { if (!this.busy() && this.next) { this.view?.interrupt(); this.puzzle.enqueue({ ...this.next, source: 'user' }); } }
  // The filled button: "Show me" while learning, "New scramble" once solved.
  primary() { if (this.step === 8) this.newScramble(); else this.showMe(); }
  undo() { this.view?.interrupt(); this.puzzle.undo(); }
  setStep(step) {
    if (this.step === step) return;
    const previous = this.step; this.step = step;
    const copy = document.querySelector('#default-headline');
    if (previous && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      const outgoing = copy.cloneNode(true); outgoing.removeAttribute('id');
      outgoing.className = 'headline-copy size-outgoing'; outgoing.setAttribute('aria-hidden', 'true');
      copy.parentNode.append(outgoing);
      outgoing.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 }).onfinish = () => outgoing.remove();
      copy.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    }
    this.writeHeadline();
    document.dispatchEvent(new CustomEvent('stats:layout'));
    if (step === 8 && previous) document.dispatchEvent(new CustomEvent('puzzle:solved'));
  }
  writeHeadline() {
    const copy = document.querySelector('#default-headline');
    copy.querySelector('h1').textContent = this.step === 8 ? 'Solved.' : `Step ${this.step} of 7.`;
    const lines = this.step === 8 ? ['You solved the cube.', 'Now race it in Cube.'] : steps[this.step-1];
    copy.querySelector('p').replaceChildren(...lines.map(text => { const span = document.createElement('span'); span.textContent = text; return span; }));
  }
  present() {
    if (!this.active) return;
    document.body.dataset.solved = 'false';
    document.querySelector('#default-headline').setAttribute('aria-hidden', 'false');
    document.querySelector('#result-headline').setAttribute('aria-hidden', 'true');
    this.hud.status.textContent = this.step === 8 ? 'Solved' : 'Ready';
    const solved = this.step === 8;
    this.hud.buttons.scramble.textContent = solved ? 'New scramble' : 'Show me';
    this.hud.buttons.reset.textContent = 'New scramble';
    this.hud.buttons.reset.hidden = solved;
    this.hud.buttons.undo.hidden = false;
    this.update(); this.availability();
  }
  update(dt = 0) {
    if (!this.active || !this.state) return;
    const { yaw = 0, pitch = 0 } = this.puzzle.ctx.controls;
    const token = this.next ? viewToken(this.next, yaw, pitch) : '';
    const text = token ? instruction(token) : '';
    const line = document.querySelector('#learn-instruction');
    if (line.dataset.token !== token || line.dataset.index !== String(this.index)) {
      line.dataset.token = token; line.dataset.index = String(this.index);
      document.querySelector('#learn-turn').textContent = text;
      document.querySelector('#learn-notation').textContent = token;
      document.querySelector('#learn-count').textContent = token ? `${this.index+1} of ${this.sequence.length}` : '';
    }
    this.view?.update(dt, this.next, this.step, this.busy());
  }
  onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return false;
    if (event.code === 'Space') { event.preventDefault(); this.primary(); return true; }
    const face = event.code.replace('Key', '');
    if (!normals[face]) return false;
    event.preventDefault();
    if (!this.puzzle.scrambling && !this.puzzle.drag) {
      this.view?.interrupt();
      const { yaw, pitch } = this.puzzle.ctx.controls;
      this.puzzle.enqueue({ ...physicalMove(viewFaces(yaw,pitch)[face] + (event.shiftKey ? "'" : '')), source: 'user' });
    }
    return true;
  }
}
