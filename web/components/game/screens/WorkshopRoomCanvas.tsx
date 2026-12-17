'use client'

import { useEffect, useRef } from 'react'
import { useTakeOnSite } from '@/components/game/TakeOnSiteProvider'
import { drawWorkshopRoom } from '@/lib/scene/workshop-room-painter'

export default function WorkshopRoomCanvas({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { site, revision, assets } = useTakeOnSite()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    const draw = () => {
      if (cancelled || !canvasRef.current) return
      const rect = canvas.getBoundingClientRect()
      if (rect.width < 2 || rect.height < 2) return
      const width = rect.width
      const height = rect.height
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const pixelW = Math.round(width * dpr)
      const pixelH = Math.round(height * dpr)
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW
        canvas.height = pixelH
      }
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)
      drawWorkshopRoom(ctx, {
        width,
        height,
        dpr,
        portrait: window.innerWidth < window.innerHeight,
        site,
        assets,
      })
    }
    draw()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw)
    observer?.observe(canvas)
    window.addEventListener('resize', draw)
    return () => {
      cancelled = true
      observer?.disconnect()
      window.removeEventListener('resize', draw)
    }
  }, [site, revision, assets])

  return <canvas ref={canvasRef} className={className} data-testid="workshop-room-canvas" data-site-id={site.id} aria-hidden="true" />
}
