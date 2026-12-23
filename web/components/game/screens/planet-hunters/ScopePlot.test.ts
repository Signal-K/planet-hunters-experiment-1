import { describe, expect, it } from 'vitest'
import { NARROW_VIEW_W, VIEW_H, VIEW_W, meetViewX, plotPadFor, scopeMetrics } from './ScopePlot'

describe('scope plot metrics', () => {
  it('keeps the 800 wide viewBox when no container is measured', () => {
    const metrics = scopeMetrics(null)
    expect(metrics.viewW).toBe(VIEW_W)
    expect(metrics.viewH).toBe(VIEW_H)
    expect(metrics.narrow).toBe(false)
    expect(metrics.ticks).toHaveLength(5)
    expect(metrics.plotW).toBe(VIEW_W - metrics.pad.left - metrics.pad.right)
  })

  it('fills a wide desktop viewport without letterboxing', () => {
    const box = { width: 960, height: 600 }
    const metrics = scopeMetrics(box)
    expect(metrics.viewW).toBe(VIEW_W)
    expect(metrics.narrow).toBe(false)
    // The viewBox aspect matches the container aspect so preserveAspectRatio meet fills it.
    expect(metrics.viewW / metrics.viewH).toBeCloseTo(box.width / box.height, 2)
    expect(metrics.plotH).toBeGreaterThan(400)
  })

  it('uses a tighter narrow viewBox on portrait phones so axis text stays legible', () => {
    const box = { width: 360, height: 470 }
    const metrics = scopeMetrics(box)
    expect(metrics.viewW).toBe(NARROW_VIEW_W)
    expect(metrics.narrow).toBe(true)
    expect(metrics.ticks).toEqual([0, 0.5, 1])
    expect(metrics.viewW / metrics.viewH).toBeCloseTo(box.width / box.height, 2)
    expect(metrics.pad).toEqual(plotPadFor(NARROW_VIEW_W))
    expect(metrics.pad.left).toBeLessThan(plotPadFor(VIEW_W).left)
  })

  it('keeps a minimum plotting height in very wide, short boxes', () => {
    const metrics = scopeMetrics({ width: 1200, height: 260 })
    expect(metrics.plotH).toBeGreaterThanOrEqual(60)
    expect(metrics.viewH).toBeGreaterThanOrEqual(140)
  })
})

describe('pointer to viewBox mapping with letterboxing', () => {
  it('removes the horizontal letterbox offset from a pointer drag on short wide screens', () => {
    // 846 x 235 box with an 800 x 400 viewBox: scale 0.5875, drawn width 470, 188px bars each side.
    const rect = { left: 0, width: 846, height: 235 }
    expect(meetViewX(188, rect, 800, 400)).toBeCloseTo(0, 5)
    expect(meetViewX(423, rect, 800, 400)).toBeCloseTo(400, 5)
    expect(meetViewX(658, rect, 800, 400)).toBeCloseTo(800, 5)
    // The old full-width mapping read x=100 as 94.6 viewBox units; the correct value is -149.8 (clamped into the pad by xToDay).
    expect(meetViewX(100, rect, 800, 400)).toBeCloseTo((100 - 188) / 0.5875, 4)
  })

  it('maps one-to-one when the box matches the viewBox aspect', () => {
    expect(meetViewX(400, { left: 10, width: 800, height: 400 }, 800, 400)).toBeCloseTo(390, 5)
  })
})
