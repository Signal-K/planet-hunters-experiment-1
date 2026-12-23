'use client'

import styles from './FieldMinimap.module.css'

export type FieldMapKind = 'rover' | 'destination' | 'landing' | 'habitat-frame' | 'habitat' | 'solar-array' | 'cache'
export interface FieldMapPoint { id: string; x: number; y: number; kind: FieldMapKind }

export function fieldMapKindForStructure(type: string): FieldMapKind | null {
  if (type === 'solar-array') return 'solar-array'
  if (type === 'habitat-frame') return 'habitat-frame'
  if (type === 'habitat') return 'habitat'
  if (type === 'cache') return 'cache'
  return null
}

interface FieldMinimapProps {
  title: string
  points?: FieldMapPoint[]
  /** Power reach circle in field tile coordinates. */
  range?: { x: number; y: number; radius: number }
  /** Landing screens use the same map shell to show the descent marker. */
  landing?: { progress: number; mode: 'descend' | 'ascend' }
  emptyLabel?: string
}

const KIND_ORDER: FieldMapKind[] = ['rover', 'destination', 'landing', 'habitat-frame', 'habitat', 'solar-array', 'cache']
const KIND_LABEL: Record<FieldMapKind, string> = {
  rover: 'Rover',
  destination: 'Site',
  landing: 'Site',
  'habitat-frame': 'Frame',
  habitat: 'Outpost',
  'solar-array': 'Solar',
  cache: 'Cache',
}

/**
 * Minimal dark site map: actual relative tile positions of the rover,
 * destination/build site, outpost, solar array and cache, plus power reach.
 */
export default function FieldMinimap({ title, points = [], range, landing, emptyLabel = 'Waiting for site' }: FieldMinimapProps) {
  const kinds = KIND_ORDER.filter(kind => kind === 'landing' ? landing != null : points.some(point => point.kind === kind))
  const bounds = points.length > 0 ? (() => {
    const xs = points.map(point => point.x)
    const ys = points.map(point => point.y)
    if (range) {
      xs.push(range.x - range.radius, range.x + range.radius)
      ys.push(range.y - range.radius, range.y + range.radius)
    }
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
    const size = Math.max(5, maxX - minX, maxY - minY)
    const midX = (minX + maxX) / 2, midY = (minY + maxY) / 2
    return { left: midX - size / 2, top: midY - size / 2, size }
  })() : null
  const point = (p: { x: number; y: number }) => {
    if (!bounds) return { x: 48, y: 32 }
    return { x: 9 + ((p.x - bounds.left) / bounds.size) * 78, y: 6 + ((p.y - bounds.top) / bounds.size) * 52 }
  }
  const landingDot = landing
    ? { x: 48, y: landing.mode === 'descend' ? 11 + landing.progress * 27 : 38 - landing.progress * 27 }
    : null
  const rangeCenter = range ? point(range) : null
  const rangeRadius = range && bounds ? (range.radius / bounds.size) * 78 : 0

  return <aside className={styles.map} aria-label={title} data-testid="field-minimap" data-mode={landing ? 'landing' : 'field'}>
    <span className={styles.title}>{title}</span>
    <svg viewBox="0 0 96 64" role="img" aria-label={`${title} minimap`}>
      <rect x="2" y="2" width="92" height="60" rx="5" fill="rgba(4,10,18,.62)" stroke="rgba(156,194,224,.22)" strokeWidth=".8" />
      <path d="M8 18h80M8 32h80M8 46h80M29 6v52M48 6v52M67 6v52" stroke="#8bb7d9" strokeOpacity=".16" fill="none" strokeWidth=".6" />
      {landing && <>
        <path d="M48 8v24" stroke="#ffd27a" strokeWidth=".8" strokeDasharray="2 2" opacity=".7" />
        <circle cx="48" cy="38" r="6" stroke="#ffd27a" strokeWidth="1.3" fill="none" />
        <path d="M40 38h16M48 30v16" stroke="#ffd27a" strokeWidth=".7" opacity=".8" />
        {landingDot && <circle cx={landingDot.x} cy={landingDot.y} r="3.4" fill="#ffffff" stroke="#ffb000" strokeWidth="1.2" />}
      </>}
      {rangeCenter && rangeRadius > 0 && <circle cx={rangeCenter.x} cy={rangeCenter.y} r={rangeRadius} fill="rgba(240,169,61,.08)" stroke="#f0a93d" strokeWidth=".7" strokeDasharray="2 1.6" opacity=".8" />}
      {!landing && points.map(item => {
        const p = point(item)
        if (item.kind === 'rover') return <g key={item.id}>
          <circle cx={p.x} cy={p.y} r="5" fill="rgba(88,213,242,.14)" />
          <circle cx={p.x} cy={p.y} r="3.6" stroke="#e8f7ff" fill="#0a2233" strokeWidth="1.5" />
          <circle cx={p.x} cy={p.y} r="1.1" fill="#58d5f2" />
        </g>
        if (item.kind === 'destination' || item.kind === 'landing') return <g key={item.id}>
          <path d={`M${p.x} ${p.y - 5}L${p.x + 5} ${p.y}L${p.x} ${p.y + 5}L${p.x - 5} ${p.y}Z`} fill="rgba(255,210,122,.16)" stroke="#ffd27a" strokeWidth="1.2" />
          <circle cx={p.x} cy={p.y} r="1.3" fill="#ffd27a" />
        </g>
        if (item.kind === 'solar-array') return <rect key={item.id} x={p.x - 3} y={p.y - 3} width="6" height="6" rx="1" fill="#58d5f2" stroke="#062033" strokeWidth=".7" />
        if (item.kind === 'cache') return <rect key={item.id} x={p.x - 2.6} y={p.y - 2.6} width="5.2" height="5.2" rx=".8" fill="#b6c6d6" stroke="#0a1828" strokeWidth=".7" />
        if (item.kind === 'habitat-frame') return <rect key={item.id} x={p.x - 3.2} y={p.y - 3.2} width="6.4" height="6.4" fill="none" stroke="#ffd27a" strokeWidth="1.4" strokeDasharray="1.6 1.2" />
        return <rect key={item.id} x={p.x - 3.4} y={p.y - 3.4} width="6.8" height="6.8" rx="1" fill="#78e0b4" stroke="#06261c" strokeWidth=".8" />
      })}
    </svg>
    {kinds.length > 0 ? <span className={styles.legend}>
      {kinds.map(kind => <span key={kind} data-kind={kind}>{KIND_LABEL[kind]}</span>)}
    </span> : <span className={styles.empty}>{emptyLabel}</span>}
  </aside>
}
