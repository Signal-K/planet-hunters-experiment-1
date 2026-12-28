/** Isolated practice terrain, generated once through the actual TakeOn DEM/voxel pipeline.
 * The solar sample supplies the broad elevation, a small local training landform
 * supplies a traversable ridge and crater bowl. This is game-scaled procedural
 * geography, not a claim about a measured lunar crater. No real site is changed.
 */
export function practiceRelief<T extends { source: string; size: number; heights: readonly number[] }>(dem:T, worldSize:number):T {
  const size=dem.size, center=(size-1)/2, step=worldSize/(size-1)
  const heights=dem.heights.map((base,i)=>{
    const x=(i%size-center)*step, y=(Math.floor(i/size)-center)*step
    const d=Math.hypot(x,y)
    const r=Math.hypot(x-5.8,y+4.8)
    const bowl=-.21*Math.exp(-((r/3.4)**2))
    const rim=.26*Math.exp(-(((r-5.6)/2.7)**2))
    const ridge=.18*Math.exp(-(((x+y+5)/4.4)**2))
    const roll=.06*Math.sin(x/4.2+y/6.5)+.045*Math.cos(y/3.7-x/6)
    // A small landing apron transitions smoothly into the landforms.
    const t=Math.max(0,Math.min(1,(d-1.2)/2.9))
    const blend=t*t*(3-2*t)
    return Math.max(.08,Math.min(.95,.46+blend*(.24*(base-.5)+bowl+rim+ridge+roll)))
  })
  return {...dem, source:dem.source+' · game-scaled practice relief v1', heights} as T
}
export interface PracticeTile {x:number;y:number}
interface ProspectWorld {
  inBounds(x:number,y:number):boolean; isSolid(x:number,y:number):boolean
  height(x:number,y:number):number; step(x:number,y:number,nx:number,ny:number):number
  get(x:number,y:number,z:number):number
}
export interface PracticeProspect {tile:PracticeTile; approach:PracticeTile; steps:number}
const DIRS=[[1,0],[0,1],[-1,0],[0,-1]] as const
const dist=(a:PracticeTile,b:PracticeTile)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y)
export function findPracticeProspect(world:ProspectWorld,start:PracticeTile,maxClimb:number,isOre:(material:number)=>boolean):PracticeProspect|null {
  const seen=new Set([start.x+','+start.y])
  const q=[{p:start,steps:0}]
  const found:Array<PracticeProspect & {score:number}>=[]
  for(let i=0;i<q.length;i++){
    const {p,steps}=q[i]
    for(const [dx,dy] of DIRS){
      const tile={x:p.x+dx,y:p.y+dy}
      if(!world.inBounds(tile.x,tile.y)||!world.isSolid(tile.x,tile.y))continue
      const h=world.height(tile.x,tile.y), myHeight=world.height(p.x,p.y)
      // A shallow actual mineral voxel under up to two surface layers, with
      // a standing point the real route planner can reach on safe steps.
      if(steps>=2&&dist(tile,start)>=3&&Math.abs(h-myHeight)<=1){
        for(let depth=0;depth<=2&&h-depth>0;depth++){
          if(!isOre(world.get(tile.x,tile.y,h-depth)))continue
          const score=steps*4+depth+Math.abs((tile.x-start.x)-(tile.y-start.y))*.65
          found.push({tile,approach:p,steps,score});break
        }
      }
      const key=tile.x+','+tile.y
      if(steps<5&&!seen.has(key)&&Math.abs(world.step(p.x,p.y,tile.x,tile.y))<=maxClimb){
        seen.add(key);q.push({p:tile,steps:steps+1})
      }
    }
  }
  const best=found.sort((a,b)=>a.score-b.score)[0]
  return best?{tile:best.tile,approach:best.approach,steps:best.steps}:null
}
