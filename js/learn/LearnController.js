import { guide, lessons } from './method.js';
import { openDialog, closeDialog } from '../ui/dialogs.js';
import { fromPuzzle, physicalMove, normals } from './cubeState.js';
import { currentStep, nextMoves, steps } from './beginnerSolver.js';
import { viewFaces, viewToken, instruction } from './viewInstructions.js';

export class LearnController {
  constructor(hud, { readState = fromPuzzle, solve, guidance = guide } = {}) {
    Object.assign(this, { hud, readState, solve, guidance, active: false, sequence: [], index: 0 });
  }
  loadGuidance() {
    this.guidanceData = this.solve ? { step: currentStep(this.state), sequence: this.solve(this.state), hints: [] } : this.guidance(this.state);
    this.sequence = this.guidanceData.sequence; this.index = 0; this.rung = this.alwaysShow ? 4 : 0;
    if (!this.rungs().length) this.rung = 4;
    this.setStep(this.guidanceData.step);
  }
  rungs() {
    const g = this.guidanceData || {};
    return [g.hints?.[0] || g.focus ? 1 : 0, g.hints?.[1] || g.focus?.target ? 2 : 0,
      g.hints?.[2] || g.algorithm ? 3 : 0].filter(Boolean);
  }
  setAlwaysShow(value) {
    this.alwaysShow = value;
    try { localStorage.setItem('learn-always-turn', String(value)); } catch {}
    this.rung = value || !this.rungs().length ? 4 : 0;
    this.present();
  }
  faceIt() {
    const c = this.puzzle.ctx.controls, n = normals[this.guidanceData.front || 'F'];
    const frame = this.state.frame || [[1,0,0],[0,1,0],[0,0,1]];
    const world = n.map((_, i) => frame.reduce((sum, axis, j) => sum + axis[i]*n[j], 0));
    const yaw = Math.atan2(world[0], world[2]);
    c.resetTo([Math.sin(yaw)*Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(yaw)*Math.cos(c.pitch)], c.distance);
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
    try { this.alwaysShow = localStorage.getItem('learn-always-turn') === 'true'; } catch { this.alwaysShow = false; }
    const toggle = document.querySelector('#learn-always');
    toggle.checked = this.alwaysShow;
    toggle.onchange = () => this.setAlwaysShow(toggle.checked);
    document.querySelector('#learn-face').onclick = () => this.faceIt();
    document.querySelector('#learn-lessons').onclick = () => {
      const rows = lessons.map(lesson => {
        const row = document.createElement('li'); row.dataset.step = lesson.step;
        const title = document.createElement('p'); title.textContent = lesson.title; row.append(title);
        for (const algorithm of lesson.algorithms) {
          const line = document.createElement('p'); line.textContent = `${algorithm.name}: ${algorithm.moves.join(' ')}`; row.append(line);
        }
        return row;
      });
      document.querySelector('#learn-lesson-list').replaceChildren(...rows);
      openDialog(document.querySelector('#learn-lessons-dialog'));
    };
    this.newScramble();
  }
  leave() {
    closeDialog(document.querySelector('#learn-lessons-dialog'));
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
    this.loadGuidance();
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
    else { this.loadGuidance(); }
    this.present();
  }
  get next() { return this.sequence[this.index] ? physicalMove(this.sequence[this.index], this.state?.frame) : null; }
  showMe() { if (!this.busy() && this.next) { this.view?.interrupt(); this.puzzle.enqueue({ ...this.next, source: 'user' }); } }
  // The filled button: "Show me" while learning, "New scramble" once solved.
  primary() { if (this.step === 8) this.newScramble(); else if (!this.busy() && this.rung < 4) { this.rung = this.rungs().find(r => r > this.rung) || 4; this.present(); } else this.showMe(); }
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
    this.hud.buttons.scramble.textContent = solved ? 'New scramble' : this.rung < 4 ? 'Hint' : 'Show me';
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
    if (line.dataset.token !== token || line.dataset.index !== String(this.index) || this.rung >= 4) {
      line.dataset.token = token; line.dataset.index = String(this.index);
      document.querySelector('#learn-turn').textContent = text;
      document.querySelector('#learn-notation').textContent = token;
      document.querySelector('#learn-count').textContent = token ? `${this.index+1} of ${this.sequence.length}` : '';
    }
    const g = this.guidanceData || {};
    const put = (id, text) => { const el = document.querySelector(id); if (el && el.textContent !== text) el.textContent = text; };
    put('#learn-stage', g.stage?.title || '');
    put('#learn-spot', g.case?.spot ? `Spot: ${g.case.spot}` : '');
    if (this.rung < 4) { put('#learn-turn', g.hints?.[this.rung - 1] || ''); put('#learn-notation', ''); put('#learn-count', ''); }
    const algorithm = document.querySelector('#learn-algorithm');
    if (algorithm) {
      algorithm.hidden = this.rung < 3 || !g.algorithm;
      put('#learn-algorithm-name', g.algorithm?.name || '');
      put('#learn-repeat', g.algorithm?.repeat || '');
      const start = g.algorithmStart ?? this.sequence.length;
      const tokens = this.sequence.slice(start).map(t => viewToken(physicalMove(t, this.state.frame), yaw, pitch));
      const key = `${tokens.join(' ')}/${this.index}/${start}`;
      if (algorithm.dataset.key !== key) {
        algorithm.dataset.key = key;
        document.querySelector('#learn-chips').replaceChildren(...tokens.map((t, i) => {
          const chip = document.createElement('span'); chip.textContent = t;
          chip.className = i + start === this.index ? 'current' : i + start < this.index ? 'done' : 'upcoming'; return chip;
        }));
      }
      put('#learn-setup', this.index < start && g.algorithm ? `First: turn the top ${token.endsWith('2') ? 'twice' : token.endsWith("'") ? 'right' : 'left'}.` : '');
      const frontMove = physicalMove(g.front || 'F', this.state.frame);
      const aligned = viewToken(frontMove, yaw, 0)[0] === 'F';
      document.querySelector('#learn-align').hidden = !g.algorithm || aligned;
      put('#learn-facing', `Turn the view so ${{ F: 'green', B: 'blue', R: 'red', L: 'orange' }[g.front || 'F']} faces you.`);
    }
    this.view?.setTeaching?.(g.focus, this.state.frame, this.rung);
    this.view?.update(dt, this.rung >= 4 ? this.next : null, this.step, this.busy());
  }
  onKeyDown(event) {
    if (event.target?.closest?.('button, input, textarea, select, [contenteditable]')) return false;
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
