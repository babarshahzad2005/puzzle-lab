import test from 'node:test';
import assert from 'node:assert/strict';
import { Puzzle } from '../js/puzzles/Puzzle.js';
import { dragAngles, orbitBasis, orbitPosition, shortestYaw, decayInertia } from '../js/ui/orbitViewMath.js';
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-9, `${a} != ${b}`);
test('twenty 200px yaw drags accumulate without clamping at .45 degrees per pixel', () => {
  let yaw = 0;
  for (let i=1; i<=20; i++) { yaw = dragAngles(yaw, 0, 200, 0).yaw; near(yaw, -i*Math.PI/2); }
});
test('pitch clamps to puzzle limits in both directions and down raises elevation', () => {
  for (const limits of [new Puzzle({}).viewLimits, {minElevation:20,maxElevation:88}]) {
    near(dragAngles(0, .5, 0, 10000, limits).pitch, limits.maxElevation*Math.PI/180);
    near(dragAngles(0, .5, 0, -10000, limits).pitch, limits.minElevation*Math.PI/180);
  }
  assert.ok(dragAngles(0, 0, 0, 10).pitch>0);
});
test('orbit positions and camera axes stay upright with world Y and no roll', () => {
  for (const yaw of [-40,0,2,50]) for (const pitch of [-80,0,20,80,88].map(v=>v*Math.PI/180)) {
    const basis=orbitBasis(yaw,pitch), position=orbitPosition(yaw,pitch,7);
    near(Math.hypot(...position),7); near(position[1],7*Math.sin(pitch));
    near(basis.right[1],0); assert.ok(basis.up[1]>0);
    near(basis.right.reduce((s,v,i)=>s+v*basis.up[i],0),0);
  }
});
test('reset yaw takes shortest path across seam after multiple turns', () => {
  for (const from of [179, -179, 3600+179].map(v=>v*Math.PI/180)) {
    const to=-179*Math.PI/180, end=shortestYaw(from,to);
    assert.ok(Math.abs(end-from)<=Math.PI); near(Math.sin(end),Math.sin(to));
  }
});
test('separate inertia decays to rest, brakes softly at both clamps, and never bounces', () => {
  for (const limits of [{minElevation:-80,maxElevation:80},{minElevation:20,maxElevation:88}]) for (const sign of [-1,1]) {
    const bound=(sign>0?limits.maxElevation:limits.minElevation)*Math.PI/180;
    let state={yaw:0,pitch:bound-sign*.01,velocity:[2,sign*8]}, last=8;
    for(let i=0;i<600;i++) {
      const next=decayInertia(state.yaw,state.pitch,state.velocity,1/60,limits);
      assert.ok(Math.abs(next.velocity[1])<=last); last=Math.abs(next.velocity[1]);
      assert.ok(sign*(next.pitch-state.pitch)>=-1e-12); assert.ok(sign*(bound-next.pitch)>=0);
      state=next;
    }
    assert.deepEqual(state.velocity,[0,0]);
    assert.equal(decayInertia(0,bound,[0,sign*8],.1,limits).velocity[1],0);
  }
});
