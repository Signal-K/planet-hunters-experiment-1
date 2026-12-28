import {describe,expect,it} from 'vitest'
import {deployRelay,readRelay,receiveRelay,RELAY_SITE,DOWNLINK_MS} from './arcade-relay'
function storage():Storage {const m=new Map<string,string>();return {get length(){return m.size},clear:()=>m.clear(),getItem:k=>m.get(k)??null,key:i=>[...m.keys()][i]??null,removeItem:k=>{m.delete(k)},setItem:(k,v)=>{m.set(k,v)}}}
describe('isolated lunar relay',()=>{
 it('rejects non-site or invalid altitude',()=>{const s=storage();expect(deployRelay(s,'not-overhead',1,100)).toBe(null);expect(deployRelay(s,RELAY_SITE,2,100)).toBe(null);expect(readRelay(s)).toBe(null)})
 it('preserves one relay, one reading and original timestamps',()=>{const s=storage();const a=deployRelay(s,RELAY_SITE,1.02,100)!;expect(a.availableAt).toBe(100+DOWNLINK_MS);expect(receiveRelay(s,a.availableAt-1)).toEqual(a);const b=receiveRelay(s,a.availableAt)!;expect(b.reading).toEqual({id:'practice-lunar-relay-calibration-v1',receivedAt:a.availableAt,altitude:1.02});expect(deployRelay(s,RELAY_SITE,1.2,90000)).toEqual(b);expect(receiveRelay(s,999999)).toEqual(b);expect(s.length).toBe(1)})
 it('does not fabricate a delivered result if storage fails',()=>{const s=storage();s.setItem=()=>{throw new Error('quota')};expect(deployRelay(s,RELAY_SITE,1,100)).toBe(null);expect(readRelay(s)).toBe(null)})
})
