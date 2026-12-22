'use client'

import styles from './FieldMinimap.module.css'

export type FieldMapKind = 'rover' | 'landing' | 'habitat-frame' | 'habitat' | 'solar-array' | 'cache'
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

const KIND_ORDER: FieldMapKind[] = ['rover', 'habitat-frame', 'habitat', 'solar-array', 'cache', 'landing']
const KIND_LABEL: Record<FieldMapKind, string> = {
  rover: 'Rover',
  landing: 'Site',
  'habitat-frame': 'Frame',
  habitat: 'Outpost',
  'solar-array': 'Solar',
  cache: 'Cache',
}

/** Shared top-right site map for every post-landing surface screen. */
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
    return { x: 10 + ((p.x - bounds.left) / bounds.size) * 76, y: 7 + ((p.y - bounds.top) / bounds.size) * 50 }
  }
  const landingDot = landing
    ? { x: 48, y: landing.mode === 'descend' ? 11 + landing.progress * 27 : 38 - landing.progress * 27 }
    : null
  const rangeCenter = range ? point(range) : null
  const rangeRadius = range && bounds ? (range.radius / bounds.size) * 76 : 0

  return <aside className={styles.map} aria-label={title} data-testid="field-minimap" data-mode={landing ? 'landing' : 'field'}>
    <span className={styles.title}>{title}</span>
    <svg viewBox="0 0 96 64" role="img" aria-label={`${title} minimap`}>
      <path d="M8 17h80M8 32h80M8 47h80M28 5v54M48 5v54M68 5v54" stroke="#8bb7d9" strokeOpacity=".38" fill="none" />
      {landing && <>
        <path d="M48 8v24" stroke="#0057d9" strokeWidth=".8" strokeDasharray="2 2" opacity=".75" />
        <circle cx="48" cy="38" r="6" stroke="#00a0ff" strokeWidth="1.3" fill="none" />
        <path d="M40 38h16M48 30v16" stroke="#00a0ff" strokeWidth=".7" opacity=".8" />
        {landingDot && <circle cx={landingDot.x} cy={landingDot.y} r="3.4" fill="#ffffff" stroke="#0057d9" strokeWidth="1.2" />}
      </>}
      {rangeCenter && rangeRadius > 0 && <circle cx={rangeCenter.x} cy={rangeCenter.y} r={rangeRadius} fill="rgba(0,168,255,.10)" stroke="#00a0ff" strokeWidth=".7" strokeDasharray="2 1.6" opacity=".85" />}
      {!landing && points.map(item => {
        const p = point(item)
        if (item.kind === 'rover') return <circle key={item.id} cx={p.x} cy={p.y} r="4.3" stroke="#0057d9" fill="none" strokeWidth="1.5" />
        if (item.kind === 'landing') return <circle key={item.id} cx={p.x} cy={p.y} r="2.4" fill="#0057d9" />
        if (item.kind === 'solar-array') return <circle key={item.id} cx={p.x} cy={p.y} r="3" fill="#00a8ff" />
        if (item.kind === 'cache') return <rect key={item.id} x={p.x - 2.4} y={p.y - 2.4} width="4.8" height="4.8" fill="#6b8eaa" />
        return <rect key={item.id} x={p.x - 3} y={p.y - 3} width="6" height="6" fill={item.kind === 'habitat' ? '#061426' : '#ffb000'} stroke="#061426" strokeWidth=".6" />
      })}
    </svg>
    {kinds.length > 0 ? <span className={styles.legend}>
      {kinds.map(kind => <span key={kind} data-kind={kind}>{KIND_LABEL[kind]}</span>)}
    </span> : <span className={styles.empty}>{emptyLabel}</span>}
  </aside>
}
