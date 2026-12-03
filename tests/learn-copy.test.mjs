import test from 'node:test';
import assert from 'node:assert/strict';
import {guide,cases} from '../js/learn/method.js';
import {createState,applyMoves} from '../js/learn/cubeState.js';
test('500 seeded solves keep teaching copy bounded and name the hold',()=>{
 let seed=91;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32), seen=new Set();
 for(let n=0;n<500;n++){
 let s=applyMoves(createState(),Array.from({length:25},()=> 'UDLRFB'[Math.floor(random()*6)]+['',"'",'2'][Math.floor(random()*3)]));
 for(let k=0;k<100;k++){
 const g=guide(s);if(g.step===8)break;
 seen.add(g.case.id);
 g.hints.forEach((h,i)=>{assert.ok(h.length<=[60,90,70][i],h);assert.doesNotMatch(h,/undefined|null|purple|pink|black|grey|gray|brown|!/i);});
 assert.ok(g.case.spot.length<=70);assert.ok(g.hints[1].includes({F:'green',R:'orange',B:'blue',L:'red'}[g.front]));
 s=applyMoves(s,g.sequence);assert.ok(k<99);
 }
 }
 assert.deepEqual([...seen].sort(),cases.map(c=>c.id).sort());
});
let serial=0;
async function store(raw,fail=false){globalThis.localStorage={getItem:()=>raw,setItem:()=>{if(fail)throw Error('quota');}};return import(`../js/learn/progress.js?test=${serial++}`);}
test('progress validates corruption field by field',async()=>{
 for(const raw of ['{','null','[]','{"version":2}'])assert.equal((await store(raw)).load().steps[1].clean,0);
 const m=await store(JSON.stringify({version:1,steps:{1:{practised:4,clean:3,learned:true},2:{practised:-1,clean:2,learned:true},3:null},test:{attempts:1.5,best:{moves:-2,seconds:0}}}));
 assert.equal(m.summary(m.load()).learned,1);assert.equal(m.load().steps[2].learned,false);assert.equal(m.load().test.best,null);
});
test('quota fallback, learned once, minimum moves and reset',async()=>{
 const m=await store(null,true);
 assert.deepEqual([0,1,2,3].map(()=>m.recordStep(1,{hints:0}).learnedNow),[false,false,true,false]);
 m.recordTest({passed:true,moves:30,seconds:20});m.recordTest({passed:true,moves:40,seconds:10});m.recordTest({passed:true,moves:20,seconds:50});
 assert.deepEqual(m.load().test.best,{moves:20,seconds:50});assert.equal(m.load().test.attempts,3);
 const p=m.load();p.steps[1].clean=99;assert.equal(m.load().steps[1].clean,4);
 assert.equal(m.reset().test.attempts,0);assert.deepEqual(m.summary(m.load()),{learned:0,total:7,next:1});
 delete globalThis.localStorage;
});
