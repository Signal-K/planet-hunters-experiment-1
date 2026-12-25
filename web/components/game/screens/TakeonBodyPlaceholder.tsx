import { useId } from 'react'
import { MARS_GLOBE_ART } from '@/lib/body-art'
import type { Target } from '@/lib/data/types'
import { gasGiantColour } from '@/lib/takeon/solarBiomeColour'
import { terrainLookForTarget } from '@/lib/takeon/terrainColour'

type Body = Pick<Target, 'id' | 'type' | 'archetype'>

function randomFor(id: string) {
  let seed = 2166136261
  for (const char of id) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619)
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function blob(rand: () => number, cx: number, cy: number, scale: number) {
  const points = Array.from({ length: 9 }, (_, index) => {
    const angle = index * Math.PI * 2 / 9
    const radius = scale * (.68 + rand() * .55)
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius * .64] as const
  })
  return `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`
}

/** An instant, deterministic Takeon palette preview for the map. It deliberately avoids starting the terrain WASM runtime. */
export default function TakeonBodyPlaceholder({ target }: { target?: Body }) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const id = target?.id ?? 'earth'
  if (id === 'mars') return <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" style={{ display: 'block', width: '100%', height: '100%' }}><image href={MARS_GLOBE_ART} width="100" height="100" /></svg>
  const colors = terrainLookForTarget(target ?? { id: 'earth', type: 'planet' }).ground
  const gas = ['jupiter', 'saturn', 'uranus', 'neptune'].includes(id)
  const rand = randomFor(id)
  const continents = Array.from({ length: id === 'earth' ? 7 : 0 }, () => ({
    d: blob(rand, 8 + rand() * 84, 10 + rand() * 80, 8 + rand() * 13),
    color: rand() > .45 ? colors[0] : '#9eb873',
  }))
  const terrain = Array.from({ length: 17 }, () => {
    const x = 8 + rand() * 84, y = 8 + rand() * 84, r = 1.5 + rand() * 6
    return { x, y, r, color: rand() > .48 ? colors[1] : colors[2], opacity: .18 + rand() * .25 }
  })
  const craters = Array.from({ length: id === 'earth' || gas ? 0 : 8 }, () => ({
    x: 12 + rand() * 76, y: 12 + rand() * 76, r: 2 + rand() * 5,
  }))
  const cloudLines = id === 'earth' ? Array.from({ length: 5 }, (_, index) => ({
    y: 18 + index * 15 + (rand() - .5) * 8,
    x: 7 + rand() * 25,
    width: 25 + rand() * 48,
  })) : []
  const bands = gas ? Array.from({ length: 34 }, (_, index) => {
    const latitude = (index / 33 - .5) * Math.PI
    const color = gasGiantColour(id, latitude, rand() * Math.PI * 2) ?? colors[0]
    const y = index * 100 / 34
    const amplitude = id === 'uranus' ? .8 : 1.2 + rand() * 1.8
    return { color, y, amplitude, phase: rand() * 100 }
  }) : []

  return <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" style={{ display: 'block', width: '100%', height: '100%', overflow: 'visible' }}>
    <defs>
      <clipPath id={`${reactId}-disk`}><circle cx="50" cy="50" r="43" /></clipPath>
      <radialGradient id={`${reactId}-light`} cx="29%" cy="22%" r="78%">
        <stop offset="0" stopColor="#fff" stopOpacity=".24" />
        <stop offset=".52" stopColor="#fff" stopOpacity="0" />
        <stop offset="1" stopColor="#050a12" stopOpacity=".74" />
      </radialGradient>
      <linearGradient id={`${reactId}-saturn`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop stopColor="#dacda9" /><stop offset=".5" stopColor="#8f8061" /><stop offset="1" stopColor="#e7d9b7" />
      </linearGradient>
    </defs>
    {id === 'saturn' && <g transform="rotate(-20 50 50)" fill="none" stroke={`url(#${reactId}-saturn)`} opacity=".82">
      <ellipse cx="50" cy="50" rx="48" ry="13" strokeWidth="5" />
      <ellipse cx="50" cy="50" rx="47" ry="12" stroke="#6f604d" strokeWidth="1.3" />
      <ellipse cx="50" cy="50" rx="40" ry="10" stroke="#f1dfb5" strokeWidth="2" />
    </g>}
    <g clipPath={`url(#${reactId}-disk)`}>
      <circle cx="50" cy="50" r="44" fill={id === 'earth' ? '#1a5270' : colors[0]} />
      {gas && bands.map((band, index) => <path key={index}
        d={`M4 ${band.y} Q30 ${band.y + band.amplitude} 54 ${band.y + Math.sin(band.phase) * band.amplitude} T96 ${band.y - band.amplitude} V${band.y + 3} Q62 ${band.y + 5} 4 ${band.y + 3}Z`}
        fill={band.color} opacity=".96" />)}
      {continents.map((shape, index) => <path key={index} d={shape.d} fill={shape.color} opacity=".94" />)}
      {cloudLines.map((line, index) => <path key={index}
        d={`M${line.x} ${line.y}q12 -5 24 0t${line.width - 24} 0`} fill="none" stroke="#e8eef0" strokeWidth="2.2" strokeLinecap="round" opacity=".56" />)}
      {terrain.map((patch, index) => <ellipse key={index} cx={patch.x} cy={patch.y} rx={patch.r} ry={patch.r * .55}
        fill={patch.color} opacity={patch.opacity} transform={`rotate(${Math.round(rand() * 180)} ${patch.x} ${patch.y})`} />)}
      {craters.map((crater, index) => <g key={index}>
        <circle cx={crater.x} cy={crater.y} r={crater.r} fill="#0c131a" opacity=".2" />
        <circle cx={crater.x - .4} cy={crater.y - .6} r={crater.r * .76} fill="none" stroke="#f0dfca" strokeWidth=".7" opacity=".34" />
      </g>)}
      {id === 'jupiter' && <g transform="rotate(-12 67 63)">
        <ellipse cx="67" cy="63" rx="8" ry="4.6" fill="#a84d36" opacity=".9" />
        <ellipse cx="67" cy="63" rx="5.4" ry="2.7" fill="#dc9873" opacity=".8" />
      </g>}
      <circle cx="50" cy="50" r="44" fill={`url(#${reactId}-light)`} />
    </g>
    <circle cx="50" cy="50" r="43" fill="none" stroke="#d9efff" strokeOpacity=".25" strokeWidth="1" />
    {id === 'saturn' && <g transform="rotate(-20 50 50)" fill="none" stroke={`url(#${reactId}-saturn)`} opacity=".9">
      <path d="M3 50a47 12 0 0 0 94 0" strokeWidth="3.5" />
    </g>}
  </svg>
}
