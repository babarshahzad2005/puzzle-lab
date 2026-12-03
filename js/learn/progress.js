// Learn progress contract (PLACEHOLDER — Agent H replaces the internals, keeps the API).
//
// load() -> Progress
//   { version: 1,
//     steps: { 1..7: { practised: number, clean: number, learned: boolean } },
//     test: { passed: boolean, attempts: number, best: { moves: number, seconds: number } | null } }
// recordStep(step, { hints, moves }) -> { progress, learnedNow }
//   One completed step (in guided play or practice). `hints` = highest hint rung
//   used during that step (0 = none, 4 = shown the turn). Clean = hints <= 1.
//   A step is learned after 3 clean completions.
// recordTest({ passed, moves, seconds }) -> progress   (final test: no hints at all)
// reset() -> progress
// Storage: localStorage key 'puzzle-lab:learn', never throws, survives corruption.
const KEY = 'puzzle-lab:learn';
const ids = [1,2,3,4,5,6,7];
const empty = () => ({version:1, steps:Object.fromEntries(ids.map(i=>[i,{practised:0,clean:0,learned:false}])), test:{passed:false,attempts:0,best:null}});
const integer = n => Number.isSafeInteger(n) && n >= 0;
const count = n => integer(n) ? n : 0;
const copy = p => JSON.parse(JSON.stringify(p));
function validate(raw) {
 const p=empty();
 if(raw?.version!==1)return p;
 for(const i of ids) {
  const s=raw.steps?.[i];
  if(!s || typeof s!=='object')continue;
  const clean=count(s.clean);
  p.steps[i]={practised:count(s.practised),clean,learned:s.learned===true && clean>=3};
 }
 const t=raw.test;
 if(t && typeof t==='object') {
  p.test.passed=t.passed===true; p.test.attempts=count(t.attempts);
  if(integer(t.best?.moves)&&integer(t.best?.seconds))p.test.best={moves:t.best.moves,seconds:t.best.seconds};
 }
 return p;
}
let memory=null;
function write(p) {
 memory=copy(p);
 try {localStorage.setItem(KEY,JSON.stringify(p));} catch {}
 return copy(p);
}
export function load() {
 if(memory===null) {
  try {memory=validate(JSON.parse(localStorage.getItem(KEY)));} catch {memory=empty();}
 }
 return copy(memory);
}
export function recordStep(step, options={}) {
 const p=load(), hints=options?.hints ?? 4;
 if(!ids.includes(Number(step)))return {progress:p,learnedNow:false};
 const s=p.steps[step];
 if(!s)return {progress:p,learnedNow:false};
 s.practised=Math.min(Number.MAX_SAFE_INTEGER,s.practised+1);
 if(integer(hints)&&hints<=1)s.clean=Math.min(Number.MAX_SAFE_INTEGER,s.clean+1);
 const learnedNow=!s.learned && s.clean>=3;
 s.learned ||= learnedNow;
 return {progress:write(p),learnedNow};
}
export function recordTest(options={}) {
 const {passed,moves,seconds}=options ?? {}, p=load();
 p.test.attempts=Math.min(Number.MAX_SAFE_INTEGER,p.test.attempts+1);
 if(passed===true) {
  p.test.passed=true;
  if(integer(moves)&&integer(seconds)&&(!p.test.best||moves<p.test.best.moves))p.test.best={moves,seconds};
 }
 return write(p);
}
export function reset() {return write(empty());}
export function summary(progress) {
 const p=validate(progress);
 return {learned:ids.filter(i=>p.steps[i].learned).length,total:7,next:ids.find(i=>!p.steps[i].learned) ?? null};
}
