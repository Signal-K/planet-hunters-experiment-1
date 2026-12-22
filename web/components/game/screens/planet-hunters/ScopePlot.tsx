'use client'

import { useMemo } from 'react'
import type React from 'react'
import type { LightcurvePoint } from '@/components/game/LightcurvePlot'
import type { TransitRange } from '@/lib/data'
import styles from './ScopePlot.module.css'

export const VIEW_W = 800
export const VIEW_H = 300
export const PLOT_PAD = { left: 58, right: 20, top: 22, bottom: 40 }
export const PLOT_W = VIEW_W - PLOT_PAD.left - PLOT_PAD.right
export const PLOT_H = VIEW_H - PLOT_PAD.top - PLOT_PAD.bottom

export interface PlotBounds {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
  valid: LightcurvePoint[]
}

export function boundsFor(points: LightcurvePoint[] | undefined): PlotBounds | null {
  if (!points || points.length < 2) return null
  const valid = points.filter(point => Number.isFinite(point.x) && Number.isFinite(point.y))
  if (valid.length < 2) return null
  let xMin = Infinity
  let xMax = -Infinity
  let yMin = Infinity
  let yMax = -Infinity
  for (const point of valid) {
    if (point.x < xMin) xMin = point.x
    if (point.x > xMax) xMax = point.x
    if (point.y < yMin) yMin = point.y
    if (point.y > yMax) yMax = point.y
  }
  const xPad = Math.max((xMax - xMin) * 0.01, 0.01)
  const ySpan = Math.max(yMax - yMin, 1e-6)
  return {
    xMin: xMin - xPad,
    xMax: xMax + xPad,
    yMin: yMin - ySpan * 0.14,
    yMax: yMax + ySpan * 0.14,
    valid,
  }
}

interface ScopePlotProps {
  bounds: PlotBounds
  observationLabel: string
  ranges: TransitRange[]
  pendingRange: { x1: number; x2: number } | null
  cursorDay: number | null
  onPointerDown: React.PointerEventHandler<SVGSVGElement>
  onPointerMove: React.PointerEventHandler<SVGSVGElement>
  onPointerUp: React.PointerEventHandler<SVGSVGElement>
  onPointerCancel: React.PointerEventHandler<SVGSVGElement>
  onKeyDown: React.KeyboardEventHandler<SVGSVGElement>
  onFocus: React.FocusEventHandler<SVGSVGElement>
  onBlur: React.FocusEventHandler<SVGSVGElement>
}

const CORNERS: Array<{ d: string }> = [
  { d: `M${PLOT_PAD.left} ${PLOT_PAD.top + 16} V${PLOT_PAD.top} H${PLOT_PAD.left + 16}` },
  { d: `M${PLOT_PAD.left + PLOT_W - 16} ${PLOT_PAD.top} H${PLOT_PAD.left + PLOT_W} V${PLOT_PAD.top + 16}` },
  { d: `M${PLOT_PAD.left} ${PLOT_PAD.top + PLOT_H - 16} V${PLOT_PAD.top + PLOT_H} H${PLOT_PAD.left + 16}` },
  { d: `M${PLOT_PAD.left + PLOT_W - 16} ${PLOT_PAD.top + PLOT_H} H${PLOT_PAD.left + PLOT_W} V${PLOT_PAD.top + PLOT_H - 16}` },
]

