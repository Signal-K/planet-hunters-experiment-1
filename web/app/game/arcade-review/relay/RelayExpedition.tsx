'use client'
import Link from 'next/link'
import {useEffect,useMemo,useRef,useState} from 'react'
import type {FlightSnapshot} from '@takeon/flight-engine'
import TakeOnFlight,{type TakeOnFlightHandle} from '@/components/takeon/TakeOnFlight'
import {TARGETS} from '@/lib/data/targets'
import {flightDestinationLook,flightCraftLook,DEFAULT_LIVERY,seedFromText} from '@/lib/flight/looks'
import {deployRelay,readRelay,RELAY_SITE,type RelayReceipt} from '@/lib/arcade-relay'
import {ARCADE_REVIEW_SCOPE as scope} from '@/lib/arcade-review-scope'
import practice from '../../practice-shower/arcade.module.css'
import flight from '@/components/game/screens/FlightScene.module.css'
import style from './relay.module.css'
const moon=TARGETS.find(t=>t.id==='moon')!
const LIMIT=36
export default function RelayExpedition(){
 const [phase,setPhase]=useState<'ready'|'orbit'|'won'|'lost'|'error'>('ready')
 const [round,setRound]=useState(0),[remaining,setRemaining]=useState(LIMIT),[snap,setSnap]=useState<FlightSnapshot|null>(null)
 const [receipt,setReceipt]=useState<RelayReceipt|null>(null),[replay,setReplay]=useState(false),[armed,setArmed]=useState(false)
 const held=useRef(false)
 const pending=useRef<'won'|'lost'|'error'|null>(null),transitionTimer=useRef<number|null>(null)
 const [pendingOutcome,setPendingOutcome]=useState<'won'|'lost'|'error'|null>(null)
 const ref=useRef<TakeOnFlightHandle|null>(null),started=useRef(0),phaseRef=useRef(phase)
 const config=useMemo(()=>({seed:seedFromText('practice-lunar-relay'),startPhase:'orbit' as const,orbitPeriod:24,sites:[{id:RELAY_SITE,label:'Relay zone',angle:Math.PI/2}],debris:0,pickups:0,boostCharges:0}),[])
 const destination=useMemo(()=>flightDestinationLook(moon,false),[])
 const craft=useMemo(()=>flightCraftLook(null,DEFAULT_LIVERY),[])
 const transition=(p:typeof phase)=>{phaseRef.current=p;setPhase(p)}
 // Keep the same physical control mounted through the end of the gesture.
 // A successful engine mark is durable immediately, but the result screen
 // cannot replace a live pointer target or accept its synthetic click.
 const finish=(result:'won'|'lost'|'error')=>{
  phaseRef.current=result
  if(held.current){pending.current=result;setPendingOutcome(result);return}
  transition(result)
 }
 const lift=()=>{
  held.current=false;setArmed(false)
  if(!pending.current||transitionTimer.current!==null)return
  transitionTimer.current=window.setTimeout(()=>{
   const next=pending.current;pending.current=null;setPendingOutcome(null);transitionTimer.current=null
   if(next)transition(next)
  },200)
 }
 useEffect(()=>()=>{if(transitionTimer.current!==null)window.clearTimeout(transitionTimer.current)},[])
 const start=()=>{held.current=false;pending.current=null;setPendingOutcome(null);setArmed(false);setSnap(null);started.current=0;setRemaining(LIMIT);setRound(v=>v+1);transition('orbit')}
 useEffect(()=>{
  if(phase!=='orbit')return
  const preparingAt=Date.now()
  const timer=window.setInterval(()=>{
   if(phaseRef.current!=='orbit')return
   if(!started.current){if(Date.now()-preparingAt>20000)finish('error');return}
   const left=Math.max(0,LIMIT-Math.floor((Date.now()-started.current)/1000));setRemaining(left)
   if(!left)finish('lost')
  },100)
  return()=>window.clearInterval(timer)
 },[phase])
 const onSnapshot=(s:FlightSnapshot)=>{if(!started.current)started.current=Date.now();setSnap(s);if(held.current&&s.canMark)release()}
 const release=()=>{
  if(phaseRef.current!=='orbit'||!started.current||Date.now()-started.current>=LIMIT*1000)return
  const engine=ref.current,state=engine?.state()
  if(!engine||!state||state.overhead!==RELAY_SITE||!engine.mark())return
  const existing=readRelay(localStorage),r=deployRelay(localStorage,RELAY_SITE,state.altitude)
  if(!r){finish('error');return}
  setReplay(!!existing);setReceipt(r);finish('won')
 }
 return <main className={practice.shell} aria-label="Lunar relay expedition">
  <header className={practice.header}><span>Lunar relay <small>Local practice</small></span><Link href={scope.entry}>Exit</Link></header>
  {phase==='orbit'?<section className={practice.scene}>
   <TakeOnFlight key={round} ref={ref} controls={false} className={flight.canvas} testId="relay-flight-canvas" config={config} destination={destination} craft={craft} onSnapshot={onSnapshot}/>
   <div className={style.flightStatus} role="status"><strong>{remaining}s</strong><span>{pendingOutcome==='won'?'Relay secured · lift finger':pendingOutcome?'Lift finger to continue':!snap?'Preparing orbit…':snap.canMark?'Relay zone overhead':'Wait for the relay zone'}</span></div>
   <div className={style.releaseDock}><button data-testid="relay-release" data-ready={!!snap?.canMark} disabled={!snap} className={style.release} onPointerDown={e=>{e.preventDefault();if(pending.current)return;e.currentTarget.setPointerCapture(e.pointerId);held.current=true;setArmed(true);release()}} onPointerUp={e=>{e.preventDefault();e.stopPropagation();lift()}} onPointerCancel={lift} onLostPointerCapture={lift} onClick={e=>{e.preventDefault();e.stopPropagation();if(e.detail===0&&!pending.current)release()}}>{pendingOutcome==='won'?'Relay secured · lift finger':pendingOutcome?'Lift finger to continue':armed?'Release armed…':'Hold to release'}</button><small>Hold until the orbital marker passes overhead.</small></div>
  </section>:<section className={practice.brief}>
   <p className={practice.kicker}>ARCADE · LUNAR ORBIT</p>
   <h1 data-testid="relay-outcome">{phase==='won'?'Relay deployed':phase==='lost'?'Release window missed':phase==='error'?'Could not save relay':'Deploy a lunar relay'}</h1>
   {phase==='won'&&receipt?<><img className={style.satellite} src="/art/payloads/planetary-survey-satellite.svg" alt="Orbital relay"/><p>{replay?'Existing relay unchanged.':'First simulated downlink in 15 seconds.'}</p></>:<p>{phase==='lost'?'Try another orbit. No instrument was deployed.':phase==='error'?'Storage unavailable. Retry.':'Hold the release control until the relay zone passes overhead.'}</p>}
   <button className={practice.primary} data-testid="relay-start" onClick={start}>{phase==='ready'?'Enter lunar orbit':'Try another orbit'}</button>
   <Link className={practice.secondary} href={scope.sandbox.route}>Return to outpost</Link>
   <small>Local simulated telemetry only. No live research or rewards.</small>
  </section>}
 </main>
}
