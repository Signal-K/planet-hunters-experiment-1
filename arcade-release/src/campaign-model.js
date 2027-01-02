/* The sole guest arcade campaign model. This is not a production account ledger.
 * IDs and calculations are preserved from the exact approved Jan 1 review.
 * Source data, save decoder, unlocks, purchases and settlement belong here;
 * presentation modules are consumers, not competing authorities.
 */
(function (global) {
  'use strict';
  const SAVE_KEY = 'landnam.arcade.mining-campaign.v2';
  const MINING_MISSIONS = /* TAKEON_COMPILED_LEVELS */ null;
  const PARTS = {capacitor:{name:"Laser capacitor",image:"/parts/laser_drill_t2.png",cost:{iron:2,silicon:2},effect:"+4 charges"},
    drill:{name:"Deep laser",image:"/parts/plasma_drill_t3.png",cost:{iron:3,copper:1},effect:"+1 laser tier"},
    thruster:{name:"Manoeuvring thruster",image:"/parts/fusion_drive_t2.png",cost:{silicon:3,iron:3},effect:"+25% steering"}};
  const CHAPTERS = [...new Set(MINING_MISSIONS.map(m => m.world))];
  const ROCKETS = Object.freeze({
    explorer: Object.freeze({name: 'Explorer', image: '/mission-ui/explorer/landscape.png', portrait: '/mission-ui/explorer/portrait.png', field: '/art/scenes/arcade/vehicles/parts/light-upper-right.png'}),
    surveyor: Object.freeze({name: 'Surveyor', image: '/art/scenes/arcade/vehicles/workshop/capsule-upper-up.png', field: '/art/scenes/arcade/vehicles/workshop/capsule-upper-up.png'}),
    prospector: Object.freeze({name: 'Prospector', image: '/art/scenes/arcade/vehicles/06-transfer-craft-right.png', field: '/art/scenes/arcade/vehicles/06-transfer-craft-right.png'})
  });
  const ECONOMY=Object.freeze({opening:1000,construction:{foundation:180,cabinet:120,fuel:200},fuel:[100,120,180,200,260,300],first:[250,400,550,650,800,950],repeat:[150,225,300,350,450,525],parts:{capacitor:650,drill:800,thruster:1100}});
  const newWallet=()=>({version:1,legacyOwned:[],legacyAttempts:[],placement:{},paid:{},spent:[],voucher:null});
  const blankCampaign = () => ({receipts: [], owned: [], equipped: {}, wallet:newWallet()});
  const fee=(index,difficulty,first)=>Math.round((first?ECONOMY.first[index]:ECONOMY.repeat[index])*(difficulty==='hard'?1.2:1));
  function receiptEarnings(campaign,attempt){
    const seen=new Set();for(const r of campaign.receipts){const first=!seen.has(r.mission);seen.add(r.mission);if(r.attempt===attempt)return !first&&campaign.wallet.legacyAttempts.includes(attempt)?0:fee(MINING_MISSIONS.findIndex(m=>m.id===r.mission),r.difficulty,first);}
    return 0;
  }
  const balance=campaign=>ECONOMY.opening+campaign.receipts.reduce((n,r)=>n+receiptEarnings(campaign,r.attempt),0)
    -Object.entries(campaign.wallet.placement).reduce((n,[k,v])=>n+(v==='paid'?ECONOMY.construction[k]:0),0)
    -Object.entries(campaign.wallet.paid).reduce((n,[k,v])=>n+(v==='paid'?ECONOMY.fuel[MINING_MISSIONS.findIndex(m=>m.id===k)]:0),0)
    -campaign.wallet.spent.reduce((n,v)=>n+ECONOMY.fuel[MINING_MISSIONS.findIndex(m=>m.id===v.mission)]*(v.payment==='paid'?1:0),0)
    -campaign.owned.reduce((n,k)=>n+(campaign.wallet.legacyOwned.includes(k)?0:ECONOMY.parts[k]),0);
  const nextFuelReserve=campaign=>{const i=MINING_MISSIONS.findIndex(m=>!completed(campaign,m.id));return i<0?ECONOMY.fuel[0]:campaign.wallet.paid[MINING_MISSIONS[i].id]?0:ECONOMY.fuel[i]};
  const fmt=n=>'₣'+n.toLocaleString('en-US');
  function fuelQuote(campaign,index){
    const mission=MINING_MISSIONS[index];if(!mission||!missionUnlocked(campaign,index))return {allowed:false,price:0,label:'Locked'};
    const price=ECONOMY.fuel[index];if(campaign.wallet.paid[mission.id])return {allowed:true,price:0,label:'✓ Fuel ready'};
    if(balance(campaign)>=price)return {allowed:true,price,label:'Fuel '+fmt(price)};
    const any=MINING_MISSIONS.some((m,i)=>missionUnlocked(campaign,i)&&(campaign.wallet.paid[m.id]||balance(campaign)>=ECONOMY.fuel[i]));
    if(!any)return {allowed:true,price:0,voucher:true,label:'Recovery fuel · free'};
    return {allowed:false,price,label:'Need '+fmt(price)+' fuel'};
  }
  function fundMission(storage,index){
    const c=readCampaign(storage),m=MINING_MISSIONS[index],q=fuelQuote(c,index);if(!q.allowed)return null;
    if(c.wallet.paid[m.id])return c;
    c.wallet.paid[m.id]=q.voucher?'voucher':'paid';return writeCampaign(storage,c);
  }
  function buyPlacement(storage,key){
    const c=readCampaign(storage);if(!Object.hasOwn(ECONOMY.construction,key))return null;
    if(c.wallet.placement[key])return c;
    if(balance(c)<ECONOMY.construction[key])return null;
    c.wallet.placement[key]='paid';return writeCampaign(storage,c);
  }
  const completed = (campaign, id) => campaign.receipts.some(receipt => receipt.mission === id);
  const completedCount = campaign => MINING_MISSIONS.filter(m => completed(campaign, m.id)).length;
  const missionUnlocked = (campaign, index) => index === 0 || !!MINING_MISSIONS[index - 1] && completed(campaign, MINING_MISSIONS[index - 1].id);
  const goalFilled = (mission, cargo) => Object.entries(mission.goal).every(([mineral, required]) => (cargo[mineral] ?? 0) >= required);
  function validCargo(mission, cargo) {
    return !!cargo && typeof cargo === 'object' &&
      Object.entries(cargo).every(([mineral, amount]) => mission.minerals.includes(mineral) &&
        Number.isSafeInteger(amount) && amount >= 0 && amount <= mission.charges) &&
      Object.values(cargo).reduce((sum, amount) => sum + amount, 0) <= mission.charges;
  }
  function missionVariant(mission, difficulty, equipment = {}) {
    const hard = difficulty === 'hard';
    const goal = hard ? Object.fromEntries(Object.entries(mission.goal).map(([key, value]) => [key, value+1])) : mission.goal;
    return {...mission, goal, lead: hard ? [...mission.lead,...Object.keys(goal),...mission.lead] : mission.lead,
      speed: Math.min(88, mission.speed + 13*Number(hard)), gap: mission.gap+35*Number(hard), seed: mission.seed+10000*Number(hard),
      descent: hard ? Math.max(mission.descent??0,.78):mission.descent,
      drift: hard ? mission.drift === undefined ? 50 : mission.drift+12*Math.sign(mission.drift):mission.drift,
      charges:mission.charges+Number(hard)+4*Number(!!equipment.capacitor),
      laserTier:Math.min(3,mission.laserTier+Number(!!equipment.drill)),
      steering:Math.round(mission.steering*(equipment.thruster?1.25:1))};
  }
  function availableMinerals(campaign) {
    const stock = {};
    for(const receipt of campaign.receipts)for(const [key,qty] of Object.entries(receipt.cargo))stock[key]=(stock[key]??0)+qty;
    for(const part of campaign.wallet.legacyOwned)for(const [key,qty] of Object.entries(PARTS[part].cost))stock[key]=(stock[key]??0)-qty;
    return stock;
  }
  function canBuy(campaign, part) {
    if(!Object.hasOwn(PARTS,part)||campaign.owned.includes(part))return false;
    return partUnlocked(campaign,part)&&balance(campaign)-ECONOMY.parts[part]>=nextFuelReserve(campaign);
  }
  function partUnlocked(campaign,part){
    const stock={};for(const r of campaign.receipts)for(const [k,v] of Object.entries(r.cargo))stock[k]=(stock[k]??0)+v;
    return Object.hasOwn(PARTS,part)&&Object.entries(PARTS[part].cost).every(([key,qty])=>(stock[key]??0)>=qty);
  }
  function readCampaign(storage) {
    try {
      const raw=JSON.parse(storage.getItem(SAVE_KEY)??'null'), campaign=blankCampaign(), attempts=new Set();
      for(const receipt of Array.isArray(raw?.receipts)?raw.receipts:[]){
        if(!receipt||typeof receipt.attempt!=='string'||!receipt.attempt||attempts.has(receipt.attempt)||
           !['normal','hard'].includes(receipt.difficulty))continue;
        const index=MINING_MISSIONS.findIndex(m=>m.id===receipt.mission);
        if(index<0||!missionUnlocked(campaign,index))continue;
        const mission=missionVariant(MINING_MISSIONS[index],receipt.difficulty);
        if(!Number.isSafeInteger(receipt.maxCharges)||![mission.charges,mission.charges+4].includes(receipt.maxCharges)||
           !Number.isSafeInteger(receipt.charges)||receipt.charges<0||receipt.charges>receipt.maxCharges||
           !validCargo({...mission,charges:receipt.maxCharges},receipt.cargo)||!goalFilled(mission,receipt.cargo)||
           Object.values(receipt.cargo).reduce((sum,amount)=>sum+Number(amount),0)>receipt.maxCharges-receipt.charges||
           typeof receipt.completedAt!=='number'||!Number.isFinite(receipt.completedAt))continue;
        attempts.add(receipt.attempt);campaign.receipts.push(receipt);
      }
      const w=raw?.wallet;
      const validWallet=w?.version===1;
      if(validWallet){
        campaign.wallet.legacyAttempts=Array.isArray(w.legacyAttempts)?w.legacyAttempts.filter(id=>attempts.has(id)):[];
        for(const k of Object.keys(ECONOMY.construction))if(['paid','legacy'].includes(w.placement?.[k]))campaign.wallet.placement[k]=w.placement[k];
        for(const m of MINING_MISSIONS)if(['paid','legacy','voucher'].includes(w.paid?.[m.id]))campaign.wallet.paid[m.id]=w.paid[m.id];
        const unique=new Set();for(const v of Array.isArray(w.spent)?w.spent:[])if(v&&attempts.has(v.attempt)&&!unique.has(v.attempt)&&['paid','legacy','voucher'].includes(v.payment)&&campaign.receipts.some(r=>r.attempt===v.attempt&&r.mission===v.mission)){unique.add(v.attempt);campaign.wallet.spent.push(v);}
      }else{
        campaign.wallet.legacyAttempts=[...attempts];
        const get=k=>{try{return JSON.parse(storage.getItem(k)||'null')}catch{return null}};
        const placement=get('landnam.guest.placement.v1'),pad=get('landnam.design.pad-construction.v1'),fuel=get('landnam.design.fuel-visual.v1');
        const built=campaign.receipts.length||pad?.status==='complete'||storage.getItem('landnam.design.pad-complete')==='yes';
        for(const k of Object.keys(ECONOMY.construction))if(built||placement?.layout?.[k])campaign.wallet.placement[k]='legacy';
        if(!campaign.receipts.length&&['complete','filling'].includes(fuel?.status))campaign.wallet.paid[MINING_MISSIONS[0].id]='legacy';
      }
      for(const part of Array.isArray(raw?.owned)?raw.owned:[])if(Object.hasOwn(PARTS,part)&&!campaign.owned.includes(part)&&partUnlocked(campaign,part)){
        // Preserve former mineral debits exactly; newly unlocked parts consume only Francs.
        if(!validWallet||w.legacyOwned?.includes(part))campaign.wallet.legacyOwned.push(part);
        campaign.owned.push(part);
      }
      for(const part of campaign.owned)if(raw?.equipped?.[part]===true)campaign.equipped[part]=true;
      return campaign;
    }catch{return blankCampaign();}
  }
  function writeCampaign(storage,campaign) {
    try{storage.setItem(SAVE_KEY,JSON.stringify(campaign));return readCampaign(storage);}catch{return null;}
  }
  function buyPart(storage,part){
    const campaign=readCampaign(storage);
    return canBuy(campaign,part)?writeCampaign(storage,{...campaign,owned:[...campaign.owned,part],equipped:{...campaign.equipped,[part]:true}}):null;
  }
  function togglePart(storage,part){
    const campaign=readCampaign(storage);
    return campaign.owned.includes(part)?writeCampaign(storage,{...campaign,equipped:{...campaign.equipped,[part]:!campaign.equipped[part]}}):null;
  }
  function settleMining(storage,mission,difficulty,attempt,cargo,remainingCharges){
    const campaign=readCampaign(storage),index=MINING_MISSIONS.indexOf(mission);
    if(campaign.receipts.some(receipt=>receipt.attempt===attempt))return campaign;
    const run=missionVariant(mission,difficulty,campaign.equipped);
    if(!['normal','hard'].includes(difficulty)||!attempt||index<0||!missionUnlocked(campaign,index)||
       !validCargo(run,cargo)||!goalFilled(run,cargo)||!Number.isSafeInteger(remainingCharges)||remainingCharges<0||
       remainingCharges>run.charges||Object.values(cargo).reduce((sum,amount)=>sum+amount,0)>run.charges-remainingCharges)return null;
    const payment=campaign.wallet.paid[mission.id];
    if(!payment)return null;
    delete campaign.wallet.paid[mission.id];
    campaign.wallet.spent.push({attempt,mission:mission.id,payment});
    const saved=writeCampaign(storage,{...campaign,receipts:[...campaign.receipts,{attempt,mission:mission.id,difficulty,
      cargo:{...cargo},charges:remainingCharges,maxCharges:run.charges,completedAt:Date.now()}]});
    return saved?.receipts.some(receipt=>receipt.attempt===attempt)?saved:null;
  }
  const arcadeLane=width=>({left:.16*width,right:.64*width});
  const arcadeBeamFloor=(a,b,c,d)=>a-Math.max(0,d-Math.max(0,c-b));
  function arcadeDriftStep(x,width,direction,steering,drift,dt){
    const {left,right}=arcadeLane(width),next=Math.max(40,Math.min(width-40,x+(direction*steering+drift)*Math.min(.1,Math.max(0,dt))));
    return {x:next,outside:next<left||next>right,hint:next<left?'right':next>right||drift>0&&next>right-.08*width?'left':drift<0&&next<left+.08*width?'right':null};
  }
  function deterministicRandom(seed){let value=seed>>>0;return()=>(value=Math.imul(1664525,value)+0x3c6ef35f>>>0)/0x100000000;}
  global.LandnamArcadeCampaign=Object.freeze({SAVE_KEY,CHAPTERS,MINING_MISSIONS,PARTS,ROCKETS,blankCampaign,completed,completedCount,
    missionUnlocked,goalFilled,missionVariant,availableMinerals,canBuy,partUnlocked,readCampaign,writeCampaign,buyPart,togglePart,settleMining,ECONOMY,balance,fmt,receiptEarnings,nextFuelReserve,fuelQuote,fundMission,buyPlacement,arcadeLane,arcadeBeamFloor,
    arcadeDriftStep,deterministicRandom});
})(globalThis);
