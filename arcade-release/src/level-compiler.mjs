// TakeOn Level / Action envelope. Landnám owns this inert translation to its quest runtime.
// No eval, dynamic operations, external assets, accounts or executable content.
const ids=['lunar-first-haul','lunar-silicates','mars-iron','mars-metals','ceres-carbon','ceres-ice'];
export const LEVEL_IDS=Object.freeze(ids);
const fields=['rocket','palette','terrain','speed','steering','gap','laserTier','charges','seed','descent','hasDescent','drift','hasDrift'];
const num={speed:[10,75],steering:[50,140],gap:[110,300],laserTier:[1,3],charges:[5,40],seed:[1,9999],drift:[-100,100]};
const allowed={moon:['iron','silicon','aluminium','cobalt'],mars:['iron','silicon','copper','cobalt'],ceres:['carbon','ice','nickel']};
const fail=m=>{throw new Error(m)};
const exact=(o,keys)=>{if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('Unexpected or missing fields: '+keys.join(', '))};
export function compileLevel(level,meta){
 exact(level,['id','sceneId','actions']);const i=ids.indexOf(level.id);if(i<0||!meta||meta.world!==['moon','moon','mars','mars','ceres','ceres'][i]||level.sceneId!==meta.world+'-mining')fail('Unknown level or changed scene binding');
 const expectedRocket=['explorer','explorer','surveyor','prospector','prospector','prospector'][i];
 const expectedPalette=['metal','stony','mars','mars','bennu','icy-moon'][i],expectedTerrain=['Crater plain','Rocky crater','Rust plains','Dunes','Dark rubble','Ice ridges'][i];
 if(!Array.isArray(level.actions)||level.actions.length<5||level.actions.length>64)fail('Invalid actions');
 let config,minerals=[],lead=[],goal={},stage=0;
 for(const a of level.actions){
  exact(a,['operation','parameters']);const p=a.parameters;
  switch(a.operation){
   case 'configure-mining':
    if(stage!==0||config)fail('Configure mining once and first');exact(p,fields);
    for(const [key,[lo,hi]] of Object.entries(num))if(!Number.isInteger(p[key])||p[key]<lo||p[key]>hi)fail('Invalid '+key+' (range '+lo+'–'+hi+')');
    if(p.rocket!==expectedRocket||p.palette!==expectedPalette||p.terrain!==expectedTerrain)fail('Rocket, palette and terrain are preserved for the pilot; the corresponding live assets are not interchangeable yet.');
    if(typeof p.hasDescent!=='boolean'||typeof p.hasDrift!=='boolean'||!Number.isFinite(p.descent)||p.descent<0||p.descent>1||(!p.hasDescent&&p.descent!==0)||(!p.hasDrift&&p.drift!==0))fail('Invalid descent/drift');
    if(p.hasDescent!==[false,true,false,true,false,true][i]||p.hasDrift!==(i>=2)||p.hasDrift&&(i===4?p.drift>=0:p.drift<=0))fail('Keep the authored descent and drift direction for the current tutorial.');
    config={...p};stage=1;break;
   case 'ore-type':
    if(stage!==1)fail('Ore types belong after configuration');exact(p,['material']);if(!allowed[meta.world].includes(p.material)||minerals.includes(p.material))fail('Unsupported or duplicate ore type');minerals.push(p.material);break;
   case 'ore-lead':
    if(stage!==1&&stage!==2)fail('Ore lead belongs before goals');stage=2;exact(p,['material']);if(!minerals.includes(p.material))fail('Lead material must be a declared ore type');lead.push(p.material);break;
   case 'ore-goal':
    if(stage!==2&&stage!==3)fail('Goals belong after lead sequence');stage=3;exact(p,['material','quantity']);if(!minerals.includes(p.material)||Object.hasOwn(goal,p.material)||!Number.isInteger(p.quantity)||p.quantity<1||p.quantity>20)fail('Invalid or duplicate ore goal');goal[p.material]=p.quantity;break;
   case 'return-haul':
    if(stage!==3)fail('Return haul must be last');stage=4;exact(p,[]);break;
   default:fail('Unsupported operation: '+a.operation)
  }
 }
 if(stage!==4||minerals.length===0||lead.length===0)fail('Incomplete mining level');
 const expectedGoals=[['iron'],['silicon','iron'],['iron','copper'],['iron','cobalt'],['carbon','ice'],['ice','carbon']][i];
 if(expectedGoals.length!==Object.keys(goal).length||expectedGoals.some(k=>!Object.hasOwn(goal,k)))fail('Keep the current tutorial goal materials; quantities may change.');
 const n=Object.values(goal).reduce((s,v)=>s+v,0);if(n+Object.keys(goal).length>config.charges+1||n>=config.charges)fail('Insufficient charges for normal/hard goals.');
 // Bound visible ore supply for the two actual sector renderer layouts.
 const offset=i===1?1200:0,availableWidth=3600-offset-370,spacing=Math.max(i===1?245:110,i===0?180:config.gap);
 if(i<2&&Object.values(goal).some(v=>v+2>Math.floor(availableWidth/spacing)))fail('Goal cannot fit visible lunar deposit supply');
 const {hasDescent,hasDrift,descent,drift,...rest}=config;
 return {id:level.id,title:meta.title,destination:meta.destination,world:meta.world,...rest,...(hasDescent?{descent}:{}),...(hasDrift?{drift}:{}),minerals,lead,goal,brief:meta.brief};
}
