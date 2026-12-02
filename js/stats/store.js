export const STORAGE_KEY = 'puzzle-lab:v1:solves';
const validSolve = solve => solve && typeof solve === 'object' &&
  Number.isFinite(solve.time) && solve.time >= 0 &&
  Number.isSafeInteger(solve.moves) && solve.moves >= 0 &&
  Number.isSafeInteger(solve.at) && solve.at >= 0 && solve.at <= 8640000000000000;

// Resolve storage inside the guard: even accessing localStorage can throw.
export function createStore(getStorage = () => globalThis.localStorage) {
  function read() {
    try {
      const data = JSON.parse(getStorage().getItem(STORAGE_KEY));
      if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
      if (!Object.values(data).every(rows => Array.isArray(rows) && rows.every(validSolve))) return {};
      return Object.fromEntries(Object.entries(data).map(([id, rows]) => [id, rows.slice(-100)]));
    } catch { return {}; }
  }
  function save(data) {
    try { getStorage().setItem(STORAGE_KEY, JSON.stringify(data)); } catch { /* Storage is optional. */ }
  }
  return {
    get(id) { const data = read(); return Object.hasOwn(data, id) ? data[id] : []; },
    add(id, solve) {
      if (!validSolve(solve)) return;
      const data = read();
      const rows = Object.hasOwn(data, id) ? data[id] : [];
      save({ ...data, [id]: [...rows, { time: solve.time, moves: solve.moves, at: solve.at }].slice(-100) });
    },
    clear(id) { const data = read(); delete data[id]; save(data); },
  };
}