export default function ScopePlot({
  bounds,
  observationLabel,
  ranges,
  pendingRange,
  cursorDay,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onKeyDown,
  onFocus,
  onBlur,
}: ScopePlotProps) {
  const dayToX = (day: number) => PLOT_PAD.left + ((day - bounds.xMin) / (bounds.xMax - bounds.xMin)) * PLOT_W

  const polyline = useMemo(() => {
    const stride = Math.max(1, Math.ceil(bounds.valid.length / 1200))
    return bounds.valid
      .filter((_, index) => index % stride === 0 || index === bounds.valid.length - 1)
      .map(point => {
        const x = PLOT_PAD.left + ((point.x - bounds.xMin) / (bounds.xMax - bounds.xMin)) * PLOT_W
        const y = PLOT_PAD.top + (1 - (point.y - bounds.yMin) / (bounds.yMax - bounds.yMin)) * PLOT_H
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')
  }, [bounds])

  return (
    <figure className={styles.figure}>
      <svg
        className={styles.plot}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="application"
        tabIndex={0}
        aria-label={`Star brightness over time for ${observationLabel}. Drag to mark a dip. With the keyboard, use left and right arrows to move the cursor and Enter to start and finish a mark.`}
        aria-describedby="planet-hunters-plot-help"
        data-testid="planet-hunters-plot"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        <rect x={PLOT_PAD.left} y={PLOT_PAD.top} width={PLOT_W} height={PLOT_H} className={styles.well} />
        {[0, 0.25, 0.5, 0.75, 1].map(fraction => {
          const x = PLOT_PAD.left + fraction * PLOT_W
          return <line key={`v-${fraction}`} x1={x} x2={x} y1={PLOT_PAD.top} y2={PLOT_PAD.top + PLOT_H} className={styles.gridLine} />
        })}
        {[0, 0.25, 0.5, 0.75, 1].map(fraction => {
          const y = PLOT_PAD.top + fraction * PLOT_H
          return <line key={`h-${fraction}`} x1={PLOT_PAD.left} x2={PLOT_PAD.left + PLOT_W} y1={y} y2={y} className={styles.gridLine} />
        })}
        {[0, 0.25, 0.5, 0.75, 1].map(fraction => {
          const day = bounds.xMin + fraction * (bounds.xMax - bounds.xMin)
          const x = PLOT_PAD.left + fraction * PLOT_W
          return (
            <g key={`t-${fraction}`}>
              <line x1={x} x2={x} y1={PLOT_PAD.top + PLOT_H} y2={PLOT_PAD.top + PLOT_H + 5} className={styles.tick} />
              <text x={x} y={VIEW_H - 12} textAnchor={fraction === 0 ? 'start' : fraction === 1 ? 'end' : 'middle'} className={styles.axisLabel}>{day.toFixed(1)} d</text>
            </g>
          )
        })}
        {ranges.map((range, index) => {
          const x1 = dayToX(range.x1)
          const x2 = dayToX(range.x2)
          const width = Math.max(2, x2 - x1)
          return (
            <g key={`${range.x1}-${range.x2}-${index}`} data-testid={`planet-hunters-mark-${index}`}>
              <rect x={x1} y={PLOT_PAD.top} width={width} height={PLOT_H} className={styles.markBand} />
              <rect x={x1 - 4} y={PLOT_PAD.top - 6} width={8} height={12} className={styles.markHandle} />
              <rect x={x2 - 4} y={PLOT_PAD.top - 6} width={8} height={12} className={styles.markHandle} />
              <rect x={x1 - 4} y={PLOT_PAD.top + PLOT_H - 6} width={8} height={12} className={styles.markHandle} />
              <rect x={x2 - 4} y={PLOT_PAD.top + PLOT_H - 6} width={8} height={12} className={styles.markHandle} />
              <text x={x1 + width / 2} y={PLOT_PAD.top + 15} textAnchor="middle" className={styles.markLabel}>DIP {index + 1}</text>
            </g>
          )
        })}
        {pendingRange && (() => {
          const x1 = dayToX(pendingRange.x1)
          const x2 = dayToX(pendingRange.x2)
          return (
            <rect
              x={x1}
              y={PLOT_PAD.top}
              width={Math.max(2, x2 - x1)}
              height={PLOT_H}
              className={styles.pendingBand}
              data-testid="planet-hunters-pending-mark"
            />
          )
        })()}
        {cursorDay != null && (() => {
          const x = dayToX(cursorDay)
          return (
            <g className={styles.cursor} data-testid="planet-hunters-cursor">
              <line x1={x} x2={x} y1={PLOT_PAD.top} y2={PLOT_PAD.top + PLOT_H} className={styles.cursorLine} />
              <path d={`M${x - 7} ${PLOT_PAD.top} L${x + 7} ${PLOT_PAD.top} L${x} ${PLOT_PAD.top + 10} Z`} className={styles.cursorHead} />
            </g>
          )
        })()}
        <polyline points={polyline} className={styles.traceUnder} vectorEffect="non-scaling-stroke" />
        <polyline points={polyline} className={styles.trace} vectorEffect="non-scaling-stroke" />
        {CORNERS.map(corner => (
          <path key={corner.d} d={corner.d} className={styles.bracket} />
        ))}
      </svg>
      <figcaption id="planet-hunters-plot-help" className={styles.caption}>
        Brightness over time, horizontal axis in days. Drag across the curve to mark a dip. Keyboard: arrows move the cursor (Shift jumps further), Enter starts and finishes a mark, Backspace removes the last mark, Esc clears the pending answer.
      </figcaption>
    </figure>
  )
}
