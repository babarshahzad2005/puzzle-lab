import test from 'node:test';
import assert from 'node:assert/strict';
import { LearnController } from '../js/learn/LearnController.js';
import { createState, physicalMove } from '../js/learn/cubeState.js';
import { viewToken } from '../js/learn/viewInstructions.js';
const fake = () => ({ step: 1, stage: {id:'a',title:'Find the edge'}, case:{id:'a',spot:'White faces up'}, focus:{piece:{kind:'edge',id:0},at:{kind:'edge',slot:16},target:{kind:'edge',slot:0}}, front:'F', algorithm:{id:'a',name:'Insert',moves:['R','U'],repeat:'Repeat.'}, sequence:['R','U'],algorithmStart:0,hints:['Find it','Place it','Insert it'] });
function controller(guidance = fake) {
 const c = new LearnController({}, { guidance }); c.state=createState(); c.setStep=s=>c.step=s; c.present=()=>{}; c.busy=()=>false; c.showMe=()=>c.played=true; c.loadGuidance(); return c;
}
test('fake guidance reveals four rungs before playing and resets a new sequence',()=>{
 const c=controller(); for(let i=1;i<=4;i++){c.primary();assert.equal(c.rung,i);assert.ok(!c.played);} c.primary();assert.ok(c.played);c.loadGuidance();assert.equal(c.rung,0);
});
test('placeholder skips hints and performs turn',()=>{const c=controller(()=>({step:1,sequence:['R'],hints:[]}));assert.equal(c.rung,4);c.primary();assert.ok(c.played);});
test('setting persists and restores full turn guidance',()=>{let stored;globalThis.localStorage={setItem:(k,v)=>stored=[k,v]};const c=controller();c.setAlwaysShow(true);assert.deepEqual(stored,['learn-always-turn','true']);c.loadGuidance();assert.equal(c.rung,4);delete globalThis.localStorage;});
test('focused button Space is not intercepted',()=>{const c=controller();assert.equal(c.onKeyDown({code:'Space',target:{closest:()=>true}}),false);});
test('view-relative chips and Face it yaw cover four sides',()=>{
 const c=controller();for(const [i,front] of ['F','R','B','L'].entries()){
 const yaw=i*Math.PI/2;assert.equal(viewToken(physicalMove(front),yaw,0),'F');let direction;
 c.guidanceData.front=front;c.puzzle={ctx:{controls:{pitch:-.6,distance:8,resetTo:(d, distance)=>{direction=d;assert.equal(distance,8);}}}};c.faceIt();
 const faced=Math.atan2(direction[0],direction[2]);assert.ok(Math.abs(Math.sin(faced-yaw-Math.atan2(6,7)))<1e-10);assert.equal(viewToken(physicalMove(front),faced,0),'F');assert.ok(Math.abs(direction[1]-Math.sin(-.6))<1e-10);
 }
});
