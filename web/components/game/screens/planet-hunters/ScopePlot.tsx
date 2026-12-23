'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
import type { LightcurvePoint } from '@/components/game/LightcurvePlot'
import type { TransitRange } from '@/lib/data'
import styles from './ScopePlot.module.css'

export const VIEW_W = 800
export const VIEW_H = 300
export const PLOT_PAD = { left: 58, right: 20, top: 22, bottom: 40 }
export const PLOT_W = VIEW_W - PLOT_PAD.left - PLOT_PAD.right
export const PLOT_H = VIEW_H - PLOT_PAD.top - PLOT_PAD.bottom
/** Narrow portrait boxes use a tighter viewBox so axis text stays legible. */
export const NARROW_VIEW_W = 420
export const NARROW_PLOT_PAD = { left: 46, right: 14, top: 18, bottom: 34 }

export interface PlotBounds {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
  valid: LightcurvePoint[]
}

/** Plot padding for a viewBox width. The pointer mapping uses the same rule. */
export function plotPadFor(viewW: number) {
  return viewW < 560 ? NARROW_PLOT_PAD : PLOT_PAD
}

export interface ScopeMetrics {
  viewW: number
  viewH: number
  pad: { left: number; right: number; top: number; bottom: number }
  plotW: number
  plotH: number
  narrow: boolean
  ticks: number[]
}

/**
 * Match the viewBox to the real plot container so the curve fills the viewport
 * instead of letterboxing. Without a measured box (tests, first paint) the
 * original 800x300 box is used.
 */
export function scopeMetrics(box?: { width: number; height: number } | null): ScopeMetrics {
  if (!box || !(box.width > 0) || !(box.height > 0)) {
    return {
      viewW: VIEW_W,
      viewH: VIEW_H,
      pad: PLOT_PAD,
      plotW: PLOT_W,
      plotH: PLOT_H,
      narrow: false,
      ticks: [0, 0.25, 0.5, 0.75, 1],
    }
  }
  const { width, height } = box
  const narrow = width < 560
  const viewW = narrow ? NARROW_VIEW_W : VIEW_W
  const ratio = Math.min(2.4, Math.max(0.5, height / width))
  const viewH = Math.round(viewW * ratio)
  const pad = plotPadFor(viewW)
  const plotW = viewW - pad.left - pad.right
  const plotH = Math.max(60, viewH - pad.top - pad.bottom)
  const ticks = narrow ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]
  return { viewW, viewH, pad, plotW, plotH, narrow, ticks }
}

/**
 * Map a pointer's clientX into viewBox x units for a `xMidYMid meet` SVG.
 * When the box aspect differs from the viewBox (short wide screens), `meet`
 * letterboxes the drawing and the offset must come out of the mapping.
 */
