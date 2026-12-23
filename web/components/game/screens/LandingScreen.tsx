'use client'

import ScreenFrame from '@/components/layout/frame/ScreenFrame'

import { useEffect, useRef, useState } from 'react'
import type { Target } from '@/lib/data'
import type { RocketTravelSceneParameters } from '@/lib/game-scenes'
import type { MissionZone } from '@/lib/data/mission-zone'
import {
  LANDING_ASCEND_DURATION_MS,
  LANDING_DESCEND_DURATION_MS,
  landingProgress,
} from '@/lib/systems/LandingSystem'
import type { LandingSequenceMode } from '@/lib/engine/scripts/LandingController'
import { formatCountdown } from '@/lib/format'
import LandingScene from './LandingScene'
import { SceneVignette } from '@/components/game/hud/SceneChrome'
import RoverHud, { type HudStep } from '@/components/game/hud/RoverHud'
import FieldMinimap from '@/components/game/hud/FieldMinimap'
import styles from './LandingScreen.module.css'

interface LandingScreenProps {
  scene: RocketTravelSceneParameters
  target: Target
  zone?: MissionZone
  mode: LandingSequenceMode
  startedAt?: number
  /** The fitted lander on the assembled vehicle. A descent is only flown with one. */
  landerFitted?: boolean
  landerName?: string
  landerImage?: string
  rocketId?: string
  onBack: () => void
  onContinue: () => void
}

const COPY: Record<LandingSequenceMode, {
  eyebrow: string
  title: string
  inProgress: string
  ready: string
  progressLabel: string
  cta: string
}> = {
  descend: {
    eyebrow: 'LANDER · DETACH SEQUENCE',
    title: 'Descent',
    inProgress: 'DESCENDING',
    ready: 'TOUCHDOWN CONFIRMED',
    progressLabel: 'ORBIT → SURFACE',
    cta: 'Begin Surface Operations',
  },
  ascend: {
    eyebrow: 'LANDER · REDOCK SEQUENCE',
    title: 'Ascent',
    inProgress: 'ASCENDING',
    ready: 'REDOCK COMPLETE',
    progressLabel: 'SURFACE → ORBIT',
    cta: 'Continue',
  },
}

