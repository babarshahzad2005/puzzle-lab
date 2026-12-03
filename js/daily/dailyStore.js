import { dayNumber, puzzleForDay, streak, validDateKey } from './dailyMath.js';

export const STORAGE_KEY = 'puzzle-lab:v1:daily';
const empty = () => ({ results: {}, bestStreak: 0 });
function validResult(key, result) {
  const n = dayNumber(new Date(`${key}T12:00:00`));
  return validDateKey(key) && result && !Array.isArray(result) && n >= 1 && result.n === n &&
    result.puzzleId === puzzleForDay(n) && Number.isFinite(result.time) && result.time >= 0 &&
    Number.isSafeInteger(result.moves) && result.moves >= 0;
}
export function createDailyStore(getStorage = () => globalThis.localStorage) {
  let fallback = empty();
  let storageFailed = false;
  function read() {
    if (storageFailed) return structuredClone(fallback);
    try {
      const data = JSON.parse(getStorage().getItem(STORAGE_KEY));
      if (!data || typeof data !== 'object' || !data.results || Array.isArray(data.results) ||
        typeof data.results !== 'object') return empty();
      const results = Object.fromEntries(Object.entries(data.results).filter(([key, result]) => validResult(key, result)));
      const latest = Object.keys(results).sort().at(-1);
      return { results, bestStreak: latest ? streak(results, latest).best : 0 };
    } catch { return structuredClone(fallback); }
  }
  function save(data) {
    fallback = structuredClone(data);
    try { getStorage().setItem(STORAGE_KEY, JSON.stringify(data)); } catch { storageFailed = true; }
  }
  return {
    read,
    record(key, result, { practice = false } = {}) {
      if (practice || !validResult(key, result)) return false;
      const data = read();
      if (Object.hasOwn(data.results, key)) return false;
      data.results[key] = { n: result.n, puzzleId: result.puzzleId, time: result.time, moves: result.moves };
      data.bestStreak = Math.max(data.bestStreak, streak(data.results, key).best);
      save(data);
      return true;
    },
    clear() { save(empty()); },
  };
}
