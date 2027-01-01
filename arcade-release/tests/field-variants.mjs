import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const build=process.argv[2]??'build-out';const model={globalThis:{}};vm.createContext(model);vm.runInContext(fs.readFileSync(build+'/arcade-core/campaign-model.js','utf8'),model);
const {MINING_MISSIONS,missionVariant}=model.globalThis.LandnamArcadeCampaign;
const runtime=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('arcade-release/src/sector-mining/runtime.js'),'utf8').toString('base64'));
const base=JSON.parse(fs.readFileSync(build+'/sector-mining/assets/terrain.json','utf8'));
for(const m of MINING_MISSIONS)for(const difficulty of ['normal','hard']) {
 const run=missionVariant(m,difficulty),scene=runtime.fieldScene(base,run),ore=runtime.oreLayout(scene,run);
 assert.ok(ore.every(x=>x.x>0&&x.x<scene.width-85&&run.minerals.includes(x.mineral)));
 for(const [k,n] of Object.entries(run.goal))assert.ok(ore.filter(x=>x.mineral===k).length>=n,`${m.id}/${difficulty}/${k}`);
 if(m.world==='moon')assert.equal(scene,base);else assert.notDeepEqual(scene.profile,base.profile);
 console.log(m.id,difficulty,'goals',JSON.stringify(run.goal),'ore count',ore.length,'terrain',run.terrain);
}
console.log('PASS 12 authored normal/hard fields with reachable goal supply and preserved lunar art.');
