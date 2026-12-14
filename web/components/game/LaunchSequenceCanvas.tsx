'use client'

import { useEffect, useRef, useState } from 'react'
import { BASE_SCENE_ASSET_MANIFEST, drawBaseScene } from '@takeon/base-scene'
import { ASSET_ROOT } from '@/lib/scene/base-site'
import { EXPLORER_UPPER_STAGE_FRAME, launchArtFor, type LaunchArt, type VehicleStage } from '@/lib/launchpad/vehicle'
import FlameCanvas from '@/components/fx/FlameCanvas'
import styles from './LaunchSequence.module.css'

interface Props {
  rocketName: string
  rocketImage: string
  /** The assembled hull. Explorer has measured stage art; other hulls use their own exterior. */
  modelId?: string
  vehicleStage?: VehicleStage
  targetName: string
  placed?: string[]
  onComplete: () => void
}
export const LAUNCH_COMPLETE_MS = 4_600
const FADE_FROM_MS = 4_000
/** Side boosters are spent after the lower atmosphere. */
export const BOOSTER_SEPARATION_MS = 2_000

function fallbackArt(rocketImage: string): LaunchArt {
  return { src: rocketImage, aspect: 960 / 400, rotated: true, stacked: false, nozzle: { x: .5, y: .97 }, flameWidth: .26, flameHeight: .34 }
}

/** Launch is an action the player holds through the full ascent. Releasing early resets ignition. */
export function LaunchSequenceCanvas({ rocketName, rocketImage, modelId, vehicleStage = 'stack', targetName, placed, onComplete }: Props) {
  const [elapsed, setElapsed] = useState(0)
  const [holding, setHolding] = useState(false)
  const baseRef = useRef<HTMLCanvasElement>(null)
  const [pad, setPad] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const completeRef = useRef(onComplete)
  const firedRef = useRef(false)
  const heldRef = useRef(false)
  const elapsedRef = useRef(0)
  completeRef.current = onComplete

  useEffect(() => {
    const canvas = baseRef.current
    if (!canvas) return
    let cancelled = false
    const assets = Object.fromEntries(Object.entries(BASE_SCENE_ASSET_MANIFEST).map(([key, path]) => {
      const image = new Image()
      image.src = `${ASSET_ROOT}${path}`
      return [key, image]
    })) as Record<string, HTMLImageElement>
    const draw = () => {
      const rect = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (!rect.width || !rect.height) return
      canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const types: Record<string, string> = { launchpad: 'launchpad', hangar: 'workshop', 'control-station': 'control', 'surface-silo': 'storage' }
      const owned = new Set(placed ?? ['launchpad', 'hangar', 'control-station'])
      if (owned.has('launchpad')) owned.add('control-station')
      const facilities = Object.entries(types).filter(([id]) => owned.has(id)).map(([id, type]) => ({ id, type }))
      const layout = drawBaseScene(ctx, rect.width, rect.height, { facilities, seed: 12612, dpr, assets })
      const site = layout.find(item => item.id === 'launchpad')
      if (site && !cancelled) setPad({ x: site.x + site.width * .35, y: site.y + site.height * .06, width: site.width * .30, height: site.height * .91 })
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw)
    observer?.observe(canvas)
    void Promise.all(Object.values(assets).map(image => image.decode?.().catch(() => undefined))).then(() => { if (!cancelled) draw() })
    return () => { cancelled = true; observer?.disconnect() }
  }, [placed])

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
  const art = modelId ? launchArtFor(modelId) : fallbackArt(rocketImage)
  const separated = vehicleStage !== 'stack' || (art.stacked && elapsed >= BOOSTER_SEPARATION_MS)
  // The surviving upper stage's nozzle is measured in the same 169 × 450 frame.
  const nozzleY = separated && art.stacked ? EXPLORER_UPPER_STAGE_FRAME.height / 450 : art.nozzle.y
  const displayHeight = pad ? pad.height * .92 : 0
  const displayWidth = displayHeight * (art.rotated ? 1 / art.aspect : art.aspect)

  return (
    <div className={styles.layer} data-testid="launch-sequence-stage" data-phase={elapsed < 900 ? 'countdown' : 'ascent'}>
      <div aria-hidden="true" className={styles.fade} data-testid="launch-fade" style={{ opacity: fade }} />
      <div className={styles.starfield} data-testid="launch-starfield" aria-hidden="true" />
      <div className={styles.horizon} aria-hidden="true" />
      <canvas ref={baseRef} className={styles.base} aria-hidden="true" style={{ opacity: Math.max(0, 1 - ascent * 1.4) }} />
      {pad && <div className={styles.padRocket} data-stage={separated ? 'upper' : 'stack'} style={{ left: pad.x + pad.width * .5, top: pad.y + pad.height * .04, width: displayWidth, height: displayHeight, '--rocket-length': `${displayHeight}px`, '--rocket-width': `${displayWidth}px`, transform: `translateX(-50%) translateY(-${ascent * (pad.y + pad.height + 80)}px)` } as React.CSSProperties}>
        {separated && art.stacked
          ? <div className={styles.upperStage}><img src={art.src} alt="" aria-hidden="true" className={styles.upperStageImage} /></div>
          : <img src={art.src} alt="" aria-hidden="true" className={art.rotated ? styles.rotatedRocket : styles.stackedRocket} />}
        <div className={styles.padFlame} aria-hidden="true" style={{ left: `${art.nozzle.x * 100}%`, top: `${nozzleY * 100}%`, width: `${art.flameWidth * 100}%`, height: `${art.flameHeight * 100}%`, opacity: holding && elapsed >= 900 ? 1 : 0 }}>
          <FlameCanvas className={styles.flameCanvas} widthRatio={.6} power={1.15} seed={3} />
        </div>
      </div>}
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
