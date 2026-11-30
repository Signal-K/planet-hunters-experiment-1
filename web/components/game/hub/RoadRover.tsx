'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { groundOffsetCss, type SceneRoadPath, type SceneRoadPoint } from '@/lib/scene/terrain-kit'

// Ambient Base traffic uses the same Takeon model as surface missions.

function pathLength(points: SceneRoadPoint[]): number {
  return points.slice(1).reduce((total, point, index) => {
    const previous = points[index]
    return total + Math.hypot(point.x - previous.x, point.groundOffset - previous.groundOffset)
  }, 0)
}

function pointAtProgress(points: SceneRoadPoint[], progress: number): SceneRoadPoint {
  if (points.length === 0) return { x: 0, groundOffset: 0 }
  if (points.length === 1) return points[0]

  const total = pathLength(points)
  let distance = Math.min(1, Math.max(0, progress)) * total
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]
    const point = points[index]
    const segment = Math.hypot(point.x - previous.x, point.groundOffset - previous.groundOffset)
    if (distance <= segment) {
      const t = segment === 0 ? 0 : distance / segment
      return {
        x: previous.x + (point.x - previous.x) * t,
        groundOffset: previous.groundOffset + (point.groundOffset - previous.groundOffset) * t,
      }
    }
    distance -= segment
  }
  return points[points.length - 1]
}

export function RoadRover({ road, durationMs = 18000 }: { road?: SceneRoadPath; durationMs?: number }) {
  const roverRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [progress, setProgress] = useState(0)
  const [canAnimate, setCanAnimate] = useState(false)
  const total = useMemo(() => road ? pathLength(road.points) : 0, [road])
  const point = useMemo(
    () => road ? pointAtProgress(road.points, progress) : { x: 0, groundOffset: 0 },
    [road, progress],
  )

  useEffect(() => {
    const rover = roverRef.current
    if (!rover) return

    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    // Mission Log is a tray over the still-mounted Base, so the rover stays
    // inside the viewport. Intersection alone would keep the loop running
    // under that cover.
    const covered = () => document.querySelector('[data-testid="mission-history-tray"]') != null
    let intersecting = typeof IntersectionObserver === 'undefined'
    const update = () => setCanAnimate(intersecting && !document.hidden && !media.matches && !covered())

    let observer: IntersectionObserver | undefined
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(([entry]) => {
        intersecting = entry?.isIntersecting ?? false
        update()
      })
      observer.observe(rover)
    }
    const mutations = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(update)
      : undefined
    mutations?.observe(document.body, { childList: true, subtree: true })
    document.addEventListener('visibilitychange', update)
    media.addEventListener('change', update)
    update()
    return () => {
      observer?.disconnect()
      mutations?.disconnect()
      document.removeEventListener('visibilitychange', update)
      media.removeEventListener('change', update)
    }
  }, [])

  useEffect(() => {
    if (!canAnimate || !road || road.points.length < 2 || total === 0) return

    const startedAt = Date.now()
    const tick = () => setProgress(((Date.now() - startedAt) % durationMs) / durationMs)
    tick()
    const interval = window.setInterval(tick, 250)
    return () => window.clearInterval(interval)
  }, [canAnimate, durationMs, road, total])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !road) return
    let disposed = false
    void import('@takeon/engine').then(engine => {
      if (disposed) return
      const spec = { ...engine.defaultSpec(), color: getComputedStyle(document.documentElement).getPropertyValue('--agency-accent').trim() || engine.defaultSpec().color }
      const stats = engine.computeStats(spec)
      const next = pointAtProgress(road.points, Math.min(1, progress + .01))
      const facing = next.x >= point.x ? 0 : 2
      const rover = {
        spec, stats, pos: { x: 0, y: 0 }, renderPos: { x: 0, y: 0 }, facing,
        battery: stats.batteryCapacity, fuel: 0, durability: stats.durabilityMax,
        cargo: {}, cargoUsed: 0, moveT: 0, moveFrom: null, mining: null,
      } satisfies import('@takeon/engine').RoverState
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.save()
      ctx.translate(canvas.width / 2, 120)
      ctx.scale(4, 4)
      const paint = engine.roverPaintContext(rover, 1, facing, 0)
      // The shared part undoes drawRover's mirror before projecting its heading.
      ctx.scale(paint.flip, 1)
      engine.explorationRoverPart({ bodyColors: () => document.documentElement.dataset.agencyGradient?.split(',').filter(Boolean) ?? [] }).draw(ctx, paint)
      ctx.restore()
    })
    return () => { disposed = true }
  }, [road, point, progress])

  if (!road || road.points.length === 0) return null

  return (
    <div
      ref={roverRef}
      data-testid="road-rover"
      data-road-id={road.id}
      data-road-progress={progress.toFixed(3)}
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: `${point.x}%`,
        bottom: groundOffsetCss(point.groundOffset),
        width: 'clamp(36px, 5vw, 72px)',
        aspectRatio: '72 / 48',
        // Below the building status-pill layer (HubScreen.tsx, zIndex 10) —
        // KES-352 found this rover driving in front of and obscuring the
        // "LAUNCHPAD · READY" pill text as it crossed behind the structure.
        zIndex: 9,
        pointerEvents: 'none',
        transform: 'translateX(-50%)',
        transition: 'left 250ms linear, bottom 250ms linear',
        filter: 'drop-shadow(0 3px 3px color-mix(in srgb, var(--ln-void) 48%, transparent))',
      }}
    >
      <canvas
        ref={canvasRef}
        width={256}
        height={192}
        style={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'center bottom' }}
      />
    </div>
  )
}
