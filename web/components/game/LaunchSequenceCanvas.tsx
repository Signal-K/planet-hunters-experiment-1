'use client'

import { useEffect, useRef, useState } from 'react'
import styles from './LaunchSequence.module.css'

interface Props {
  rocketName: string
  targetName: string
  onComplete: () => void
}
export const LAUNCH_COMPLETE_MS = 4_600
const FADE_FROM_MS = 3_300

/** Launch is an action the player holds through the full ascent. Releasing early resets ignition. */
export function LaunchSequenceCanvas({ rocketName, targetName, onComplete }: Props) {
  const [elapsed, setElapsed] = useState(0)
  const [holding, setHolding] = useState(false)
  const completeRef = useRef(onComplete)
  const firedRef = useRef(false)
  const heldRef = useRef(false)
  completeRef.current = onComplete

  useEffect(() => {
    let frame = 0
    let last = 0
    const tick = (now: number) => {
      const dt = last ? now - last : 0
      last = now
      if (heldRef.current && !firedRef.current) {
        setElapsed(current => {
          const next = Math.min(LAUNCH_COMPLETE_MS, current + dt)
          if (next >= LAUNCH_COMPLETE_MS && !firedRef.current) {
            firedRef.current = true
            completeRef.current()
          }
          return next
        })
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
  const phase = elapsed < 900 ? 'Ignition · hold to light engines' : elapsed < 2_000 ? 'Liftoff · keep holding' : elapsed < FADE_FROM_MS ? 'Ascent · climbing to orbit' : 'Orbit insertion · keep holding'

  return (
    <div className={styles.layer} data-testid="launch-sequence-stage" data-phase={elapsed < 900 ? 'countdown' : 'ascent'}>
      <div aria-hidden="true" className={styles.fade} data-testid="launch-fade" style={{ opacity: fade }} />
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
