import { describe, expect, it } from 'vitest'
import { planSolarRecovery } from './outpost-solar-recovery'
const frame = {id:'frame',type:'habitat-frame',pos:{x:10,y:10}}
const solar = {id:'existing-array',type:'solar-array',pos:{x:20,y:10}}
const field = {
  structures:[frame,solar], powered: new Set<string>(), daylight:true,
  rover:{x:10,y:9}, landing:{x:11,y:10}, solid:()=>true, height:()=>3,
}
describe('outpost solar recovery',()=>{
 it('repositions the existing array, not the frame, onto a safe tile',()=>{
  const plan=planSolarRecovery(field)
  expect(plan).toEqual({kind:'move',id:solar.id,to:{x:11,y:9}})
  expect(field.structures[1].pos).toEqual({x:20,y:10})
  if(plan.kind==='move') expect(planSolarRecovery({...field,structures:[frame,{...solar,pos:plan.to}]})).toEqual({kind:'in-range'})
 })
 it('uses the square Go power radius and distinguishes unavailable daylight',()=>{
  const structures=[frame,{...solar,pos:{x:15,y:15}}]
  expect(planSolarRecovery({...field,daylight:false,structures})).toEqual({kind:'wait-daylight'})
  expect(planSolarRecovery({...field,structures})).toEqual({kind:'in-range'})
 })
 it('leaves an already powered frame and ambiguous layouts alone',()=>{
  expect(planSolarRecovery({...field,powered:new Set(['frame'])})).toEqual({kind:'already-powered'})
  expect(planSolarRecovery({...field,structures:[frame,solar,{...solar,id:'second'}]})).toEqual({kind:'not-applicable'})
 })
 it('does not disconnect a previously served fixture or place onto void',()=>{
  const pylon={id:'relay',type:'pylon',pos:{x:25,y:10}}
  expect(planSolarRecovery({...field,structures:[frame,solar,pylon]})).toEqual({kind:'no-layout'})
  expect(planSolarRecovery({...field,solid:()=>false})).toEqual({kind:'no-layout'})
 })
})
