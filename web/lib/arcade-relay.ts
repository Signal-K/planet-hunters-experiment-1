/** Local arcade instrument ledger — deliberately not a Research or agency account. */
const KEY='landnam-arcade-relay-v1'
export const RELAY_SITE='moon-relay-overhead'
export const DOWNLINK_MS=15000
export type RelayReceipt={version:1;id:'practice-lunar-relay-v1';site:typeof RELAY_SITE;deployedAt:number;availableAt:number;altitude:number;reading?:{id:'practice-lunar-relay-calibration-v1';receivedAt:number;altitude:number}}
export function readRelay(storage:Storage):RelayReceipt|null {
 try {
  const r=JSON.parse(storage.getItem(KEY)||'null') as RelayReceipt|null
  if(!r||r.version!==1||r.id!=='practice-lunar-relay-v1'||r.site!==RELAY_SITE||!Number.isFinite(r.deployedAt)||r.deployedAt<=0||r.availableAt!==r.deployedAt+DOWNLINK_MS||!Number.isFinite(r.altitude)||r.altitude<.75||r.altitude>1.35)return null
  if(r.reading&&(r.reading.id!=='practice-lunar-relay-calibration-v1'||r.reading.receivedAt!==r.availableAt||r.reading.altitude!==r.altitude))return null
  return r
 }catch{return null}
}
/** Called only after the real TakeOn orbital-site mark succeeds. Replay returns same record. */
export function deployRelay(storage:Storage,site:string,altitude:number,now=Date.now()):RelayReceipt|null {
 const existing=readRelay(storage)
 if(existing)return existing
 if(site!==RELAY_SITE||!Number.isFinite(altitude)||altitude<.75||altitude>1.35||!Number.isFinite(now)||now<=0)return null
 const r:RelayReceipt={version:1,id:'practice-lunar-relay-v1',site:RELAY_SITE,deployedAt:now,availableAt:now+DOWNLINK_MS,altitude}
 try{storage.setItem(KEY,JSON.stringify(r));return r}catch{return null}
}
/** One deterministic local simulated telemetry sample, materialized after wall-clock availability. */
export function receiveRelay(storage:Storage,now=Date.now()):RelayReceipt|null {
 const r=readRelay(storage)
 if(!r||r.reading||now<r.availableAt)return r
 const next:RelayReceipt={...r,reading:{id:'practice-lunar-relay-calibration-v1',receivedAt:r.availableAt,altitude:r.altitude}}
 try{storage.setItem(KEY,JSON.stringify(next));return next}catch{return r}
}
