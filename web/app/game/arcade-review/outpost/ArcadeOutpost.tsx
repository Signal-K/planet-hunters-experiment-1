'use client'
import Link from 'next/link'
import {useEffect,useMemo,useState} from 'react'
import {defaultSpec,LocalSync} from '@takeon/engine'
import {TARGETS} from '@/lib/data/targets'
import TakeOnMount from '@/components/takeon/TakeOnMount'
import {isolatedPracticeStorage,PRACTICE_FIELD_PREFIX} from '@/lib/takeon/isolatedPracticeStorage'
import {ARCADE_REVIEW_SCOPE as scope} from '@/lib/arcade-review-scope'
import styles from '../review.module.css'
import {receiveRelay,type RelayReceipt} from '@/lib/arcade-relay'
const moon=TARGETS.find(t=>t.id==='moon')!
export default function ArcadeOutpost(){
  const rover=useMemo(()=>defaultSpec(),[])
  const adapter=useMemo(()=>new LocalSync(typeof window==='undefined'?undefined:isolatedPracticeStorage(PRACTICE_FIELD_PREFIX)),[])
  const [status,setStatus]=useState('Preparing outpost…')
  const [ready,setReady]=useState(false)
  const [relay,setRelay]=useState<RelayReceipt|null>(null)
  useEffect(()=>{const r=receiveRelay(localStorage);setRelay(r);if(!r||r.reading)return;const t=window.setTimeout(()=>setRelay(receiveRelay(localStorage)),Math.max(0,r.availableAt-Date.now())+100);return()=>window.clearTimeout(t)},[])
  return <main className={styles.outpost} aria-label="Local arcade outpost" data-testid="arcade-outpost">
    <TakeOnMount missionId="solar:moon:prime" bodyId="moon" target={moon} zone="prime" adapter={adapter} rover={rover} startView="iso"
      requireSolarTerrain allowSolarFieldCreation solarMining practiceDetail practiceViewOnly
      onReady={state=>{setStatus(state.structures.length===0?'Win challenges to grow your outpost':`${state.structures.length} installed module${state.structures.length===1?'':'s'}`);setReady(true)}}
      onError={()=>{setStatus('Outpost unavailable · return and retry');setReady(false)}}
      className={styles.field}/>
    <header className={styles.outpostHeader}><div>Moon outpost <small>Local practice</small></div><Link href={scope.entry}>Challenges</Link></header>
    {relay&&<aside className={styles.relayFeed} data-testid="outpost-relay"><img src="/art/payloads/planetary-survey-satellite.svg" alt="Lunar orbital relay"/><div><strong>Lunar relay · in orbit</strong><small data-testid="relay-reading">{relay.reading?`Calibration received · altitude ×${relay.reading.altitude.toFixed(2)}`:'Downlink pending…'}</small><small>{relay.reading?new Date(relay.reading.receivedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})+' · simulated telemetry':'Simulated telemetry'}</small></div></aside>}
    <div className={styles.outpostStatus} role="status" data-testid="arcade-outpost-status" data-ready={ready||undefined}>{status}</div>
  </main>
}
