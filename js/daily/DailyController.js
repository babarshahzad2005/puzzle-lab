import { dateKey, dayNumber, puzzleForDay, seedFromDateKey, seededRng, streak,
  puzzleLabel, dailyTime, shareText, msUntilLocalMidnight } from './dailyMath.js';
import { createDailyStore } from './dailyStore.js';

export class DailyController {
  constructor(hud, store = createDailyStore(), now = () => new Date()) {
    Object.assign(this, { hud, store, now, active: false });
  }
  prepare() {
    const date = this.now();
    this.key = dateKey(date);
    this.n = dayNumber(date);
    this.puzzleId = puzzleForDay(this.n);
    this.practice = false;
    this.result = this.store.read().results[this.key];
    this.completed = Boolean(this.result);
    return this.puzzleId;
  }
  get locked() { return this.active && (this.completed || this.n < 1); }
  attach(puzzle) {
    this.active = true;
    this.puzzle = puzzle;
    if (this.result) {
      this.hud.elapsed = this.result.time;
      this.hud.setMoves(this.result.moves);
      this.hud.status.textContent = 'Solved';
      this.hud.update();
    } else if (this.n >= 1) this.restart();
    this.present();
  }
  leave() {
    this.active = false;
    clearTimeout(this.copyTimeout);
    document.body.dataset.daily = 'false';
    for (const id of ['daily-practice', 'daily-countdown', 'daily-next', 'daily-share-field']) document.getElementById(id).hidden = true;
    this.hud.buttons.reset.hidden = false;
    this.hud.buttons.undo.hidden = false;
  }
  restart(practice = this.practice) {
    clearTimeout(this.copyTimeout);
    document.querySelector('#daily-share-field').hidden = true;
    this.practice = practice;
    this.completed = false;
    this.puzzle.reset();
    this.puzzle.scramble(seededRng(seedFromDateKey(this.key)));
    // Finish the existing scramble lifecycle before the next rendered frame.
    while (this.puzzle.active || this.puzzle.queue.length) this.puzzle.update(1);
    this.present();
    document.dispatchEvent(new CustomEvent('stats:layout'));
  }
  record(solve) {
    const result = { n: this.n, puzzleId: this.puzzleId, time: solve.time, moves: solve.moves };
    // A solve crossing midnight is no longer today's official attempt.
    this.practice ||= dateKey(this.now()) !== this.key;
    this.store.record(this.key, result, { practice: this.practice });
    this.result = this.store.read().results[this.key] ?? this.result;
    this.practiceResult = result;
    this.completed = true;
    return false;
  }
  counts() {
    const data = this.store.read();
    const counts = streak(data.results, dateKey(this.now()));
    return { current: counts.current, best: Math.max(counts.best, data.bestStreak) };
  }
  present() {
    if (!this.active) return;
    document.body.dataset.daily = 'true';
    document.body.dataset.solved = String(this.completed);
    document.querySelector('#default-headline').setAttribute('aria-hidden', String(this.completed));
    document.querySelector('#result-headline').setAttribute('aria-hidden', String(!this.completed));
    const copy = document.querySelector('#default-headline');
    copy.querySelector('h1').textContent = this.n < 1 ? 'Daily.' : this.practice ? 'Practice.' : `Daily #${this.n}.`;
    // Two short lines, same rhythm as every other headline (e.g. "Fifteen tiles." / "One empty square.").
    const lines = this.n < 1 ? ['Starts December 2.', 'Same for everyone.'] : this.practice
      ? [`Daily #${this.n}.`, 'Not counted.'] : [`${puzzleLabel(this.puzzleId)}.`, 'Same for everyone.'];
    copy.querySelector('p').replaceChildren(...lines.map(line => {
      const span = document.createElement('span'); span.textContent = line; return span;
    }));
    if (this.completed) {
      const result = this.practice ? this.practiceResult : this.result;
      const lines = [`${dailyTime(result.time)}, ${result.moves} moves.`,
        this.practice ? 'Not counted.' : `Streak ${this.counts().current}.`];
      document.querySelector('#solved-detail').replaceChildren(...lines.map(line => {
        const span = document.createElement('span'); span.textContent = line; return span;
      }));
    }
    this.hud.buttons.reset.hidden = true;
    this.hud.buttons.undo.hidden = this.completed || this.n < 1;
    this.hud.buttons.scramble.textContent = this.completed && this.result ? 'Share' : 'Restart';
    this.hud.buttons.scramble.disabled = this.n < 1;
    document.querySelector('#daily-practice').hidden = !this.completed || !this.result;
    this.tick(false);
  }
  tick(advance = true) {
    if (!this.active) return;
    const now = this.now(), expired = dateKey(now) !== this.key;
    if (advance && expired && !this.practice && this.hud.startedAt === null && !this.puzzle?.active &&
      !this.puzzle?.drag && !document.querySelector('dialog[open]') && this.onNext) {
      this.onNext();
      return;
    }
    const countdown = document.querySelector('#daily-countdown');
    countdown.hidden = !this.result && this.n >= 1;
    const minutes = Math.ceil(msUntilLocalMidnight(now) / 60000);
    countdown.textContent = expired ? 'A new daily puzzle is ready.' : `Next puzzle in ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
    document.querySelector('#daily-next').hidden = !expired;
  }
  async share() {
    if (!this.result) return;
    const text = shareText(this.result, this.counts().current);
    const key = this.key;
    if (globalThis.matchMedia?.('(pointer: coarse)').matches && navigator.share) {
      try { await navigator.share({ text }); return; } catch { /* Try copying next. */ }
    }
    try {
      await navigator.clipboard.writeText(text);
      if (!this.active || this.key !== key) return;
      this.hud.buttons.scramble.textContent = 'Copied.';
      clearTimeout(this.copyTimeout);
      this.copyTimeout = setTimeout(() => this.present(), 1600);
    } catch {
      if (!this.active || this.key !== key) return;
      const field = document.querySelector('#daily-share-field');
      field.value = text; field.hidden = false; field.focus(); field.select();
      document.dispatchEvent(new CustomEvent('stats:layout'));
    }
  }
  action() {
    if (this.completed && this.result) return this.share();
    if (this.n >= 1) this.restart();
  }
}
