'use client'

import { useEffect, useRef, useState } from 'react'
import type { BuilderLoadout } from '@/lib/launchpad/rocketBuilder'
import { launchArtFor, type VehicleStage } from '@/lib/launchpad/vehicle'
import { useTakeOnSite } from '@/components/game/TakeOnSiteProvider'
import { LaunchPadView } from './LaunchPadView'
import styles from './LaunchSequence.module.css'

interface Props {
  rocketName: string
  rocketImage: string
  /** The assembled hull. Explorer has measured stage art; other hulls use their own exterior. */
  modelId?: string
  /** The pad vehicle's pinned fit; the launch pad reads the same site state. */
  loadout?: BuilderLoadout
  vehicleStage?: VehicleStage
  targetName: string
  onComplete: () => void
}
export const LAUNCH_COMPLETE_MS = 4_600
const FADE_FROM_MS = 4_000
/** Side boosters are spent after the lower atmosphere. */
export const BOOSTER_SEPARATION_MS = 2_000

/** Launch is an action the player holds through the full ascent. Releasing early resets ignition. */
export function LaunchSequenceCanvas({ rocketName, rocketImage, modelId, loadout, vehicleStage = 'stack', targetName, onComplete }: Props) {
  const takeon = useTakeOnSite()
  const loadoutKey = loadout ? JSON.stringify(loadout) : ''
  useEffect(() => {
    takeon.syncVehicle(modelId, loadout)
  }, [modelId, loadoutKey, takeon.syncVehicle]) // eslint-disable-line react-hooks/exhaustive-deps
  const [elapsed, setElapsed] = useState(0)
  const [holding, setHolding] = useState(false)
  const completeRef = useRef(onComplete)
  const firedRef = useRef(false)
  const heldRef = useRef(false)
  const elapsedRef = useRef(0)
  completeRef.current = onComplete

  useEffect(() => {
    let frame = 0
    let last = 0
    const tick = (now: number) => {
      const dt = last ? now - last : 0
      last = now
      if (heldRef.current && !firedRef.current) {
        const next = Math.min(LAUNCH_COMPLETE_MS, elapsedRef.current + dt)
        elapsedRef.current = next
        setElapsed(next)
        if (next >= LAUNCH_COMPLETE_MS && !firedRef.current) {
          firedRef.current = true
          completeRef.current()
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  const start = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault()
    if (firedRef.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    heldRef.current = true
    setHolding(true)
  }
  const release = () => {
    if (!heldRef.current || firedRef.current) return
    heldRef.current = false
    elapsedRef.current = 0
    setHolding(false)
    setElapsed(0)
  }
  const keyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== ' ' && event.key !== 'Enter') return
    event.preventDefault()
    if (firedRef.current) return
    heldRef.current = true
    setHolding(true)
  }
  const keyUp = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ' || event.key === 'Enter') release()
  }

  const progress = elapsed / LAUNCH_COMPLETE_MS
  const fade = Math.max(0, Math.min(1, (elapsed - FADE_FROM_MS) / (LAUNCH_COMPLETE_MS - FADE_FROM_MS)))
  const phase = elapsed < 900 ? 'Ignition · hold to light engines' : elapsed < BOOSTER_SEPARATION_MS ? 'Liftoff · keep holding' : elapsed < FADE_FROM_MS ? 'Ascent · boosters away' : 'Heading out · keep holding'
  const ascent = Math.max(0, (elapsed - 900) / (LAUNCH_COMPLETE_MS - 900))
  const art = launchArtFor(modelId, rocketImage)
  const separated = vehicleStage !== 'stack' || (art.stacked && elapsed >= BOOSTER_SEPARATION_MS)

  return (
    <div className={styles.layer} data-testid="launch-sequence-stage" data-phase={elapsed < 900 ? 'countdown' : 'ascent'}>
      <div aria-hidden="true" className={styles.fade} data-testid="launch-fade" style={{ opacity: fade }} />
      <div className={styles.starfield} data-testid="launch-starfield" aria-hidden="true" />
      <div className={styles.horizon} aria-hidden="true" />
      <div className={styles.ignitionViewport}>
        <LaunchPadView modelId={modelId} rocketImage={rocketImage} upper={separated} burning={holding && elapsed >= 900} ascent={ascent} />
      </div>
      <p className={styles.caption} role="status"><span>{rocketName}</span><span>{phase}</span></p>
      <p className={styles.route}>Orbit → {targetName}</p>
      <button
        type="button"
        className={styles.ignition}
        aria-label="Hold ignition until the rocket reaches orbit"
        aria-pressed={holding}
        data-testid="hold-ignition"
        data-holding={holding}
        disabled={firedRef.current}
        style={{ '--ignition-progress': progress } as React.CSSProperties}
        onPointerDown={start}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onContextMenu={event => event.preventDefault()}
        onKeyDown={keyDown}
        onKeyUp={keyUp}
        onBlur={release}
      >
        <span>{holding ? `${Math.ceil((LAUNCH_COMPLETE_MS - elapsed) / 1000)}s · HOLD` : elapsed ? 'Hold to resume ignition' : 'HOLD TO IGNITE'}</span>
        <i aria-hidden="true" />
      </button>
    </div>
  )
}
