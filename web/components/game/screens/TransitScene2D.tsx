'use client'

import { launchArtFor } from '@/lib/launchpad/vehicle'
import { ROCKET_ASSETS } from '@/lib/rocket-assets'
import type { Target } from '@/lib/data'

export default function TransitScene2D({ target, progress, rocketId, separated = false, returning = false, originName }: {
  target: Target
  progress: number
  rocketId?: string
  separated?: boolean
  returning?: boolean
  originName?: string
  livery?: unknown
  boosting?: boolean
  flightState?: () => unknown
}) {
  const known = !!rocketId && Object.prototype.hasOwnProperty.call(ROCKET_ASSETS, rocketId)
  const art = known ? launchArtFor(rocketId) : null
  // Both routes draw their departure at left and arrival at right.
  // Position and thrust therefore travel left to right regardless of
  // whether the physical destination is Earth or another body.
  // Match the actual cubic SVG route rather than tracing another curve.
  const u = 1 - progress
  const x = 12 * u ** 3 + 3 * 34 * u ** 2 * progress + 3 * 66 * u * progress ** 2 + 88 * progress ** 3
  const y = 57 - 54 * progress * u
  const name = target.name
  return <div className="transit-scene" data-testid="transit-2d-scene" data-vehicle={known ? rocketId : 'unknown'} data-stage={separated ? 'upper' : 'stack'}>
    <svg className="transit-route-art" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M12 57 C34 39 66 39 88 57" />
      <circle cx="12" cy="57" r="1.8" />
      <circle cx="88" cy="57" r="2.4" />
    </svg>
    <span className="transit-origin-label">{returning ? (originName ?? name) : 'Earth'}</span>
    <span className="transit-destination-label">{returning ? 'Earth' : name}</span>
    <span className="transit-vehicle" data-orientation={art?.rotated ? 'horizontal-art' : 'vertical-art'} data-separated={separated ? 'true' : 'false'} style={{ left: `${x}%`, top: `${y}%` }}>
      {art ? <>
        <img src={art.src} alt="" draggable={false} />
        <i className="transit-thrust" aria-hidden="true" />
      </> : <span className="transit-vehicle-unknown" aria-label="Vehicle details unavailable" />}
    </span>
  </div>
}
