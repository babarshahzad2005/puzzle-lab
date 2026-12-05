import * as progress from './progress.js';
import { guide, lessons, practiceScript } from './method.js';

// Release guard: if an update swapped this module in under a page from the
// previous release, that page lacks the elements this code needs. Reload once
// so page and modules come from the same release.
let reloading = false;
if (typeof document !== 'undefined' && !document.querySelector('#learn-mode-actions')) {
  let last = 0; try { last = Number(sessionStorage.getItem('puzzle-lab:release-reload')) || 0; } catch {}
  if (Date.now() - last > 60000) {
    try { sessionStorage.setItem('puzzle-lab:release-reload', String(Date.now())); } catch {}
    reloading = true; location.reload();
  }
}
import { openDialog, closeDialog } from '../ui/dialogs.js';
import { fromPuzzle, physicalMove, normals } from './cubeState.js';
import { currentStep, nextMoves, steps } from './beginnerSolver.js';
import { viewFaces, viewToken, instruction } from './viewInstructions.js';

export class LearnController {
  constructor(hud, { readState = fromPuzzle, solve, guidance = guide } = {}) {
    Object.assign(this, { hud, readState, solve, guidance, active: false, sequence: [], index: 0 });
  }
  observeStep(step) {
    const old = this.attempt;
    if (old?.step === step) return;
    if (old && step > old.step && !this.undoing && !this.done && this.mode !== 'test') {
      const result = progress.recordStep(old.step, { hints: old.hints, moves: old.moves });
      if (this.mode === 'practice' && old.step === this.practiceStep) {
        this.done = true;
        this.result = result.learnedNow ? `Step ${old.step} learned.` : old.hints <= 1 ? 'Step done — clean.' : 'Step done — with hints.';
      }
    }
    this.attempt = step < 8 ? { step, hints: this.alwaysShow ? 4 : 0, moves: 0 } : null;
  }
  noteHint() { if (this.attempt) this.attempt.hints = Math.max(this.attempt.hints, this.rung); }
  loadGuidance() {
    this.guidanceData = this.solve ? { step: currentStep(this.state), sequence: this.solve(this.state), hints: [] } : this.guidance(this.state);
    this.sequence = this.guidanceData.sequence; this.index = 0; this.half = null; this.offTrack = 0; this.rung = this.alwaysShow ? 4 : 0;
    if (!this.rungs().length) this.rung = 4;
    this.observeStep(this.guidanceData.step);
    this.noteHint();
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
    this.noteHint();
    this.present();
  }
  faceIt() {
    const c = this.puzzle.ctx.controls, n = normals[this.guidanceData.front || 'F'];
    const frame = this.state.frame || [[1,0,0],[0,1,0],[0,0,1]];
    const world = n.map((_, i) => frame.reduce((sum, axis, j) => sum + axis[i]*n[j], 0));
    // Match the starting azimuth so the front and right faces are both visible.
    const yaw = Math.atan2(world[0], world[2]) + Math.atan2(6, 7);
    const pitch = c.pitch;
    c.resetTo([Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch)], c.distance);
  }
  attach(puzzle, view) {
    if (reloading) return; // the page is about to reload into the matching release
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
    document.querySelector('#learn-lessons').onclick = () => this.openLessons();
    this.newScramble();
  }
  leave() {
    closeDialog(document.querySelector('#learn-lessons-dialog'));
    this.mode = null; this.done = false; this.attempt = null;
    document.body.dataset.learnMode = ''; document.body.dataset.learnDone = '';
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
    const busy = this.busy();
    document.querySelector('#learn-lessons').disabled = busy || (this.mode === 'test' && !this.done);
    this.hud.buttons.scramble.disabled = busy || (!this.mode && this.step !== 8 && !this.sequence[this.index]);
    this.hud.buttons.undo.disabled = this.done || !this.puzzle.canUndo();
    this.hud.buttons.reset.disabled = busy;
  }
  newScramble(mode = null) {
    if (this.busy()) return;
    this.mode = mode; this.done = false; this.result = ''; this.attempt = null; this.testMoves = 0;
    this.view?.clearPreview();
    this.preparing = true; this.sequence = []; this.index = 0; this.step = null;
    this.puzzle.reset();
    // Rotate the initial cube so white is physically underneath. Outer turns
    // leave centres fixed; later slice/whole-cube turns are read via centres.
    this.puzzle.enqueue({ axis: 'z', layer: null, direction: 1, turns: 2, source: 'scramble' });
    while (this.busy()) this.puzzle.update(1);
    if (mode === 'practice') {
      const frame = this.readState(this.puzzle).frame;
      for (const token of practiceScript(this.practiceStep).moves) {
        this.puzzle.enqueue({ ...physicalMove(token, frame), source: 'scramble' });
        while (this.busy()) this.puzzle.update(1);
      }
    } else this.puzzle.scramble();
    while (this.busy()) this.puzzle.update(1);
    this.preparing = false;
    this.started = Date.now();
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
    if (this.done) return;
    if (this.mode === 'test') {
      if (move.source !== 'undo') this.testMoves++;
      if (currentStep(this.state) === 8) {
        this.done = true; this.seconds = Math.max(0, Date.now() - this.started) / 1000;
        this.puzzle.queue.length = 0;
        progress.recordTest({ passed: true, moves: this.testMoves, seconds: this.seconds });
      }
      this.present(); return;
    }
    if (this.attempt && move.source !== 'undo') this.attempt.moves++;
    this.undoing = move.source === 'undo';
    this.track(move, expected);
    if (this.done) this.puzzle.queue.length = 0;
    this.undoing = false;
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
    if (this.done || this.mode === 'test' || this.busy() || !this.next || this.offTrack) return;
    this.rung = 4; this.noteHint();
    this.view?.interrupt();
    // Half of a half turn already done: finish it with one more quarter.
    const move = this.half != null ? { ...this.next, turns: 1, direction: this.half } : this.next;
    this.puzzle.enqueue({ ...move, source: 'user' });
  }
  primary() {
    if (this.busy()) return;
    if (this.mode === 'test') {
      if (this.done) location.hash = '#3';
      else this.confirmGiveUp();
    } else if (this.mode === 'practice' && this.done) {
      this.practice(this.practiceStep);
    } else if (this.step === 8) {
      if (progress.summary(progress.load()).learned === 7) this.startTest();
      else this.newScramble();
    } else if (this.offTrack) {
      this.undo();
    } else if (this.rung < 4) {
      this.rung = this.rungs().find(r => r > this.rung) || 4;
      this.noteHint();
      this.present();
    } else {
      this.showMe();
    }
  }
  undo() { if (this.done) return; this.view?.interrupt(); this.puzzle.undo(); }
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
    if (!this.mode && !this.step) return; // mid-setup: no step yet
    const copy = document.querySelector('#default-headline');
    copy.querySelector('h1').textContent = this.mode === 'test' ? this.done ? 'You can solve the cube.' : 'Final test.' : this.mode === 'practice' ? `Practise step ${this.practiceStep}.` : this.step === 8 ? 'Solved.' : `Step ${this.step} of 7.`;
    const lines = this.mode === 'test' ? this.done ? [`Solved in ${this.testMoves} moves.`, ''] : ['Solve it on your own.', 'No hints.'] : this.mode === 'practice' ? lessons[this.practiceStep - 1].lines : this.step === 8 ? ['You solved the cube.', 'Now race it in Cube.'] : steps[this.step-1];
    copy.querySelector('p').replaceChildren(...lines.map(text => { const span = document.createElement('span'); span.textContent = text; return span; }));
  }
  present() {
    if (!this.active || this.preparing) return;
    document.body.dataset.learnMode = this.mode || '';
    document.body.dataset.learnDone = String(Boolean(this.done));
    document.querySelector('#learn-instruction').setAttribute('aria-live', this.mode === 'test' && !this.done ? 'off' : 'polite');
    this.writeHeadline();
    this.modeUI();
    document.body.dataset.solved = 'false';
    document.querySelector('#default-headline').setAttribute('aria-hidden', 'false');
    document.querySelector('#result-headline').setAttribute('aria-hidden', 'true');
    this.hud.status.textContent = this.step === 8 || (this.mode === 'test' && this.done) ? 'Solved' : 'Ready';
    const solved = this.step === 8;
    this.hud.buttons.scramble.textContent = this.mode === 'test' ? this.done ? 'Race it in Cube' : 'Give up' : this.done ? 'Again' : solved ? Object.values(progress.load().steps).every(s => s.learned) ? 'Take the final test' : 'New scramble' : this.offTrack ? 'Undo' : this.rung < 4 ? 'Hint' : 'Show me';
    this.hud.buttons.reset.textContent = 'New scramble';
    this.hud.buttons.reset.hidden = solved || Boolean(this.mode);
    this.hud.buttons.undo.hidden = false;
    this.update(); this.availability();
  }
  update(dt = 0) {
    if (!this.active || !this.state) return;
    const put = (id, value) => {
      const el = document.querySelector(id);
      if (el && el.textContent !== value) el.textContent = value;
    };
    if (this.mode === 'test') {
      this.view?.setTeaching?.(null, this.state.frame, 0);
      this.view?.update(dt, null, 8, true);
      put('#learn-turn', `${this.testMoves} ${this.testMoves === 1 ? 'move' : 'moves'} · ${this.hud.format(this.done ? this.seconds * 1000 : Date.now() - this.started)}`);
      put('#learn-notation', '');
      put('#learn-count', '');
      return;
    }
    const { yaw = 0, pitch = 0 } = this.puzzle.ctx.controls;
    const token = this.next ? viewToken(this.next, yaw, pitch) : '';
    const text = token ? instruction(token) : '';
    const g = this.guidanceData || {};
    put('#learn-stage', g.stage?.title || '');
    put('#learn-spot', g.case?.spot ? `Spot: ${g.case.spot}` : '');
    const preview = this.rung >= 4 && !this.offTrack;
    const prompt = this.offTrack
      ? `That turn wasn't part of the move. Undo ${this.offTrack > 1 ? `${this.offTrack} turns` : 'it'} to continue.`
      : preview ? text : g.hints?.[this.rung - 1] || '';
    put('#learn-turn', prompt);
    put('#learn-notation', preview ? token : '');
    put('#learn-count', preview && token ? `${this.index + 1} of ${this.sequence.length}` : '');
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
      put('#learn-setup', this.rung >= 3 && this.index < begin && g.algorithm && token ? `First: ${text[0].toLowerCase()}${text.slice(1)}` : '');
      const frontMove = physicalMove(g.front || 'F', this.state.frame);
      const aligned = viewToken(frontMove, yaw, 0)[0] === 'F';
      document.querySelector('#learn-align').hidden = !g.algorithm || aligned;
      put('#learn-facing', `Turn the view so ${{ F: 'green', B: 'blue', R: 'orange', L: 'red' }[g.front || 'F']} faces you.`);
    }
    this.view?.setTeaching?.(this.done ? null : g.focus, this.state.frame, this.rung);
    this.view?.update(dt, preview && !this.done ? this.next : null, this.done ? 8 : this.step, this.busy());
  }
  button(label, action) {
    const b = document.createElement('button'); b.textContent = label; b.onclick = action; return b;
  }
  practice(step) {
    if (this.busy()) return;
    closeDialog(document.querySelector('#learn-lessons-dialog'));
    this.practiceStep = step;
    this.newScramble('practice');
    document.querySelector('#viewport canvas').focus();
  }
  startTest() {
    if (this.busy()) return;
    closeDialog(document.querySelector('#learn-lessons-dialog'));
    this.newScramble('test');
    document.querySelector('#viewport canvas').focus();
  }
  confirmGiveUp() {
    const el = document.querySelector('#learn-mode-actions');
    const cancel = this.button('No', () => {
      this.present();
      document.querySelector('#viewport canvas').focus();
    });
    el.replaceChildren('Give up? ', this.button('Yes', () => {
      progress.recordTest({ passed: false }); this.mode = null; this.done = false; this.attempt = null; this.refresh();
      document.querySelector('#viewport canvas').focus();
    }), cancel);
    cancel.focus();
  }
  modeUI() {
    const line = document.querySelector('#learn-result');
    if (!line) return;
    let status = '';
    if (this.mode === 'practice') {
      const item = progress.load().steps[this.practiceStep];
      status = this.result || (item.learned ? 'Practice · Learned' : `Practice · ${item.clean} of 3 clean`);
    }
    if (line.textContent !== status) line.textContent = status;
    const actions = document.querySelector('#learn-mode-actions'); actions.replaceChildren();
    if (this.mode === 'practice' && this.done && this.practiceStep < 7) actions.append(this.button('Next step', () => this.practice(this.practiceStep + 1)));
    if (this.mode) actions.append(this.button('Back to Learn', () => this.newScramble()));
  }
  openLessons() {
    const p = progress.load();
    const rows = lessons.map(lesson => {
      const row = document.createElement('li'), title = document.createElement('p'); title.textContent = lesson.title; row.append(title);
      for (const a of lesson.algorithms) { const line = document.createElement('p'); line.textContent = `${a.name}: ${a.moves.join(' ')}`; row.append(line); }
      const status = document.createElement('span'), item = p.steps[lesson.step];
      status.className = item.learned ? 'learn-status learned' : 'learn-status';
      status.textContent = item.learned ? 'Learned' : item.practised ? `${item.clean} of 3 clean` : '';
      const button = this.button('Practise', () => this.practice(lesson.step)); button.setAttribute('aria-label', `Practise step ${lesson.step}`); row.append(status, button); return row;
    });
    document.querySelector('#learn-lesson-list').replaceChildren(...rows);
    const footer = document.querySelector('#learn-progress-actions');
    const reset = this.button('Reset progress', () => footer.replaceChildren('Reset all progress? ', this.button('Yes', () => { progress.reset(); this.openLessons(); }), this.button('No', () => this.openLessons())));
    const testLabel = p.test.best ? `Passed · ${p.test.best.moves} moves` : p.test.passed ? 'Passed · Take the test again' : 'Take the test';
    footer.replaceChildren(this.button(testLabel, () => this.startTest()), reset);
    openDialog(document.querySelector('#learn-lessons-dialog'));
  }
  onKeyDown(event) {
    if (!this.active) return false;
    if (event.target?.closest?.('button, input, textarea, select, [contenteditable]')) return false;
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return false;
    if (event.code === 'Space' && (!event.target || event.target === document.body || event.target.tagName === 'CANVAS')) { event.preventDefault(); this.primary(); return true; }
    if (this.done) return false;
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
