import type { Simulation } from '@takeon/engine'

const KEY='landnam-arcade-meteor-module-v1'
export const METEOR_MODULE_ID='practice-meteor-solar-array-v1'
const REQUIRED=5
type Receipt={version:1;module:'solar-array';caught:5;earnedAt:number;deliveredAt?:number}
function read(storage:Storage):Receipt|null{
  try{
    const raw=storage.getItem(KEY)
    if(!raw)return null
    const value=JSON.parse(raw) as Partial<Receipt>
    return value.version===1&&value.module==='solar-array'&&value.caught===REQUIRED&&typeof value.earnedAt==='number'&&Number.isFinite(value.earnedAt)&&value.earnedAt>0
      ? value as Receipt:null
  }catch{return null}
}
/** Called only by completed real practice collection. No money or production inventory. */
export function earnPracticeMeteorModule(storage:Storage,caught:number,seconds:number):boolean{
  if(caught!==REQUIRED||!Number.isFinite(seconds)||seconds<=0||seconds>75)return false
  if(read(storage))return true
  try{storage.setItem(KEY,JSON.stringify({version:1,module:'solar-array',caught:REQUIRED,earnedAt:Date.now()}));return true}catch{return false}
}
/** Uses the existing TakeOn host structure API, as in recoverOperationalLayout.
 * The practice receipt is an explicit installed utility reward, not cargo.
 * No structure/terrain changes when there is no receipt or safe free tile.
 */
export function installEarnedPracticeModule(sim:Simulation,storage:Storage):'none'|'existing'|'installed'{
  const receipt=read(storage)
  if(!receipt)return 'none'
  if(sim.structures.some(s=>s.id===METEOR_MODULE_ID))return 'existing'
  if(receipt.deliveredAt)return 'none'
  const home=sim.landingSite, rover=sim.rover.pos
  const free=(x:number,y:number)=>sim.world.inBounds(x,y)&&sim.world.isSolid(x,y)
    &&!(x===rover.x&&y===rover.y)&&!(x===home.x&&y===home.y)
    &&!sim.structures.some(s=>s.pos.x===x&&s.pos.y===y)
    &&Math.abs(sim.world.step(home.x,home.y,x,y))<=sim.rover.stats.maxClimb
  // Closest free safe tile on the landing apron, away from the first
  // prospect route when possible. Existing placements are never moved.
  const candidates=[[-1,0],[0,-1],[0,1],[1,0]]
  const slot=candidates.map(([dx,dy])=>({x:home.x+dx,y:home.y+dy})).find(p=>free(p.x,p.y))
  if(!slot)return 'none'
  sim.structures.push({id:METEOR_MODULE_ID,type:'solar-array',pos:slot,buffer:{}})
  sim.tick()
  return sim.structures.some(s=>s.id===METEOR_MODULE_ID)?'installed':'none'
}
/** Mark delivery only after the installed structure is durably saved. */
export function markPracticeModuleDelivered(storage:Storage){
  const value=read(storage)
  if(!value||value.deliveredAt)return
  try{storage.setItem(KEY,JSON.stringify({...value,deliveredAt:Date.now()}))}catch{}
}
