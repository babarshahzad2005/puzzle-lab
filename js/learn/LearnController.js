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
    this.sequence = this.guidanceData.sequence; this.index = 0; this.half = null; this.offTrack = 0; this.rung = this.alwaysShow ? 4 : 0;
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
    // Same three-quarter view as the start ([6, 5, 7]): front plus right side, from above.
    const yaw = Math.atan2(world[0], world[2]) + Math.atan2(6, 7);
    const pitch = Math.max(c.pitch, .35);
    c.resetTo([Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch)], c.distance);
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
  // Track the player against the current plan. Mid-sequence the cube looks
  // "broken" by design, so never re-plan from there: a half turn may be done
  // as two quarters, and a stray turn asks for Undo instead of restarting.
  turned(move) {
    if (!this.active || this.preparing || !move.turns) return;
    this.view?.guidanceChanged();
    const expected = this.next;
    this.state = this.readState(this.puzzle);
    this.track(move, expected);
    this.present();
  }
  track(move, expected) {
    const same = Boolean(expected) && move.axis === expected.axis && move.layer === expected.layer;
    const previous = this.index > 0 ? physicalMove(this.sequence[this.index - 1], this.state?.frame) : null;
    if (move.source === 'undo') {
      if (this.offTrack) { this.offTrack--; return; }
      if (this.half != null && same) { this.half = null; return; }
      if (previous && move.axis === previous.axis && move.layer === previous.layer) {
        this.index--;
        // Undoing one quarter of a half turn leaves the other quarter applied.
        if (previous.turns === 2 && move.turns === 1) this.half = -move.direction;
        return;
      }
      if (this.index === 0) this.loadGuidance(); else this.offTrack = 1;
      return;
    }
    let progress = false;
    if (!this.offTrack && same && expected.turns === 2 && move.turns === 1) {
      if (this.half == null) { this.half = move.direction; return; }
      if (this.half === move.direction) { this.half = null; progress = true; }
      else { this.half = null; return; }
    } else if (!this.offTrack && this.half == null && same &&
      (move.turns === 2 ? expected.turns === 2 : expected.turns === 1 && move.direction === expected.direction)) progress = true;
    if (progress) {
      if (this.index + 1 < this.sequence.length) this.index++; else this.loadGuidance();
    } else if (this.index > 0 || this.half != null || this.offTrack) {
      this.offTrack = (this.offTrack || 0) + 1;
      // Far off the plan: accept the cube as it is and make a new plan.
      if (this.offTrack > 3) this.loadGuidance();
    } else this.loadGuidance();
  }
  get next() { return this.sequence[this.index] ? physicalMove(this.sequence[this.index], this.state?.frame) : null; }
  showMe() {
    if (this.busy() || !this.next || this.offTrack) return;
    this.view?.interrupt();
    // Half of a half turn already done: finish it with one more quarter.
    const move = this.half != null ? { ...this.next, turns: 1, direction: this.half } : this.next;
    this.puzzle.enqueue({ ...move, source: 'user' });
  }
  // The filled button: "Show me" while learning, "New scramble" once solved.
  primary() { if (this.step === 8) this.newScramble(); else if (this.offTrack) this.undo(); else if (!this.busy() && this.rung < 4) { this.rung = this.rungs().find(r => r > this.rung) || 4; this.present(); } else this.showMe(); }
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
    this.hud.buttons.scramble.textContent = solved ? 'New scramble' : this.offTrack ? 'Undo' : this.rung < 4 ? 'Hint' : 'Show me';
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
    if (this.offTrack) { put('#learn-turn', `That turn wasn't part of the move. Undo ${this.offTrack > 1 ? `${this.offTrack} turns` : 'it'} to continue.`); put('#learn-notation', ''); put('#learn-count', ''); }
    const algorithm = document.querySelector('#learn-algorithm');
    if (algorithm) {
      algorithm.hidden = this.rung < 3 || !g.algorithm;
      // Long multi-part sequences (step 7) show only the part being played.
      const part = g.parts?.filter(p => p.start <= this.index).at(-1);
      const shown = part?.algorithm ?? g.algorithm;
      put('#learn-algorithm-name', shown?.name || '');
      const begin = part ? part.start : g.algorithmStart ?? this.sequence.length;
      const finish = part ? part.start + part.algorithm.moves.length * part.repetitions : this.sequence.length;
      // Repeated algorithms show one round of chips and a round counter.
      const rounds = part ? part.repetitions : g.repetitions || 1;
      const length = Math.max(1, Math.round((finish - begin) / rounds));
      const round = Math.min(rounds - 1, Math.max(0, Math.floor((this.index - begin) / length)));
      const start = begin + round * length, end = rounds > 1 ? start + length : finish;
      put('#learn-repeat', rounds > 1 ? `Round ${round + 1} of ${rounds}.` : part ? '' : g.algorithm?.repeat || '');
      const tokens = this.sequence.slice(start, end).map(t => viewToken(physicalMove(t, this.state.frame), yaw, pitch));
      const key = `${tokens.join(' ')}/${this.index}/${start}`;
      if (algorithm.dataset.key !== key) {
        algorithm.dataset.key = key;
        document.querySelector('#learn-chips').replaceChildren(...tokens.map((t, i) => {
          const chip = document.createElement('span'); chip.textContent = t;
          chip.className = i + start === this.index ? 'current' : i + start < this.index ? 'done' : 'upcoming'; return chip;
        }));
      }
      put('#learn-setup', this.rung >= 3 && this.index < start && g.algorithm ? `First: turn the top ${token.endsWith('2') ? 'twice' : token.endsWith("'") ? 'right' : 'left'}.` : '');
      const frontMove = physicalMove(g.front || 'F', this.state.frame);
      const aligned = viewToken(frontMove, yaw, 0)[0] === 'F';
      document.querySelector('#learn-align').hidden = !g.algorithm || aligned;
      put('#learn-facing', `Turn the view so ${{ F: 'green', B: 'blue', R: 'orange', L: 'red' }[g.front || 'F']} faces you.`);
    }
    this.view?.setTeaching?.(g.focus, this.state.frame, this.rung);
    this.view?.update(dt, this.rung >= 4 && !this.offTrack ? this.next : null, this.step, this.busy());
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