export function meetViewX(clientX: number, rect: { left: number; width: number; height: number }, viewW: number, viewH: number): number {
  const scale = Math.min(rect.width / viewW, rect.height / viewH)
  if (!(scale > 0)) return 0
  const renderedW = viewW * scale
  const offsetX = (rect.width - renderedW) / 2
  return (clientX - rect.left - offsetX) / scale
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
  const figureRef = useRef<HTMLElement | null>(null)
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)

  useEffect(() => {
    const el = figureRef.current
    if (!el) return
    const measure = (width: number, height: number) => {
      if (width <= 0 || height <= 0) return
      setBox(previous => previous && Math.abs(previous.width - width) < 1 && Math.abs(previous.height - height) < 1
        ? previous
        : { width, height })
    }
    const rect = el.getBoundingClientRect()
    measure(rect.width, rect.height)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(entries => {
      const entry = entries[0]
      if (entry) measure(entry.contentRect.width, entry.contentRect.height)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const metrics = useMemo(() => scopeMetrics(box), [box])
  const { viewW, viewH, pad, plotW, plotH } = metrics
  const dayToX = (day: number) => pad.left + ((day - bounds.xMin) / (bounds.xMax - bounds.xMin)) * plotW

  const polyline = useMemo(() => {
    const stride = Math.max(1, Math.ceil(bounds.valid.length / 1200))
    return bounds.valid
      .filter((_, index) => index % stride === 0 || index === bounds.valid.length - 1)
      .map(point => {
        const x = pad.left + ((point.x - bounds.xMin) / (bounds.xMax - bounds.xMin)) * plotW
        const y = pad.top + (1 - (point.y - bounds.yMin) / (bounds.yMax - bounds.yMin)) * plotH
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')
  }, [bounds, pad.left, pad.top, plotW, plotH])

  const corners = [
    `M${pad.left} ${pad.top + 16} V${pad.top} H${pad.left + 16}`,
    `M${pad.left + plotW - 16} ${pad.top} H${pad.left + plotW} V${pad.top + 16}`,
    `M${pad.left} ${pad.top + plotH - 16} V${pad.top + plotH} H${pad.left + 16}`,
    `M${pad.left + plotW - 16} ${pad.top + plotH} H${pad.left + plotW} V${pad.top + plotH - 16}`,
  ]

  return (
    <figure className={styles.figure} ref={figureRef}>
      <svg
        className={styles.plot}
        viewBox={`0 0 ${viewW} ${viewH}`}
        preserveAspectRatio="xMidYMid meet"
        role="application"
        tabIndex={0}
        aria-label={`Star brightness over time for ${observationLabel}. Drag to mark a dip. With the keyboard, use left and right arrows to move the cursor and Enter to start and finish a mark.`}
        aria-describedby="planet-hunters-plot-help"
        data-testid="planet-hunters-plot"
        data-narrow={metrics.narrow ? 'true' : 'false'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        <rect x={pad.left} y={pad.top} width={plotW} height={plotH} className={styles.well} />
        {metrics.ticks.map(fraction => {
          const x = pad.left + fraction * plotW
          return <line key={`v-${fraction}`} x1={x} x2={x} y1={pad.top} y2={pad.top + plotH} className={styles.gridLine} />
        })}
        {[0, 0.25, 0.5, 0.75, 1].map(fraction => {
          const y = pad.top + fraction * plotH
          return <line key={`h-${fraction}`} x1={pad.left} x2={pad.left + plotW} y1={y} y2={y} className={styles.gridLine} />
        })}
        {metrics.ticks.map(fraction => {
          const day = bounds.xMin + fraction * (bounds.xMax - bounds.xMin)
          const x = pad.left + fraction * plotW
          return (
            <g key={`t-${fraction}`}>
              <line x1={x} x2={x} y1={pad.top + plotH} y2={pad.top + plotH + 5} className={styles.tick} />
              <text x={x} y={viewH - 10} textAnchor={fraction === 0 ? 'start' : fraction === 1 ? 'end' : 'middle'} className={styles.axisLabel}>{day.toFixed(1)} d</text>
            </g>
          )
        })}
        {ranges.map((range, index) => {
          const x1 = dayToX(range.x1)
          const x2 = dayToX(range.x2)
          const width = Math.max(2, x2 - x1)
          return (
            <g key={`${range.x1}-${range.x2}-${index}`} data-testid={`planet-hunters-mark-${index}`}>
              <rect x={x1} y={pad.top} width={width} height={plotH} className={styles.markBand} />
              <rect x={x1 - 4} y={pad.top - 6} width={8} height={12} className={styles.markHandle} />
              <rect x={x2 - 4} y={pad.top - 6} width={8} height={12} className={styles.markHandle} />
              <rect x={x1 - 4} y={pad.top + plotH - 6} width={8} height={12} className={styles.markHandle} />
              <rect x={x2 - 4} y={pad.top + plotH - 6} width={8} height={12} className={styles.markHandle} />
              <text x={x1 + width / 2} y={pad.top + 17} textAnchor="middle" className={styles.markLabel}>DIP {index + 1}</text>
            </g>
          )
        })}
        {pendingRange && (() => {
          const x1 = dayToX(pendingRange.x1)
          const x2 = dayToX(pendingRange.x2)
          return (
            <rect
              x={x1}
              y={pad.top}
              width={Math.max(2, x2 - x1)}
              height={plotH}
              className={styles.pendingBand}
              data-testid="planet-hunters-pending-mark"
            />
          )
        })()}
        {cursorDay != null && (() => {
          const x = dayToX(cursorDay)
          return (
            <g className={styles.cursor} data-testid="planet-hunters-cursor">
              <line x1={x} x2={x} y1={pad.top} y2={pad.top + plotH} className={styles.cursorLine} />
              <path d={`M${x - 7} ${pad.top} L${x + 7} ${pad.top} L${x} ${pad.top + 10} Z`} className={styles.cursorHead} />
            </g>
          )
        })()}
        <polyline points={polyline} className={styles.traceUnder} vectorEffect="non-scaling-stroke" />
        <polyline points={polyline} className={styles.trace} vectorEffect="non-scaling-stroke" />
        {corners.map(corner => (
          <path key={corner} d={corner} className={styles.bracket} />
        ))}
      </svg>
      <figcaption id="planet-hunters-plot-help" className={styles.caption}>
        Brightness over time, horizontal axis in days. Drag across the curve to mark a dip. Keyboard: arrows move the cursor (Shift jumps further), Enter starts and finishes a mark, Backspace removes the last mark, Esc clears the pending answer.
      </figcaption>
    </figure>
  )
}
