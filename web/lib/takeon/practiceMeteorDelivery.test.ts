import {describe,expect,it} from 'vitest'
import type {Simulation} from '@takeon/engine'
import {earnPracticeMeteorModule,installEarnedPracticeModule,markPracticeModuleDelivered,METEOR_MODULE_ID} from './practiceMeteorDelivery'
function storage():Storage{
  const map=new Map<string,string>()
  return {get length(){return map.size},getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,v)},removeItem:k=>{map.delete(k)},key:i=>Array.from(map.keys())[i]??null,clear:()=>map.clear()}
}
function field(){
  return {structures:[{id:'existing-player-tile',type:'cache',pos:{x:9,y:10},buffer:{}}],landingSite:{x:10,y:10},rover:{pos:{x:10,y:10},stats:{maxClimb:1}},world:{inBounds:()=>true,isSolid:()=>true,step:()=>0},tick:()=>{}} as unknown as Simulation
}
describe('earned arcade practice module',()=>{
  it('never installs for a partial or timed-out round',()=>{
    const store=storage(),sim=field()
    expect(earnPracticeMeteorModule(store,4,25)).toBe(false)
    expect(earnPracticeMeteorModule(store,5,76)).toBe(false)
    expect(installEarnedPracticeModule(sim,store)).toBe('none')
    expect(sim.structures).toHaveLength(1)
  })
  it('installs once on a free adjacent tile, preserves prior placement, and never regrants after delivered',()=>{
    const store=storage(),sim=field()
    expect(earnPracticeMeteorModule(store,5,38)).toBe(true)
    expect(installEarnedPracticeModule(sim,store)).toBe('installed')
    expect(sim.structures[0]).toMatchObject({id:'existing-player-tile',pos:{x:9,y:10}})
    expect(sim.structures[1]).toMatchObject({id:METEOR_MODULE_ID,type:'solar-array',pos:{x:10,y:9}})
    markPracticeModuleDelivered(store)
    expect(installEarnedPracticeModule(sim,store)).toBe('existing')
    expect(earnPracticeMeteorModule(store,5,20)).toBe(true)
    expect(sim.structures.filter(s=>s.id===METEOR_MODULE_ID)).toHaveLength(1)
    sim.structures.pop()
    expect(installEarnedPracticeModule(sim,store)).toBe('none')
  })
})
