'use client'

import { useEffect, useRef, useState } from 'react'
import { BASE_SCENE_ASSET_MANIFEST, drawBaseScene } from '@takeon/base-scene'
import { ASSET_ROOT } from '@/lib/scene/base-site'
import { EXPLORER_UPPER_STAGE_FRAME, launchArtFor } from '@/lib/launchpad/vehicle'
import FlameCanvas from '@/components/fx/FlameCanvas'
import styles from './LaunchSequence.module.css'

// Pixel anchors in the existing TakeOn launchpad sprite, not in the base camera.
const PAD_WIDTH = 672
const PAD_HEIGHT = 592
const PAD_SOCKET = { x: 360, y: 476 }
const ROCKET_TO_PAD = .73

export function LaunchPadView({ modelId, rocketImage, upper = false, burning = false, ascent = 0 }: {
  modelId?: string
  rocketImage?: string
  upper?: boolean
  burning?: boolean
  ascent?: number
}) {
  const baseRef = useRef<HTMLCanvasElement>(null)
  const [frame, setFrame] = useState<{ x: number; y: number; rocketHeight: number } | null>(null)
  const art = launchArtFor(modelId, rocketImage)
  const upperStage = upper && art.stacked
  const nozzle = upperStage
    ? { x: (EXPLORER_UPPER_STAGE_FRAME.x + EXPLORER_UPPER_STAGE_FRAME.width / 2) / 169, y: EXPLORER_UPPER_STAGE_FRAME.height / 450 }
    : art.nozzle

  useEffect(() => {
    const canvas = baseRef.current
    if (!canvas) return
    let cancelled = false
    const pad = new Image()
    const draw = () => {
      if (cancelled) return
      const { width, height } = canvas.getBoundingClientRect()
      if (!width || !height) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      // Keep the same terrain as the agency base, but never draw its facility overview.
      drawBaseScene(ctx, width, height, { facilities: [], seed: 12612, dpr })
      const scale = Math.min(width * .9 / PAD_WIDTH, height * .76 / PAD_HEIGHT)
      const x = width * .52
      const y = height * .88 - (PAD_HEIGHT - PAD_SOCKET.y) * scale
      if (pad.complete && pad.naturalWidth) {
        ctx.save()
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.drawImage(pad, x - PAD_SOCKET.x * scale, y - PAD_SOCKET.y * scale, PAD_WIDTH * scale, PAD_HEIGHT * scale)
        ctx.restore()
      }
      setFrame({ x, y, rocketHeight: PAD_HEIGHT * scale * ROCKET_TO_PAD })
    }
    pad.onload = draw
    pad.src = `${ASSET_ROOT}${BASE_SCENE_ASSET_MANIFEST.gantry}`
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw)
    observer?.observe(canvas)
    draw()
    return () => { cancelled = true; observer?.disconnect(); pad.onload = null }
  }, [])

  const length = frame?.rocketHeight ?? 0
  const width = length * (art.rotated ? 1 / art.aspect : art.aspect)
  const top = (frame?.y ?? 0) - art.nozzle.y * length
  return <div className={styles.padViewport} data-testid="launch-pad-closeup" aria-hidden="true">
    <canvas ref={baseRef} className={styles.base} style={{ opacity: Math.max(0, 1 - ascent * 1.4) }} />
    {frame && rocketImage && <div className={styles.padRocket} data-stage={upperStage ? 'upper' : 'stack'} style={{ left: frame.x - art.nozzle.x * width, top, width, height: length, '--rocket-length': `${length}px`, '--rocket-width': `${width}px`, transform: `translateY(-${ascent * (top + length * .65)}px)` } as React.CSSProperties}>
      {burning && <div className={styles.padFlame} style={{ left: `${nozzle.x * 100}%`, top: `calc(${nozzle.y * 100}% - 1px)`, width: `${art.flameWidth * 100}%`, height: `${art.flameHeight * 100}%` }}>
        <FlameCanvas className={styles.flameCanvas} widthRatio={.6} power={1.15} seed={3} />
      </div>}
      {upperStage
        ? <div className={styles.upperStage}><img src={art.src} alt="" className={styles.upperStageImage} /></div>
        : <img src={art.src} alt="" className={art.rotated ? styles.rotatedRocket : styles.stackedRocket} />}
    </div>}
  </div>
}