export default function LandingScreen({ scene, target, zone, mode, startedAt, landerFitted = false, landerName, landerImage, rocketId, onBack, onContinue }: LandingScreenProps) {
  // A saved run can reopen this screen with no descent clock (Belt Courier
  // stalled at 0% and a frozen 00:08). That run is already due: land it.
  const clockMissing = startedAt == null || !Number.isFinite(startedAt)
  const [now, setNow] = useState(() => Date.now())
  const durationMs = mode === 'descend' ? LANDING_DESCEND_DURATION_MS : LANDING_ASCEND_DURATION_MS
  const liveNow = now > 0 ? now : Date.now()
  const progress = clockMissing ? 1 : landingProgress(startedAt, liveNow, durationMs)
  const progressPct = Math.round(progress * 100)
  const remainingMs = clockMissing ? 0 : Math.max(0, durationMs - Math.max(0, liveNow - startedAt))
  const ready = clockMissing || progress >= 1
  const copy = COPY[mode]
  const targetLabel = target.name.split(' ').pop() ?? target.name
  const stage = mode === 'descend'
    ? (progress < 0.25 ? 'DETACHING' : progress < 0.55 ? 'ENTRY' : progress < 0.88 ? 'FINAL APPROACH' : 'TOUCHDOWN')
    : (progress < 0.25 ? 'LIFTOFF' : progress < 0.55 ? 'CLIMBING' : progress < 0.88 ? 'LEAVING THE SURFACE' : 'REDOCKING')
  const landed = useRef(false)
  const onContinueRef = useRef(onContinue)
  onContinueRef.current = onContinue
  const [leaving, setLeaving] = useState(false)
  const [arrived, setArrived] = useState(false)
  useEffect(() => { const id = requestAnimationFrame(() => setArrived(true)); return () => cancelAnimationFrame(id) }, [])

  useEffect(() => {
    const tick = () => setNow(Date.now())
    tick()
    const id = window.setInterval(tick, 100)
    const onVisible = () => { if (!document.hidden) tick() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  useEffect(() => {
    if (!ready || landed.current) return
    landed.current = true
    // Dim to black first so the next scene is not a hard cut from the ground.
    setLeaving(true)
    const timer = window.setTimeout(() => onContinueRef.current(), 1500)
    return () => {
      window.clearTimeout(timer)
      landed.current = false
    }
  }, [ready])

  const steps: HudStep[] = mode === 'descend'
    ? [
        { id: 'descent', label: copy.title, value: ready ? 'landed' : `${progressPct}%`, state: ready ? 'done' : 'active' },
        { id: 'surface', label: 'Surface', value: ready ? 'next' : 'wait', state: ready ? 'active' : 'wait' },
      ]
    : [
        { id: 'ascent', label: copy.title, value: ready ? 'docked' : `${progressPct}%`, state: ready ? 'done' : 'active' },
        { id: 'orbit', label: 'Orbit', value: ready ? 'next' : 'wait', state: ready ? 'active' : 'wait' },
      ]

  const helpContent = <div className={styles.menuCopy}>
    <p><strong>Landing and ascent</strong></p>
    <p>The {mode === 'descend' ? 'lander descends' : 'lander climbs to orbit'} automatically. {copy.progressLabel} shows the remaining time.</p>
    <p>Nothing to steer. When the sequence finishes, the next surface stage opens automatically.</p>
  </div>
  const cargoMenu = <div className={styles.menuCopy}>
    <p>Cargo stays secured aboard the lander during {mode === 'descend' ? 'descent' : 'ascent'}.</p>
    <p>Mission target: {target.name}{zone ? ` · ${zone} site` : ''}.</p>
  </div>

  return (
    <div className={`game-screen ln-scene-landing ${styles.screen}`} data-testid="landing-screen">
      <ScreenFrame surface="rocket-travel" scene={scene} chrome="floating">
        <RoverHud
          label={`Landing at ${target.name}`}
          title={`Landing · ${targetLabel}`}
          lamp={ready ? 'done' : 'active'}
          steps={steps}
          stepsTestId="landing-steps"
          status={ready ? copy.ready : stage}
          statusTestId="landing-status"
          notice={<div className={styles.progressWrap} data-testid="landing-progress" role="progressbar" aria-label={`${copy.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct}>
            <span className={styles.progressTrack}><span className={styles.progressFill} style={{ width: `${progressPct}%` }} /></span>
            <span className={styles.progressText}>{ready ? 'READY' : formatCountdown(remainingMs)} · {copy.progressLabel} {progressPct}%</span>
          </div>}
          menu={{
            backLabel: 'Back',
            onBack,
            backTestId: 'landing-back',
            help: helpContent,
            cargo: cargoMenu,
            onToggleView: undefined,
            viewDisabledReason: 'View switching is not available during landing.',
          }}
          minimap={<FieldMinimap title="Site map" landing={{ progress, mode: mode === 'descend' ? 'descend' : 'ascend' }} />}
          movement={{
            onMove: undefined,
            disabled: true,
            reason: 'The landing sequence is automatic — movement unlocks on the surface.',
          }}
        >
          <LandingScene target={target} zone={zone} progress={progress} mode={mode} landerFitted={landerFitted} landerImage={landerImage} rocketId={rocketId} />
          <SceneVignette />
          <div aria-hidden="true" data-testid="landing-fade" style={{ position: 'absolute', inset: 0, background: '#02040b', opacity: leaving || !arrived ? 1 : 0, transition: `opacity ${leaving ? 1400 : 700}ms ease`, pointerEvents: 'none', zIndex: 20 }} />
        </RoverHud>
      </ScreenFrame>
    </div>
  )
}
