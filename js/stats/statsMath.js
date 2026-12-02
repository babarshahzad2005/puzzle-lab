export const best = solves => solves.length ? Math.min(...solves.map(solve => solve.time)) : null;

export function averageOf5(solves) {
  if (solves.length < 5) return null;
  const times = solves.slice(-5).map(solve => solve.time).sort((a, b) => a - b);
  return (times[1] + times[2] + times[3]) / 3;
}

export const isNewBest = (solves, time) => solves.every(solve => time < solve.time);

export function formatTime(ms) {
  const tenths = Math.floor(ms / 100);
  if (tenths < 600) return `${Math.floor(tenths / 10)}.${tenths % 10}s`;
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
}
