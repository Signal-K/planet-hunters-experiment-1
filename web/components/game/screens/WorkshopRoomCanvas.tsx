'use client'

import { useEffect, useRef } from 'react'
import { useTakeOnSite, type TakeOnSiteValue } from '@/components/game/TakeOnSiteProvider'
import { siteRocket, type TakeOnSiteData } from '@/lib/scene/takeon-site'
import {
  drawWorkshopActors,
  drawWorkshopBackdrop,
  type WorkshopFitMotion,
  type WorkshopRoomMotion,
} from '@/lib/scene/workshop-room-painter'

const HULL_MS = 360
const FIT_MS = 480
const ROLL_OUT_MS = 620
const ROLL_BACK_MS = 260

interface RoomInput {
  site: TakeOnSiteValue['site']
  assets: TakeOnSiteValue['assets']
  rollingOut: boolean
}

interface Snapshot {
  rocketId: string
  fitted: Record<string, boolean>
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
}

function snapshotOf(site: RoomInput['site']): Snapshot {
  const fitted: Record<string, boolean> = {}
  for (const raw of site.list()) {
    const part = raw as TakeOnSiteData
    if (part.kind === 'rocket-part' && part.attachSlot) fitted[part.attachSlot] = !!part.fitted
  }
  return { rocketId: siteRocket(site)?.rocketId ?? '', fitted }
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Draws the assembly bay and eases between visual states: hull refresh, part
 * travel from rack to rocket, and the roll-out toward the launchpad. The room
 * backdrop is cached, so only the moving actors redraw each frame.
 */
function createRoomController(canvas: HTMLCanvasElement, inputRef: { current: RoomInput }) {
  const ctx = canvas.getContext('2d')
  const bg = document.createElement('canvas')
  let backgroundKey = ''
  let destroyed = false
  let raf = 0
  let started = false
  let rocketId = ''
  let fitted: Record<string, boolean> = {}
  const fits = new Map<string, { fitted: boolean; start: number }>()
  let hullStart: number | null = null
  let rolling = false
  let rollout: { from: number; to: number; start: number; duration: number } | null = null
  let rolloutValue = 0

  const draw = (now: number): boolean => {
    if (destroyed || !ctx) return false
    const input = inputRef.current
    const rect = canvas.getBoundingClientRect()
    if (rect.width < 2 || rect.height < 2) return false
    const width = rect.width
    const height = rect.height
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const pixelW = Math.round(width * dpr)
    const pixelH = Math.round(height * dpr)
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW
      canvas.height = pixelH
    }
    const portrait = window.innerWidth < window.innerHeight
    const key = `${pixelW}x${pixelH}:${portrait ? 'p' : 'l'}:${input.site.seed}:${input.assets.gantry ? 'g' : '-'}`
    if (key !== backgroundKey) {
      bg.width = pixelW
      bg.height = pixelH
      const background = bg.getContext('2d')
      if (background) {
        background.setTransform(dpr, 0, 0, dpr, 0, 0)
        background.clearRect(0, 0, width, height)
        drawWorkshopBackdrop(background, { width, height, dpr, portrait, site: input.site, assets: input.assets })
        backgroundKey = key
      }
    }

    const motion: WorkshopRoomMotion = {}
    let active = false
    if (hullStart !== null) {
      const t = Math.min(1, Math.max(0, (now - hullStart) / HULL_MS))
      if (t >= 1) hullStart = null
      else {
        motion.hull = easeInOut(t)
        active = true
      }
    }
    if (fits.size > 0) {
      const fitMotion: Record<string, WorkshopFitMotion> = {}
      for (const [slot, item] of [...fits.entries()]) {
        const t = Math.min(1, Math.max(0, (now - item.start) / FIT_MS))
        if (t >= 1) {
          fits.delete(slot)
          continue
        }
        fitMotion[slot] = { fitted: item.fitted, progress: easeInOut(t) }
        active = true
      }
      if (Object.keys(fitMotion).length > 0) motion.fits = fitMotion
    }
    if (rollout) {
      const t = Math.min(1, Math.max(0, (now - rollout.start) / Math.max(1, rollout.duration)))
      rolloutValue = rollout.from + (rollout.to - rollout.from) * easeInOut(t)
      if (t >= 1) rollout = null
      else active = true
    }
    if (rolloutValue > 0.001) motion.rollout = Math.min(1, Math.max(0, rolloutValue))

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, pixelW, pixelH)
    if (backgroundKey === key) ctx.drawImage(bg, 0, 0)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawWorkshopActors(ctx, { width, height, dpr, portrait, site: input.site, assets: input.assets, motion })
    return active
  }

  const tick = (now: number) => {
    raf = 0
    const active = draw(now)
    if (active && !destroyed) raf = requestAnimationFrame(tick)
  }
  const kick = (now: number) => {
    const active = draw(now)
    if (active && !destroyed && !raf) raf = requestAnimationFrame(tick)
  }

  const update = () => {
    if (destroyed) return
    const now = performance.now()
    const snap = snapshotOf(inputRef.current.site)
    const rollingNow = inputRef.current.rollingOut
    const reduce = prefersReducedMotion()
    if (!started) {
      started = true
      rocketId = snap.rocketId
      fitted = snap.fitted
      rolling = rollingNow
      rolloutValue = rollingNow ? 1 : 0
    } else {
      if (snap.rocketId !== rocketId) {
        rocketId = snap.rocketId
        hullStart = reduce ? null : now
      }
      const slots = new Set([...Object.keys(fitted), ...Object.keys(snap.fitted)])
      for (const slot of slots) {
        if (!!fitted[slot] !== !!snap.fitted[slot]) {
          if (reduce) fits.delete(slot)
          else fits.set(slot, { fitted: !!snap.fitted[slot], start: now })
        }
      }
      fitted = snap.fitted
      if (rollingNow !== rolling) {
        rolling = rollingNow
        if (reduce) {
          rollout = null
          rolloutValue = rollingNow ? 1 : 0
        } else {
          rollout = { from: rolloutValue, to: rollingNow ? 1 : 0, start: now, duration: rollingNow ? ROLL_OUT_MS : ROLL_BACK_MS }
        }
      }
    }
    kick(now)
  }

  const resize = () => kick(performance.now())
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
  observer?.observe(canvas)
  window.addEventListener('resize', resize)

  return {
    update,
    destroy() {
      destroyed = true
      cancelAnimationFrame(raf)
      observer?.disconnect()
      window.removeEventListener('resize', resize)
    },
  }
}

export default function WorkshopRoomCanvas({ className, rollingOut = false }: { className?: string; rollingOut?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const takeon = useTakeOnSite()
  const inputRef = useRef<RoomInput>({ site: takeon.site, assets: takeon.assets, rollingOut })
  inputRef.current = { site: takeon.site, assets: takeon.assets, rollingOut }
  const controllerRef = useRef<{ update(): void; destroy(): void } | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const controller = createRoomController(canvas, inputRef)
    controllerRef.current = controller
    return () => {
      controllerRef.current = null
      controller.destroy()
    }
  }, [])

  useEffect(() => {
    controllerRef.current?.update()
  }, [takeon.site, takeon.revision, takeon.assets, rollingOut])

  return <canvas ref={canvasRef} className={className} data-testid="workshop-room-canvas" data-site-id={takeon.site.id} aria-hidden="true" />
}
