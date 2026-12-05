import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {guide,lessons,cases,canonicalToState,practiceState,demoState,currentStep} from '../js/learn/method.js';
import {createState,applyMoves,edgeSlots,cornerSlots,moves,normals} from '../js/learn/cubeState.js';
const rng=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
const scramble=r=>Array.from({length:25},()=> 'UDLRFB'[r()*6|0]+['',"'",'2'][r()*3|0]);
const seen=new Map(), algorithms=new Set();
test('the daisy keeps finished cross arms when the remaining edge is on a side', () => {
 for(const face of 'FRBL') {
  const state = applyMoves(createState(), [face]);
  const next = applyMoves(state, guide(state).sequence);
  for(let i = 0; i < 4; i++) {
   if (state.edges[i] === 2*i) assert.equal(next.edges[i], 2*i);
  }
 }
});
function solve(s,stats){let previous=1,total=0;const per=Array(7).fill(0);for(let n=0;n<100;n++){
 const start=performance.now(),g=guide(s);if(stats){stats.ms+=performance.now()-start;stats.calls++;}
 assert.ok(g.step>=previous);previous=g.step;if(g.step===8){if(stats){stats.total+=total;stats.max=Math.max(stats.max,total);per.forEach((v,i)=>{stats.per[i]+=v;stats.worst[i]=Math.max(stats.worst[i],v);});}return;}
 assert.ok(g.sequence.length);assert.ok(cases.some(c=>c.id===g.case.id));seen.set(g.case.id,{step:g.step,state:s});
 algorithms.add(`${g.step}/${g.algorithm.id}`);for(const part of g.parts??[])algorithms.add(`${g.step}/${part.algorithm.id}`);
 const expanded=[];
 if(g.parts){for(const part of g.parts){assert.equal(part.start,expanded.length);for(let j=0;j<part.repetitions;j++)expanded.push(...canonicalToState(part.algorithm.moves,g.front));}}
 else {expanded.push(...g.sequence.slice(0,g.algorithmStart));assert.ok(expanded.every(m=>/^U[2']?$/.test(m)));for(let j=0;j<g.repetitions;j++)expanded.push(...canonicalToState(g.algorithm.moves,g.front));}
 assert.deepEqual(g.sequence,expanded);
 s=applyMoves(s,g.sequence);if(g.focus){const f=g.focus;assert.equal(Math.floor(s[f.piece.kind==='edge'?'edges':'corners'][f.piece.id]/(f.piece.kind==='edge'?2:3)),f.target.slot);}
 total+=g.sequence.length;per[g.step-1]+=g.sequence.length;
 }assert.fail('Guide did not finish');}
test('human method solves 1500 scrambles within move and time budgets',()=>{const r=rng(7),stats={ms:0,calls:0,total:0,max:0,per:Array(7).fill(0),worst:Array(7).fill(0)};for(let i=0;i<1500;i++)solve(applyMoves(createState(),scramble(r)),stats);assert.ok(stats.max<260);assert.ok(stats.ms/stats.calls<15);console.log('Method metrics',JSON.stringify({mean:stats.total/1500,max:stats.max,meanPerStep:stats.per.map(v=>v/1500),maxPerStep:stats.worst,msPerCall:stats.ms/stats.calls,cases:[...seen.keys()].sort()}));});
test('human method recovers from random wrong turns mid-sequence',()=>{const r=rng(42);for(let i=0;i<100;i++){let s=applyMoves(createState(),scramble(r));for(let k=0;k<(r()*20|0);k++){const g=guide(s);if(g.step===8)break;s=applyMoves(s,g.sequence);}const g=guide(s);s=applyMoves(s,g.sequence.slice(0,r()*g.sequence.length|0));s=applyMoves(s,scramble(r).slice(0,1));solve(s);}});
test('front conversion is geometric yaw conjugation for every oriented slot',()=>{for(let n=0;n<4;n++){const rotate=v=>{let [x,y,z]=v;for(let k=0;k<n;k++)[x,z]=[z,-x];return [x,y,z];};for(const slots of [edgeSlots,cornerSlots]){const yaw=slots.map(s=>slots.findIndex(t=>JSON.stringify(t.p)===JSON.stringify(rotate(s.p))&&JSON.stringify(t.n)===JSON.stringify(rotate(s.n))));const kind=slots===edgeSlots?'edges':'corners';for(const token of Object.keys(moves)){const converted=canonicalToState([token],'FRBL'[n])[0];for(let i=0;i<24;i++)assert.equal(yaw[moves[token][kind][i]],moves[converted][kind][yaw[i]]);}}}});
test('practice and case demos are correctly staged',()=>{const r=rng(19);for(let step=1;step<=7;step++){const unique=new Set();for(let i=0;i<12;i++){const s=practiceState(step,r);assert.equal(currentStep(s),step);unique.add(JSON.stringify([Array.from(s.edges),Array.from(s.corners)]));}assert.ok(unique.size>1);}for(const [id,{step}] of seen){const s=demoState(step,id);assert.equal(guide(s).step,step);assert.equal(guide(s).case.id,id);}});
test('every toolkit algorithm is exercised',()=>{for(const lesson of lessons)for(const a of lesson.algorithms)assert.ok(algorithms.has(`${lesson.step}/${a.id}`),a.id);});
test('method copy and payload fit the contract',async()=>{for(const lesson of lessons){assert.ok(lesson.title.length<=26);assert.ok(lesson.lines.every(l=>l.length<=26));}for(const c of cases){assert.ok(c.name.length<=26);assert.ok(c.spot.length<=90);}let bytes=0;for(const name of ['method.js','cubeState.js','beginnerSolver.js'])bytes+=(await stat(new URL('../js/learn/'+name,import.meta.url))).size;assert.ok(bytes<80000);});
