'use client'

import { useEffect, useRef } from 'react'
import type { Target } from '@/lib/data'
import type { RocketLivery } from '@/lib/flight/looks'
import { ROCKET_MODELS } from '@/lib/data/rockets'
import type { FlightState } from '@takeon/flight-engine'

type TravelProps = {
  target: Target
  progress: number
  livery: RocketLivery
  boosting?: boolean
  separated?: boolean
  rocketId?: string
  flightState: () => FlightState | null
}

const STARS = Array.from({ length: 100 }, (_, i) => ({
  x: ((i * 0.61803398875) % 1),
  y: ((i * 0.41421356237) % 1),
  radius: i % 7 === 0 ? 1.55 : 0.7,
}))

// Travel rendering is exclusively 2D; orbital and landing scenes remain separate.
export default function TransitScene({ target, progress, boosting = false, separated = false, rocketId, flightState }: TravelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rocketRef = useRef<HTMLImageElement>(null)
  const latest = useRef({ progress, flightState })
  useEffect(() => { latest.current = { progress, flightState } }, [progress, flightState])
  const sprite = ROCKET_MODELS.find(model => model.id === rocketId)?.img ?? ROCKET_MODELS[0].img

  useEffect(() => {
    const canvas = canvasRef.current
    const rocket = rocketRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context || !rocket) return
    let width = 1
    let height = 1
    let dpr = 1
    let frame = 0
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const resize = () => {
      const bounds = canvas.getBoundingClientRect()
      width = Math.max(1, bounds.width)
      height = Math.max(1, bounds.height)
      dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    const draw = () => {
      const flight = latest.current.flightState()
      const spread = Math.min(width, height)
      const x = (lane: number) => width * .43 + lane * spread * .105
      const y = (lane: number) => height * .55 - lane * spread * .14
      const travel = reducedMotion.matches ? 0 : (flight?.scroll ?? latest.current.progress * 120) * .004
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.clearRect(0, 0, width, height)
      for (const star of STARS) {
        const drift = ((star.x - travel * star.radius) % 1 + 1) % 1
        context.fillStyle = star.radius > 1 ? '#d8e9fb' : '#8fa9c0'
        context.beginPath()
        context.arc(drift * width, star.y * height, star.radius, 0, Math.PI * 2)
        context.fill()
      }

      // Draw the live simulation's objects in the same lateral and vertical
      // coordinate frame as the ship. Depth changes scale, not the collision lane.
      for (const object of [...(flight?.objects ?? [])].sort((a, b) => b.z - a.z)) {
        if (object.done || object.z < 0 || object.z > 80) continue
        const approach = 1 - object.z / 80
        const ox = x(object.x)
        const oy = y(object.y)
        const radius = Math.max(4, object.r * spread * .105 * (.22 + .78 * approach))
        context.globalAlpha = .3 + .7 * approach
        context.beginPath()
        if (object.kind === 'debris') {
          for (let i = 0; i < 7; i++) {
            const angle = i * Math.PI * 2 / 7
            const edge = radius * (i % 2 === 0 ? 1 : .73)
            const px = ox + Math.cos(angle) * edge
            const py = oy + Math.sin(angle) * edge
            if (i === 0) context.moveTo(px, py)
            else context.lineTo(px, py)
          }
          context.closePath()
          context.fillStyle = '#87929c'
          context.fill()
        } else {
          context.arc(ox, oy, radius, 0, Math.PI * 2)
          context.strokeStyle = '#efce99'
          context.lineWidth = 2
          context.stroke()
        }
      }
      context.globalAlpha = 1
      rocket.style.left = `${x(flight?.x ?? 0)}px`
      rocket.style.top = `${y(flight?.y ?? 0)}px`
      const tilt = reducedMotion.matches ? 0 : Math.max(-13, Math.min(13, (flight?.x ?? 0) * 5))
      rocket.style.transform = `translate(-50%, -50%) rotate(${55 + tilt}deg)`
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(frame); observer.disconnect() }
  }, [])

  return <div className="transit-scene" data-testid="transit-2d-scene" data-vehicle={rocketId ?? 'unknown'} data-stage={separated ? 'upper' : 'stack'}>
    <canvas ref={canvasRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
    <span className="transit-scene-body-label" style={{ top: '33%' }}>{target.name}</span>
    <img ref={rocketRef} className="transit-scene-rocket" src={sprite} alt="" draggable={false}
      style={{ left: '43%', top: '55%', width: 'clamp(58px, 12vw, 115px)', height: '28vh', transform: 'translate(-50%, -50%) rotate(55deg)', filter: boosting ? 'drop-shadow(0 0 14px #f6b77f88)' : 'drop-shadow(0 0 7px #a4cbea55)' }} />
  </div>
}
