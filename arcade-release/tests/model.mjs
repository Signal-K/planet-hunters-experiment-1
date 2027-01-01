import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';

const base=process.argv[2];
assert(base,'Pass the exact frozen first-haul review zip');
const src=execFileSync('unzip',['-p',base,'_next/static/chunks/0w6kru3ocxsdq.js'],{encoding:'utf8'});
const start=src.indexOf('69980,e=>{')+'69980,'.length,end=src.indexOf('},98429',start)+1;
const old={};
runInNewContext('('+src.slice(start,end)+')')({s(entries){for(let i=0;i<entries.length;i+=3)old[entries[i]]=entries[i+2];}});
const compiled=execFileSync('node',[new URL('../compile-levels.mjs',import.meta.url).pathname],{encoding:'utf8'});
runInNewContext(compiled,{globalThis});
const model=globalThis.LandnamArcadeCampaign,eq=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));
const gameplay=({brief,...m})=>m;
eq(model.CHAPTERS,old.CHAPTERS);eq(model.MINING_MISSIONS.map(gameplay),old.MINING_MISSIONS.map(gameplay));eq(model.PARTS,old.PARTS);
eq(model.MINING_MISSIONS.slice(0,2).map(m=>m.brief),old.MINING_MISSIONS.slice(0,2).map(m=>m.brief));
assert.ok(model.MINING_MISSIONS.slice(2).every(m=>!m.brief.includes('lane')));
for(let i=0;i<6;i++)for(const difficulty of ['normal','hard'])for(let mask=0;mask<8;mask++){
 const equipment=Object.fromEntries(['capacitor','drill','thruster'].map((key,i)=>[key,!!(mask&(1<<i))]));
 eq(gameplay(model.missionVariant(model.MINING_MISSIONS[i],difficulty,equipment)),gameplay(old.missionVariant(old.MINING_MISSIONS[i],difficulty,equipment)));
}
const store=()=>{const data=new Map([['landnam-game-state-v1:user:legacy','do not touch']]);return {data,
 getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};};
const candidate=store(),legacy=store();
const mk=(api,storage,i,mode)=>{const mission=api.MINING_MISSIONS[i],run=api.missionVariant(mission,mode,api.readCampaign(storage).equipped);
 return api.settleMining(storage,mission,mode,'attempt-'+i,run.goal,run.charges-Object.values(run.goal).reduce((a,b)=>a+b,0));};
assert.equal(mk(model,candidate,3,'normal'),null);
assert.equal(model.settleMining(candidate,model.MINING_MISSIONS[0],'normal','bad',{iron:1},11),null);
for(let i=0;i<6;i++){
 let a=mk(old,legacy,i,'normal'),b=mk(model,candidate,i,'normal');
 assert(a&&b);eq(a.receipts.map(({completedAt,...r})=>r),b.receipts.map(({completedAt,...r})=>r));
 assert.equal(model.completedCount(b),i+1);
 const same=model.settleMining(candidate,model.MINING_MISSIONS[i],'normal','attempt-'+i,{},0);
 eq(same,b);
 if(i===1){eq(model.canBuy(b,'capacitor'),old.canBuy(a,'capacitor'));assert(old.buyPart(legacy,'capacitor'));assert(model.buyPart(candidate,'capacitor'));eq(model.availableMinerals(model.readCampaign(candidate)),old.availableMinerals(old.readCampaign(legacy)));}
}
eq(model.availableMinerals(model.readCampaign(candidate)),old.availableMinerals(old.readCampaign(legacy)));
eq(model.readCampaign(legacy).receipts,old.readCampaign(legacy).receipts);
assert.equal(candidate.data.get('landnam-game-state-v1:user:legacy'),'do not touch');
assert.equal(legacy.data.get('landnam-game-state-v1:user:legacy'),'do not touch');
console.log('PASS: six IDs, three chapters, three part definitions, 96 exact normal/hard equipment gameplay variants; only four display briefs revised; fixture old/new decoder parity, no duplicate receipts, gated progression, insufficient cargo rejected, no auth key touched. Fixture tests only; actual UI journey separate.');
