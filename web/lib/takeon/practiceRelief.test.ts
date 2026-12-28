import { describe,expect,it } from 'vitest'
import { practiceRelief, findPracticeProspect } from './practiceRelief'
describe('isolated practice relief',()=>{
  it('creates deterministic real DEM elevations without changing source material samples',()=>{
    const dem={source:'test',size:81,heights:Array(81*81).fill(.5),surfaceMaterials:Array(81*81).fill(110)}
    const relief=practiceRelief(dem,96)
    expect(relief).toEqual(practiceRelief(dem,96))
    expect(relief.surfaceMaterials).toEqual(dem.surfaceMaterials)
    expect(dem.heights.every(value=>value===.5)).toBe(true)
    expect(Math.max(...relief.heights)-Math.min(...relief.heights)).toBeGreaterThan(.3)
    expect(relief.heights.every(value=>value>=0&&value<=1)).toBe(true)
  })
  it('selects a reachable non-adjacent real shallow ore column',()=>{
    const world={
      inBounds:(x:number,y:number)=>x>=0&&y>=0&&x<11&&y<11,
      isSolid:()=>true,height:()=>6,step:()=>0,
      get:(x:number,y:number,z:number)=>x===8&&y===5&&z===4?33:110
    }
    const result=findPracticeProspect(world,{x:5,y:5},1,id=>id===33)
    expect(result?.tile).toEqual({x:8,y:5})
    expect(result?.approach).toEqual({x:7,y:5})
    expect(result?.steps).toBe(2)
    expect(findPracticeProspect(world,{x:5,y:5},1,id=>id===34)).toBeNull()
    expect(findPracticeProspect({...world,step:()=>3},{x:5,y:5},1,id=>id===33)).toBeNull()
  })
})
