import { best, averageOf5, isNewBest, formatTime } from '../stats/statsMath.js';
import { createStore } from '../stats/store.js';
import { moveLabel } from './hud.js';
import { openDialog, closeDialog } from './dialogs.js';
import { puzzleLabel, dailyTime } from '../daily/dailyMath.js';

function relativeDate(at) {
  const date = new Date(at), today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const day = date.toDateString();
  const clock = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  if (day === today.toDateString()) return `Today ${clock}`;
  if (day === yesterday.toDateString()) return `Yesterday ${clock}`;
  return `${date.getDate()} ${date.toLocaleString('en-GB', { month: 'short' })}`;
}

export class Stats {
  constructor() {
    this.store = createStore();
    this.button = document.querySelector('#open-history');
    this.dialog = document.querySelector('#history-dialog');
    this.footer = document.querySelector('#history-footer');
    this.button.addEventListener('click', () => { this.renderHistory(); openDialog(this.dialog); });
    document.addEventListener('puzzle:reset', () => this.endMoment());
  }
  select(descriptor, daily = null) {
    if (this.dialog.open) closeDialog(this.dialog);
    this.id = descriptor.id;
    this.daily = daily;
    this.size = daily ? 'Daily' : descriptor.sizeLabel ?? (descriptor.size ? `${descriptor.size}\u00d7${descriptor.size}` : descriptor.navLabel);
    this.endMoment();
  }
  endMoment() {
    clearTimeout(this.timeout);
    this.button.classList.remove('new-best');
    if (this.id) this.render();
  }
  render() {
    if (this.daily) {
      const { current, best } = this.daily.counts();
      this.button.hidden = false;
      this.button.textContent = `Streak ${current} · Best streak ${best}`;
      return;
    }
    const solves = this.store.get(this.id);
    const fastest = best(solves), average = averageOf5(solves);
    this.button.hidden = fastest === null;
    this.button.textContent = fastest === null ? '' : `Best ${formatTime(fastest)}${average === null ? '' : ` · Avg of 5 ${formatTime(average)}`}`;
  }
  record(solve) {
    if (this.daily) return false;
    const newBest = isNewBest(this.store.get(this.id), solve.time);
    this.endMoment();
    this.store.add(this.id, solve);
    this.render();
    if (newBest && matchMedia('(width < 760px)').matches && !this.button.hidden) {
      this.button.textContent = 'New best';
      this.button.classList.add('new-best');
      this.timeout = setTimeout(() => this.endMoment(), 3000);
    }
    return newBest;
  }
  textButton(text, action) {
    const button = document.createElement('button');
    button.textContent = text;
    button.addEventListener('click', action);
    return button;
  }
  renderHistory() {
    if (this.daily) {
      const { current, best } = this.daily.counts();
      document.querySelector('#history-title').textContent = 'History · Daily';
      const summary = document.createElement('p');
      summary.textContent = `Streak ${current} · Best streak ${best}`;
      const rows = Object.entries(this.daily.store.read().results).sort(([a], [b]) => b.localeCompare(a)).map(([, result]) => {
        const row = document.createElement('div');
        row.className = 'help-row daily-history-row';
        row.textContent = `#${result.n} · ${puzzleLabel(result.puzzleId)} · ${dailyTime(result.time)} · ${result.moves} moves`;
        return row;
      });
      document.querySelector('#history-rows').replaceChildren(summary, ...rows);
      this.clearButton();
      return;
    }
    document.querySelector('#history-title').textContent = `History · ${this.size}`;
    const solves = this.store.get(this.id);
    const fastest = best(solves);
    const bestIndex = solves.findIndex(solve => solve.time === fastest);
    const rows = solves.slice(-20).map((solve, index) => {
      const row = document.createElement('div');
      row.className = 'help-row history-row';
      const date = document.createElement('span');
      date.textContent = relativeDate(solve.at);
      const result = document.createElement('span');
      result.className = 'history-result number';
      const time = document.createElement('span');
      time.textContent = formatTime(solve.time);
      result.append(time);
      if (Math.max(0, solves.length - 20) + index === bestIndex) {
        const label = document.createElement('small');
        label.textContent = 'Best';
        result.append(label);
      }
      const moves = document.createElement('span');
      moves.className = 'history-moves';
      moves.textContent = `${solve.moves} ${moveLabel(solve.moves)}`;
      result.append(moves);
      row.append(date, result);
      return row;
    }).reverse();
    document.querySelector('#history-rows').replaceChildren(...rows);
    this.clearButton();
  }
  clearButton(focus = false) {
    const button = this.textButton('Clear history', () => {
      const prompt = document.createElement('span');
      prompt.textContent = `Clear all ${this.size} solves?`;
      const yes = this.textButton('Yes', () => {
        if (this.daily) {
          this.daily.store.clear();
          this.daily.result = null;
          this.daily.practiceResult = null;
          this.daily.restart(false);
        } else this.store.clear(this.id);
        closeDialog(this.dialog);
        this.endMoment();
        // The opener disappears after a successful clear; retain visible focus.
        if (this.button.hidden) document.querySelector('#scramble').focus({ preventScroll: true });
        document.dispatchEvent(new CustomEvent('stats:layout'));
      });
      const no = this.textButton('No', () => this.clearButton(true));
      this.footer.replaceChildren(prompt, yes, no);
      no.focus({ preventScroll: true });
    });
    this.footer.replaceChildren(button);
    if (focus) button.focus({ preventScroll: true });
  }
}
