'use client'

import Link from 'next/link'
import { useCallback,useEffect,useRef,useState } from 'react'
import MiningCanvas from '@/components/game/screens/MiningCanvas'
import { MiningActionButton, MiningDPad } from '@/components/game/screens/MiningControls'
import { paletteForTarget } from '@/lib/mining/laserPalette'
import { MINERAL_META } from '@/lib/data/minerals'
import { earnPracticeMeteorModule } from '@/lib/takeon/practiceMeteorDelivery'
import { showerPreset } from '@/lib/data/showers'
import styles from './arcade.module.css'

const GOAL=5, LIMIT=75
const preset=showerPreset('orionids-2026')!
const palette=paletteForTarget({id:'orionids-shower-field', type:'asteroid'})
const SCORE_KEY='landnam-arcade-meteor-best-v1'
type Phase='start'|'loading'|'playing'|'won'|'lost'|'error'
type Result={caught:number;seconds:number;won:boolean}

export default function PracticeShower({exitHref='/game/arcade-review',sandboxHref='/game/arcade-review/outpost'}:{exitHref?:string;sandboxHref?:string}){
  const [phase,setPhase]=useState<Phase>('start')
  const phaseRef=useRef<Phase>('start')
  const [round,setRound]=useState(0)
  const [score,setScore]=useState(0)
  const scoreRef=useRef(0)
  const [remaining,setRemaining]=useState(LIMIT)
  const startRef=useRef(0)
  const [ready,setReady]=useState(false)
  const [pressed,setPressed]=useState(false)
  const [result,setResult]=useState<Result|null>(null)
  const [moduleEarned,setModuleEarned]=useState(false)
  const [best,setBest]=useState<number|null>(null)
  const fireRef=useRef<(()=>void)|null>(null)
  const scrollRef=useRef<((dx:number)=>void)|null>(null)
  const steerRef=useRef<((dir:number)=>void)|null>(null)
  const altitudeRef=useRef<((dir:number)=>void)|null>(null)
  const catchRef=useRef<(()=>boolean)|null>(null)
  const cueRef=useRef<((isReady:boolean)=>void)|null>(setReady)
  const pressTimer=useRef<number|null>(null)
  const transition=(next:Phase)=>{phaseRef.current=next;setPhase(next)}
  useEffect(()=>{try{const v=Number(localStorage.getItem(SCORE_KEY));if(v>0&&Number.isFinite(v))setBest(v)}catch{}},[])
  const start=()=>{
    scoreRef.current=0;setScore(0);setRemaining(LIMIT);setReady(false);setResult(null);setModuleEarned(false)
    startRef.current=0;setRound(v=>v+1);transition('loading')
  }
  const finish=useCallback((won:boolean)=>{
    if(phaseRef.current!=='playing')return
    phaseRef.current=won?'won':'lost'
    setPhase(phaseRef.current)
    const seconds=Math.min(LIMIT,Math.max(1,Math.ceil((Date.now()-startRef.current)/1000)))
    setResult({won,caught:scoreRef.current,seconds})
    if(won){
      try{
        const prior=Number(localStorage.getItem(SCORE_KEY))
        const next=prior>0&&Number.isFinite(prior)?Math.min(prior,seconds):seconds
        localStorage.setItem(SCORE_KEY,String(next));setBest(next)
        setModuleEarned(earnPracticeMeteorModule(localStorage,scoreRef.current,seconds))
      }catch{}
    }
  },[])
  useEffect(()=>{
    if(phase!=='playing')return
    const tick=()=>{
      const left=Math.max(0,LIMIT-Math.floor((Date.now()-startRef.current)/1000))
      setRemaining(left);if(left===0)finish(false)
    }
    const timer=window.setInterval(tick,200)
    return()=>window.clearInterval(timer)
  },[phase,finish])
  const collect=useCallback((mineral:string)=>{
    if(phaseRef.current!=='playing'||mineral!==preset.resourceId)return
    if(Date.now()-startRef.current>=LIMIT*1000){finish(false);return}
    scoreRef.current=Math.min(GOAL,scoreRef.current+1)
    setScore(scoreRef.current)
    if(scoreRef.current===GOAL)finish(true)
  },[finish])
  const catchPress=useCallback(()=>{
    if(phaseRef.current!=='playing')return
    catchRef.current?.()
    setPressed(true)
    if(pressTimer.current!==null)window.clearTimeout(pressTimer.current)
    pressTimer.current=window.setTimeout(()=>setPressed(false),130)
  },[])
  useEffect(()=>{
    const down=(e:KeyboardEvent)=>{
      if(phaseRef.current!=='playing')return
      if(e.code==='KeyC'){e.preventDefault();if(!e.repeat)catchPress()}
      if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code)){
        e.preventDefault()
        if(e.code==='ArrowLeft'||e.code==='ArrowRight')steerRef.current?.(e.code==='ArrowLeft'?-1:1)
        else altitudeRef.current?.(e.code==='ArrowUp'?-1:1)
      }
    }
    const up=(e:KeyboardEvent)=>{
      if(e.code==='ArrowLeft'||e.code==='ArrowRight')steerRef.current?.(0)
      if(e.code==='ArrowUp'||e.code==='ArrowDown')altitudeRef.current?.(0)
    }
    window.addEventListener('keydown',down);window.addEventListener('keyup',up)
    return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);if(pressTimer.current!==null)window.clearTimeout(pressTimer.current)}
  },[catchPress])
  const live=phase==='loading'||phase==='playing'
  return <main className={`theme-blueprint ${styles.shell}`} aria-label="Meteor catch practice">
    <header className={styles.header}>
      <span>Meteor catch <small>Practice only</small></span>
      {live&&<div className={styles.score} aria-live="polite"><strong data-testid="arcade-score">{score}/{GOAL}</strong><span data-testid="arcade-timer">{remaining}s</span></div>}
      <Link href={exitHref}>Exit</Link>
    </header>
    {live?<section className={styles.scene} aria-label="Meteor flight">
      <MiningCanvas key={round} palette={palette} landscapeKey="orionids-shower-field" minerals={[]} mineralMeta={MINERAL_META}
        onCollect={collect} onReady={()=>{if(phaseRef.current==='loading'){startRef.current=Date.now();transition('playing')}}}
        onFailure={()=>transition('error')} fireRef={fireRef} scrollRef={scrollRef} steerRef={steerRef} altitudeRef={altitudeRef}
        catchRain catchOnly catchRef={catchRef} onCatchCueRef={cueRef} debrisPreset={preset} fireballCaughtAt={1}
      />
      {phase==='loading'&&<div className={styles.loading} role="status">Preparing flight…</div>}
      {phase==='playing'&&<>
        <MiningDPad disabled={false} onAltitude={dir=>altitudeRef.current?.(dir)} onSpeed={dir=>steerRef.current?.(dir)} />
        <div className={styles.catchDock}><MiningActionButton action="catch" label="Catch" keyLabel="C" ready={ready} pressed={pressed} onPress={catchPress} testId="arcade-catch" /></div>
        {score===0&&<span className={styles.hint}>Steer into the beam · Catch when it lights</span>}
      </>}
    </section>:<section className={styles.brief}>
      {result?<>
        <p className={styles.kicker}>{result.won?'FLIGHT COMPLETE':'TIME UP'}</p>
        <h1 data-testid="arcade-outcome">{result.won?'Fragments secured':'Try another pass'}</h1>
        <div className={styles.resultScore}>{result.caught}/{GOAL}<small>caught · {result.seconds}s</small></div>
        {best!==null&&<p>Local best: {best}s</p>}
        {result.won&&moduleEarned&&<p>Solar array earned · return to practice outpost.</p>}
      </>:<>
        <p className={styles.kicker}>ARCADE · ORIONIDS</p><h1>{phase==='error'?'Flight unavailable':'Catch 5 fragments'}</h1>
        <p>{phase==='error'?'Retry the existing flight scene.':'75 seconds. Steer the ship and catch fragments in the collector beam.'}</p>
      </>}
      <button className={styles.primary} onClick={start} data-testid="arcade-start">{phase==='start'?'Start flight':'Fly again'}</button>
      <Link className={styles.secondary} href={sandboxHref}>Return to sandbox practice</Link>
      <small>Local practice only. No agency currency, inventory or event badge.</small>
    </section>}
  </main>
}
