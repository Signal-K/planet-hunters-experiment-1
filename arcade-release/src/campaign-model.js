/* The sole guest arcade campaign model. This is not a production account ledger.
 * IDs and calculations are preserved from the exact approved Jan 1 review.
 * Source data, save decoder, unlocks, purchases and settlement belong here;
 * presentation modules are consumers, not competing authorities.
 */
(function (global) {
  'use strict';
  const SAVE_KEY = 'landnam.arcade.mining-campaign.v2';
  const MINING_MISSIONS = [{id:"lunar-first-haul",title:"First haul",destination:"Moon",world:"moon",palette:"metal",terrain:"Crater plain",rocket:"explorer",speed:28,steering:94,gap:150,laserTier:1,charges:12,seed:821,minerals:["iron","silicon"],lead:["iron","iron","silicon","iron"],goal:{iron:2},brief:"Move above Fe. Hold Fire and release when full."},
    {id:"lunar-silicates",title:"Crater silicates",destination:"Moon",world:"moon",palette:"stony",terrain:"Rocky crater",rocket:"explorer",speed:39,steering:104,gap:170,laserTier:1,charges:13,seed:432,descent:.72,minerals:["silicon","iron","aluminium","cobalt"],lead:["silicon","iron","silicon","aluminium","silicon","silicon","iron"],goal:{silicon:3,iron:1},brief:"Descend to reach deeper Si and Fe seams. Hold Fire and release when full."},
    {id:"mars-iron",title:"Iron plains",destination:"Mars",world:"mars",palette:"mars",terrain:"Rust plains",rocket:"surveyor",speed:47,steering:115,gap:180,laserTier:1,charges:14,seed:221,drift:43,minerals:["iron","silicon","copper","cobalt"],lead:["iron","silicon","iron","copper","iron","iron"],goal:{iron:3,copper:1},brief:"Drift pushes the ship right. Steer left to stay in the mining lane, then mine Fe and Cu."},
    {id:"mars-metals",title:"Deep metals",destination:"Mars",world:"mars",palette:"mars",terrain:"Dunes",rocket:"prospector",speed:57,steering:116,gap:220,laserTier:2,charges:16,seed:733,descent:.85,drift:36,minerals:["iron","cobalt","silicon","copper"],lead:["iron","silicon","cobalt","iron","copper","cobalt","iron","cobalt"],goal:{iron:2,cobalt:2},brief:"Match the mining lane and descend for deeper Co. Collect Fe and Co."},
    {id:"ceres-carbon",title:"Carbon crust",destination:"Ceres",world:"ceres",palette:"bennu",terrain:"Dark rubble",rocket:"prospector",speed:61,steering:120,gap:215,laserTier:2,charges:17,seed:311,drift:-60,minerals:["carbon","ice","nickel"],lead:["carbon","ice","carbon","nickel","carbon","ice","carbon"],goal:{carbon:3,ice:1},brief:"Drift pushes left. Steer right to stay in the lane, then catch C and ice."},
    {id:"ceres-ice",title:"Ice ridges",destination:"Ceres",world:"ceres",palette:"icy-moon",terrain:"Ice ridges",rocket:"prospector",speed:69,steering:130,gap:245,laserTier:2,charges:18,seed:481,descent:.95,drift:64,minerals:["ice","carbon","nickel"],lead:["ice","carbon","nickel","ice","carbon","ice","nickel","carbon","ice"],goal:{ice:3,carbon:2},brief:"Counter the fast right drift. Descend to reach ice and carbon."}];
  const PARTS = {capacitor:{name:"Laser capacitor",image:"/parts/laser_drill_t2.png",cost:{iron:2,silicon:2},effect:"+4 charges"},
    drill:{name:"Deep laser",image:"/parts/plasma_drill_t3.png",cost:{iron:3,copper:1},effect:"+1 laser tier"},
    thruster:{name:"Manoeuvring thruster",image:"/parts/fusion_drive_t2.png",cost:{silicon:3,iron:3},effect:"+25% steering"}};
  const CHAPTERS = [...new Set(MINING_MISSIONS.map(m => m.world))];
  const ROCKETS = Object.freeze({
    explorer: Object.freeze({name: 'Explorer', image: '/mission-ui/explorer/landscape.png', portrait: '/mission-ui/explorer/portrait.png', field: '/art/scenes/arcade/vehicles/parts/light-upper-right.png'}),
    surveyor: Object.freeze({name: 'Surveyor', image: '/art/scenes/arcade/vehicles/workshop/capsule-upper-up.png', field: '/art/scenes/arcade/vehicles/workshop/capsule-upper-up.png'}),
    prospector: Object.freeze({name: 'Prospector', image: '/art/scenes/arcade/vehicles/06-transfer-craft-right.png', field: '/art/scenes/arcade/vehicles/06-transfer-craft-right.png'})
  });
  const blankCampaign = () => ({receipts: [], owned: [], equipped: {}});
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
    for(const part of campaign.owned)for(const [key,qty] of Object.entries(PARTS[part].cost))stock[key]=(stock[key]??0)-qty;
    return stock;
  }
  function canBuy(campaign, part) {
    if(!Object.hasOwn(PARTS,part)||campaign.owned.includes(part))return false;
    const stock=availableMinerals(campaign);
    return Object.entries(PARTS[part].cost).every(([key,qty])=>(stock[key]??0)>=qty);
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
      for(const part of Array.isArray(raw?.owned)?raw.owned:[])if(canBuy(campaign,part))campaign.owned.push(part);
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
    missionUnlocked,goalFilled,missionVariant,availableMinerals,canBuy,readCampaign,buyPart,togglePart,settleMining,arcadeLane,arcadeBeamFloor,
    arcadeDriftStep,deterministicRandom});
})(globalThis);
