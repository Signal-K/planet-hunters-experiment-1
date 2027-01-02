import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const ctx={globalThis:{}};runInNewContext(readFileSync('build-out/arcade-core/campaign-model.js','utf8'),ctx);const m=ctx.globalThis.LandnamArcadeCampaign;
const store=()=>{const data=new Map([['landnam-game-state-v1:user:legacy','untouched']]);return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}};
const read=s=>m.readCampaign(s),bal=s=>m.balance(read(s));
const complete=(s,i,d,a)=>{const q=m.MINING_MISSIONS[i],v=m.missionVariant(q,d,read(s).equipped);return m.settleMining(s,q,d,a,v.goal,v.charges-Object.values(v.goal).reduce((a,b)=>a+b,0));};
const s=store();assert.equal(bal(s),1000);
for(const [k,b] of [['foundation',820],['cabinet',700],['fuel',500]]){assert(m.buyPlacement(s,k));assert.equal(bal(s),b);assert(m.buyPlacement(s,k));assert.equal(bal(s),b);}
assert(m.fundMission(s,0));assert.equal(bal(s),400);assert(m.fundMission(s,0));assert.equal(bal(s),400);
assert.equal(m.settleMining(s,m.MINING_MISSIONS[0],'normal','failed',{iron:1},0),null);assert.equal(bal(s),400);
assert(complete(s,0,'normal','first'));assert.equal(bal(s),650);
assert(complete(s,0,'normal','first'));assert.equal(bal(s),650);
assert(m.fundMission(s,0));assert(complete(s,0,'hard','repeat-hard'));assert.equal(bal(s),730);assert.equal(m.receiptEarnings(read(s),'repeat-hard'),180);
assert(m.fundMission(s,1));assert(complete(s,1,'normal','second'));assert.equal(bal(s),1010);
const before=JSON.stringify(m.availableMinerals(read(s)));assert(m.buyPart(s,'capacitor'));assert.equal(bal(s),360);assert.equal(JSON.stringify(m.availableMinerals(read(s))),before);
assert.equal(m.buyPart(s,'capacitor'),null);assert(m.togglePart(s,'capacitor'));assert(m.togglePart(s,'capacitor'));assert.equal(bal(s),360);
for(const i of [2,3,4,5]){const pre=bal(s);assert(m.fundMission(s,i));assert(complete(s,i,'hard','m'+i));assert.equal(bal(s),pre-m.ECONOMY.fuel[i]+Math.round(m.ECONOMY.first[i]*1.2));}
assert.equal(read(s).receipts.length,7);
const legacy=store(),saved=read(s);legacy.setItem(m.SAVE_KEY,JSON.stringify({receipts:saved.receipts,owned:['capacitor'],equipped:{capacitor:true}}));
const l=read(legacy);assert.equal(m.balance(l),1000+250+400+660+780+960+1140);assert(l.equipped.capacitor);assert.equal(m.availableMinerals(l).iron,m.availableMinerals(saved).iron-2);assert.equal(m.availableMinerals(l).silicon,m.availableMinerals(saved).silicon-2);assert(m.writeCampaign(legacy,l));assert.equal(bal(legacy),m.balance(l));assert.equal(legacy.getItem('landnam-game-state-v1:user:legacy'),'untouched');
const old=store();old.setItem('landnam.guest.placement.v1',JSON.stringify({layout:{foundation:'left',cabinet:'rear'}}));old.setItem('landnam.design.fuel-visual.v1',JSON.stringify({status:'complete'}));const migrant=read(old);assert.equal(m.balance(migrant),1000);assert.equal(migrant.wallet.placement.foundation,'legacy');assert.equal(migrant.wallet.paid[m.MINING_MISSIONS[0].id],'legacy');assert(m.writeCampaign(old,migrant));assert(m.fundMission(old,0));assert.equal(bal(old),1000);
// Legitimate fresh wallet with two clears and optional purchases. No account data.
const v=store();for(const k of Object.keys(m.ECONOMY.construction))m.buyPlacement(v,k);
assert(m.fundMission(v,0));assert(complete(v,0,'normal','a'));assert(m.fundMission(v,1));assert(complete(v,1,'normal','b'));
const reserve=store();assert(m.writeCampaign(reserve,read(v)));assert(m.fundMission(reserve,1));assert.equal(bal(reserve),810);assert(m.partUnlocked(read(reserve),'capacitor'));assert.equal(m.nextFuelReserve(read(reserve)),180);assert(!m.canBuy(read(reserve),'capacitor'));assert.equal(m.buyPart(reserve,'capacitor'),null);assert.equal(bal(reserve),810);
assert(m.buyPart(v,'capacitor'));assert.equal(bal(v),280);
// Allocate fuel to unlocked mission2, then spend remaining100 on mission0;
// outstanding paid fuel permits return, voucher must not activate meanwhile.
assert(m.fundMission(v,2));assert(m.fundMission(v,0));assert.equal(bal(v),0);assert.equal(m.fuelQuote(read(v),1).allowed,false);assert.equal(m.fuelQuote(read(v),0).price,0);
console.log('PASS guest construction costs/idempotency, first/repeat hard fees, no failed payout, free retries, cumulative non-consuming blueprints, six mission progression, legacy first-clear-only migration and old mineral debit, auth untouched, rescue policy and no voucher during prepaid flight.');
// Persisted stranded migration/repair fixture: old repeat receipts are not
// credited retroactively, but an imported paid journal may be nearly empty.
// Use the real decoder and settlement rather than bypassing the policy.
const rstore=store();const source=read(v);
const original=source.receipts[0];
const extras=[0,1].map(i=>({...original,attempt:'legacy-repeat-'+i}));
const rescued={...source,receipts:[...source.receipts,...extras],wallet:{...source.wallet,legacyAttempts:extras.map(x=>x.attempt),paid:{},spent:[...source.wallet.spent,...extras.map(x=>({attempt:x.attempt,mission:x.mission,payment:'paid'}))]}};
assert(m.writeCampaign(rstore,rescued));assert.equal(bal(rstore),80);
assert.equal(m.fuelQuote(read(rstore),0).voucher,true);
assert(m.fundMission(rstore,0));assert.equal(bal(rstore),80);assert.equal(m.fuelQuote(read(rstore),1).allowed,false);
assert(m.fundMission(rstore,0));assert.equal(bal(rstore),80);
assert(complete(rstore,0,'normal','recovery'));assert.equal(bal(rstore),230);
assert(complete(rstore,0,'normal','recovery'));assert.equal(bal(rstore),230);
assert.equal(m.fuelQuote(read(rstore),0).price,100);
console.log('PASS persisted ₣80 stranded-wallet fixture: non-cash mission-bound voucher, no duplicate voucher or reward, genuine settled repeat restores ₣230 and normal paid fuel.');
if(process.env.RESCUE_FIXTURES==='1'){
 const fs=await import('node:fs');
 fs.writeFileSync('arcade-release/tests/rescue-fixtures.json',JSON.stringify({rescue:rescued,legacy:{receipts:saved.receipts,owned:['capacitor'],equipped:{capacitor:true}},legacyBalance:m.balance(l)},null,2));
}
