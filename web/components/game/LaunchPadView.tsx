'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createBaseCamera, drawBaseScene, layoutBaseObjects, type BaseView } from '@takeon/base-scene'
import { useTakeOnSite } from '@/components/game/TakeOnSiteProvider'
import { drawRocket } from '@/lib/scene/base-rocket-painter'
import {
  PAD_HEIGHT_UNITS,
  ROCKET_TO_PAD,
  rocketSeat,
  siteFacilities,
  siteFittedSlots,
} from '@/lib/scene/takeon-site'
import { EXPLORER_UPPER_STAGE_FRAME, launchArtFor } from '@/lib/launchpad/vehicle'
import FlameCanvas from '@/components/fx/FlameCanvas'
import styles from './LaunchSequence.module.css'

export function LaunchPadView({ modelId, rocketImage, upper = false, burning = false, ascent = 0 }: {
  modelId?: string
  rocketImage?: string
  upper?: boolean
  burning?: boolean
  ascent?: number
}) {
  const baseRef = useRef<HTMLCanvasElement>(null)
  const { site, revision, assets, setView } = useTakeOnSite()
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => { setView('launchpad') }, [setView])

  const state = useMemo(() => ({
    seat: rocketSeat(site),
    fitted: siteFittedSlots(site),
    facilities: siteFacilities(site),
  }), [site, revision])

  useEffect(() => {
    const canvas = baseRef.current
    if (!canvas) return
    const measure = () => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setSize(prev => (prev.width === rect.width && prev.height === rect.height ? prev : { width: rect.width, height: rect.height }))
      }
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(canvas)
    window.addEventListener('resize', measure)
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure) }
  }, [])

  const layout = useMemo(() => {
    const W = size.width
    const H = size.height
    if (!W || !H) return null
    const portrait = W < H * 0.78
    const baseCamera = createBaseCamera(W, H)
    const spanX = portrait ? 38 : 60
    const spanY = portrait ? 48 : 34
    const zoom = Math.max(1.3, Math.min(3, Math.min(W / (baseCamera.scale * spanX), H / (baseCamera.scale * spanY))))
    const view: BaseView = {
      focusX: state.seat.worldX,
      focusZ: state.seat.worldZ,
      zoom,
      anchorX: portrait ? 0.57 : 0.5,
      anchorY: portrait ? 0.6 : 0.62,
    }
    const camera = createBaseCamera(W, H, view)
    const [projected] = layoutBaseObjects(W, H, [{
      id: `rocket.${state.seat.rocketId}`,
      worldX: state.seat.worldX,
      worldZ: state.seat.worldZ,
      elevation: state.seat.elevation,
    }], { seed: site.seed, camera })
    return {
      view,
      camera,
      x: projected?.x ?? W / 2,
      y: projected?.y ?? H * 0.7,
      rocketHeight: PAD_HEIGHT_UNITS * ROCKET_TO_PAD * camera.scale,
    }
  }, [size.width, size.height, site.seed, state.seat.worldX, state.seat.worldZ, state.seat.elevation, state.seat.rocketId])

  const showDomRocket = !!rocketImage && (burning || upper || ascent > 0)

  useEffect(() => {
    const canvas = baseRef.current
    if (!canvas || !layout) return
    const W = size.width
    const H = size.height
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const pixelW = Math.round(W * dpr)
    const pixelH = Math.round(H * dpr)
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW
      canvas.height = pixelH
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    const seat = state.seat
    const fitted = state.fitted
    const objects = showDomRocket ? [] : [{
      id: `rocket.${seat.rocketId}`,
      kind: 'rocket',
      rocketId: seat.rocketId,
      orientation: seat.orientation,
      worldX: seat.worldX,
      worldZ: seat.worldZ,
      elevation: seat.elevation,
      bias: 0,
      draw(c: CanvasRenderingContext2D, at: { x: number; y: number; scale: number }) {
        drawRocket(c, {
          x: at.x,
          y: at.y,
          height: PAD_HEIGHT_UNITS * ROCKET_TO_PAD * at.scale,
          fitted,
          orientation: seat.orientation,
        })
      },
    }]
    drawBaseScene(ctx, W, H, {
      seed: site.seed,
      dpr,
      environment: true,
      view: layout.view,
      camera: layout.camera,
      facilities: state.facilities,
      assets,
      objects,
    })
  }, [layout, size.width, size.height, site.seed, state, assets, showDomRocket])

  const art = launchArtFor(state.seat.rocketId ?? modelId, rocketImage)
  const upperStage = upper && art.stacked
  const nozzle = upperStage
    ? { x: (EXPLORER_UPPER_STAGE_FRAME.x + EXPLORER_UPPER_STAGE_FRAME.width / 2) / 169, y: EXPLORER_UPPER_STAGE_FRAME.height / 450 }
    : art.nozzle
  const length = layout?.rocketHeight ?? 0
  const domWidth = length * (art.rotated ? 1 / art.aspect : art.aspect)
  const left = (layout?.x ?? 0) - art.nozzle.x * domWidth
  const top = (layout?.y ?? 0) - art.nozzle.y * length

  return <div className={styles.padViewport} data-testid="launch-pad-closeup" aria-hidden="true">
    <canvas ref={baseRef} className={styles.base} style={{ opacity: Math.max(0, 1 - ascent * 1.4) }} />
    {showDomRocket && layout && rocketImage && <div className={styles.padRocket} data-stage={upperStage ? 'upper' : 'stack'} style={{ left, top, width: domWidth, height: length, '--rocket-length': `${length}px`, '--rocket-width': `${domWidth}px`, transform: `translateY(-${ascent * (top + length * .65)}px)` } as React.CSSProperties}>
      {burning && <div className={styles.padFlame} style={{ left: `${nozzle.x * 100}%`, top: `calc(${nozzle.y * 100}% - 1px)`, width: `${art.flameWidth * 100}%`, height: `${art.flameHeight * 100}%` }}>
        <FlameCanvas className={styles.flameCanvas} widthRatio={.6} power={1.15} seed={3} />
      </div>}
      {upperStage
        ? <div className={styles.upperStage}><img src={art.src} alt="" className={styles.upperStageImage} /></div>
        : <img src={art.src} alt="" className={art.rotated ? styles.rotatedRocket : styles.stackedRocket} />}
    </div>}
  </div>
}
