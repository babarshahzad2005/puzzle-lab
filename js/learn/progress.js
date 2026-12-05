// Each page writes its own counters so simultaneous completions in different
// tabs cannot overwrite each other. The original v1 record is the baseline.
const KEY = 'puzzle-lab:learn';
const steps = [1, 2, 3, 4, 5, 6, 7];
const uniqueId = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36);
const writer = uniqueId();
const prefix = generation => `${KEY}:${generation}:`;
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
const add = (a, b) => Math.min(Number.MAX_SAFE_INTEGER, a + b);
const validScore = score => Number.isSafeInteger(score?.moves) && score.moves >= 0 &&
  Number.isFinite(score.seconds) && score.seconds >= 0;

function empty() {
  return {
    version: 1,
    steps: Object.fromEntries(steps.map(i => [i, { practised: 0, clean: 0, learned: false }])),
    test: { passed: false, attempts: 0, best: null },
  };
}

function combine(total, record) {
  if (record?.version !== 1) return;
  for (const i of steps) {
    const item = total.steps[i];
    item.practised = add(item.practised, count(record.steps?.[i]?.practised));
    item.clean = add(item.clean, count(record.steps?.[i]?.clean));
    item.learned = item.clean >= 3;
  }
  const test = record.test;
  total.test.attempts = add(total.test.attempts, count(test?.attempts));
  total.test.passed ||= test?.passed === true;
  const best = total.test.best;
  if (validScore(test?.best) && (!best || test.best.moves < best.moves ||
      (test.best.moves === best.moves && test.best.seconds < best.seconds))) {
    total.test.best = { moves: test.best.moves, seconds: test.best.seconds };
  }
}

function read(key) {
  const value = localStorage.getItem(key);
  try { return JSON.parse(value); } catch { return null; }
}

let generation = 'initial';
let local = empty();
let baseline = null;
let peers = [];
let memoryOnly = false;

function synchronize() {
  if (memoryOnly) return;
  try {
    const saved = read(KEY);
    const next = typeof saved?.generation === 'string' ? saved.generation : 'initial';
    const start = prefix(next);
    const records = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(start) && key !== start + writer) records.push(read(key));
    }
    if (generation !== next) local = empty();
    generation = next;
    baseline = saved;
    peers = records;
  } catch {
    // Keep the last readable snapshot when storage is unavailable.
  }
}

function aggregate() {
  const result = empty();
  combine(result, baseline);
  for (const peer of peers) combine(result, peer);
  combine(result, local);
  return result;
}

function persist() {
  if (!memoryOnly) {
    try { localStorage.setItem(prefix(generation) + writer, JSON.stringify(local)); } catch {}
  }
  return aggregate();
}

export function load() {
  synchronize();
  return aggregate();
}

export function recordStep(step, options = {}) {
  const before = load();
  const id = Number(step);
  if (!steps.includes(id)) return { progress: before, learnedNow: false };
  const item = local.steps[id];
  item.practised = add(item.practised, 1);
  const hints = options?.hints;
  if (Number.isInteger(hints) && hints >= 0 && hints <= 1) item.clean = add(item.clean, 1);
  const progress = persist();
  return { progress, learnedNow: !before.steps[id].learned && progress.steps[id].learned };
}

export function recordTest(options = {}) {
  synchronize();
  local.test.attempts = add(local.test.attempts, 1);
  if (options?.passed === true) {
    combine(local, { version: 1, test: { passed: true, best: options } });
  }
  return persist();
}

export function reset() {
  synchronize();
  const previous = prefix(generation);
  generation = uniqueId();
  local = empty();
  baseline = null;
  peers = [];
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...empty(), generation }));
    memoryOnly = false;
  } catch {
    memoryOnly = true;
    return aggregate();
  }
  // A concurrent write to the old generation stays invisible after reset.
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(previous)) localStorage.removeItem(key);
    }
  } catch {}
  return aggregate();
}

export function summary(progress) {
  const validated = empty();
  combine(validated, progress);
  return {
    learned: steps.filter(i => validated.steps[i].learned).length,
    total: steps.length,
    next: steps.find(i => !validated.steps[i].learned) ?? null,
  };
}
