'use client'

import { useEffect, useRef } from 'react'
import { drawFlame, FLAME_PALETTES, posterize, type FlamePalette } from '@/lib/fx/flame'

/**
 * A live engine flame for DOM scenes (pad, rocket builder). The nozzle is the top centre of the box and the burn
 * points down, filling the box height. `pixel` is how many CSS pixels one flame pixel covers: set it in pixel-art
 * scenes so the flame is drawn small, snapped to flat colours and scaled up crisp; leave it 0 for a smooth flame.
 */
export default function FlameCanvas({ className, pixel = 0, widthRatio = 0.5, power = 1, palette = FLAME_PALETTES.fire, seed = 0, ground = false, embers = true, testId }: {
  className?: string
  pixel?: number
  /** Nozzle width as a share of the box width. */
  widthRatio?: number
  /** 0..2: scales the length of the burn inside the box. */
  power?: number
  palette?: FlamePalette
  seed?: number
  ground?: boolean
  embers?: boolean
  testId?: string
}) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const live = useRef({ pixel, widthRatio, power, palette, seed, ground, embers })
  live.current = { pixel, widthRatio, power, palette, seed, ground, embers }

  useEffect(() => {
    const canvas = ref.current
    const g = canvas?.getContext('2d', { willReadFrequently: true })
    if (!canvas || !g) return
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    const start = performance.now()
    const frame = (now: number) => {
      const o = live.current
      // Hidden by a parent (the CSS-driven touchdown flame): skip the work until it shows.
      if (canvas.offsetParent !== null) {
        const scale = o.pixel > 0 ? 1 / o.pixel : (window.devicePixelRatio || 1)
        const w = Math.max(1, Math.round(canvas.clientWidth * scale))
        const h = Math.max(1, Math.round(canvas.clientHeight * scale))
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
        g.clearRect(0, 0, w, h)
        g.save()
        g.translate(w / 2, 0)
        drawFlame(g, {
          length: h * 0.9 * Math.min(1.1, 0.35 + o.power * 0.65) / 1.0,
          width: w * o.widthRatio,
          time: reduced ? 0.6 : (now - start) / 1000,
          seed: o.seed, palette: o.palette, ground: o.ground, embers: o.embers,
        })
        g.restore()
        if (o.pixel > 0) posterize(g, w, h)
      }
      if (!reduced) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  return <canvas ref={ref} className={className} data-testid={testId} aria-hidden="true" style={{ imageRendering: pixel > 0 ? 'pixelated' : 'auto', pointerEvents: 'none' }} />
}
