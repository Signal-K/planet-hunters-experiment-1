import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const build=process.argv[2]??'build-out';const model={globalThis:{}};vm.createContext(model);vm.runInContext(fs.readFileSync(build+'/arcade-core/campaign-model.js','utf8'),model);
const {MINING_MISSIONS,missionVariant}=model.globalThis.LandnamArcadeCampaign;
const runtime=await import(pathToFileURL(path.resolve(build,'sector-mining/runtime.js')).href);
const base=JSON.parse(fs.readFileSync(build+'/sector-mining/assets/terrain.json','utf8'));
for(const m of MINING_MISSIONS)for(const difficulty of ['normal','hard']) {
 const run=missionVariant(m,difficulty),scene=runtime.fieldScene(base,run),ore=runtime.oreLayout(scene,run);
 assert.ok(ore.every(x=>x.x>0&&x.x<scene.width-85&&run.minerals.includes(x.mineral)));
 for(const [k,n] of Object.entries(run.goal))assert.ok(ore.filter(x=>x.mineral===k).length>=n,`${m.id}/${difficulty}/${k}`);
 if(m.world==='moon')assert.equal(scene,base);else {
  assert.notDeepEqual(scene.profile,base.profile);
  const range=Math.max(...scene.profile)-Math.min(...scene.profile),step=Math.max(...scene.profile.slice(1).map((y,i)=>Math.abs(y-scene.profile[i])));
  assert.ok(range>=20&&range<=66,`Meaningful but gentle relief ${range}`);
  assert.ok(step<.45,`No abrupt surface shelves: ${step}`);
  console.log('relief',range.toFixed(2),'max slope',step.toFixed(3));
 }
 console.log(m.id,difficulty,'goals',JSON.stringify(run.goal),'ore count',ore.length,'terrain',run.terrain);
}
console.log('PASS 12 authored normal/hard fields with reachable goal supply and preserved lunar art.');

// A hazard must obscure lesser transient cues, never be obscured by them.
assert.equal(runtime.notificationPriority(1,true,2,3),'warning');
assert.equal(runtime.notificationPriority(1,false,2,3),'notice');
assert.equal(runtime.notificationPriority(2.5,false,2,3),'sector');
assert.equal(runtime.notificationPriority(3,false,2,3),null);
console.log('PASS mutually exclusive notification priorities');

// Yaw has bounded continuous travel, reverses gracefully, and honours reduced motion.
let yaw=0;
for(let i=0;i<3;i++){const next=runtime.stepTurn(yaw,-1,.05);assert.ok(next>yaw&&next<Math.PI);yaw=next}
const mid=yaw;
assert.ok(runtime.stepTurn(mid,1,.05)<mid);
for(let i=0;i<10;i++)yaw=runtime.stepTurn(yaw,-1,.05);
assert.equal(yaw,Math.PI);
assert.equal(runtime.stepTurn(Math.PI,1,.001,true),0);
for(const m of MINING_MISSIONS){assert.ok(runtime.cruiseVelocity(m)>=12&&runtime.cruiseVelocity(m)<=24);assert.equal(runtime.cruiseVelocity(m,-1),-runtime.cruiseVelocity(m,1))}
console.log('PASS bounded forward cruise, continuous reversing yaw, reduced motion');
