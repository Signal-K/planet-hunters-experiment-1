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
  const x = returning ? 84 - progress * 68 : 16 + progress * 68
  const name = target.name
  return <div className="transit-scene" data-testid="transit-2d-scene" data-vehicle={known ? rocketId : 'unknown'} data-stage={separated ? 'upper' : 'stack'}>
    <svg className="transit-route-art" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M12 57 C34 39 66 39 88 57" />
      <circle cx="12" cy="57" r="1.8" />
      <circle cx="88" cy="57" r="2.4" />
    </svg>
    <span className="transit-origin-label">{returning ? (originName ?? name) : 'Earth'}</span>
    <span className="transit-destination-label">{returning ? 'Earth' : name}</span>
    <span className="transit-vehicle" data-orientation={art?.rotated ? 'horizontal-art' : 'vertical-art'} data-separated={separated ? 'true' : 'false'} style={{ left: `${x}%`, top: `${57 - Math.sin(progress * Math.PI) * 18}%` }}>
      {art ? <>
        <img src={art.src} alt="" draggable={false} />
        <i className="transit-thrust" aria-hidden="true" />
      </> : <span className="transit-vehicle-unknown" aria-label="Vehicle details unavailable" />}
    </span>
  </div>
}
