const DAY = 86400000;
const START = Date.UTC(2026, 11, 2) / DAY;
export const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const dayNumber = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY - START + 1;
const rotation = ['cube-3', 'pyramid', 'tiles-4', 'cube-2', 'tiles-3', 'cube-4'];
export const puzzleForDay = n => rotation[((n - 1) % 6 + 6) % 6];
export function seedFromDateKey(key) {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}
export function seededRng(seed) {
  return () => {
    let value = seed = (seed + 0x6D2B79F5) >>> 0;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}
const ordinal = key => Date.parse(`${key}T00:00:00Z`) / DAY;
export function validDateKey(key) {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(ordinal(key)) &&
    new Date(ordinal(key) * DAY).toISOString().slice(0, 10) === key;
}
export function streak(results, todayKey) {
  const today = ordinal(todayKey);
  const days = Object.keys(results).filter(validDateKey).map(ordinal).filter(day => day <= today).sort((a, b) => a - b);
  let run = 0, best = 0, previous = -Infinity;
  for (const day of days) {
    run = day === previous + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  return { current: previous >= today - 1 ? run : 0, best };
}
export function puzzleLabel(id) {
  if (id === 'pyramid') return 'Pyramid';
  const [family, size] = id.split('-');
  return `${family === 'cube' ? 'Cube' : 'Tiles'} ${size}×${size}`;
}
export function dailyTime(ms) {
  const tenths = Math.floor(ms / 100);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
}
export const shareText = (result, count) => `Puzzle Lab Daily #${result.n} · ${puzzleLabel(result.puzzleId)}\n${dailyTime(result.time)} · ${result.moves} moves · Streak ${count}\nhttps://babarshahzad2005.github.io/puzzle-lab/#daily`;
export const msUntilLocalMidnight = date => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1) - date;
