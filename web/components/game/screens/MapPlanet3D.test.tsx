// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MapPlanet3D, { proceduralGlobe } from './MapPlanet3D'

const { loadOrbitPreview } = vi.hoisted(() => ({ loadOrbitPreview: vi.fn() }))
vi.mock('@/lib/takeon/solarOrbit', () => ({ loadOrbitPreview, gasGiantPoint: vi.fn(), gasGiantRings: vi.fn(() => []) }))

describe('map planet fallback', () => {
  let element: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  afterEach(() => { if (root) act(() => root.unmount()); element?.remove(); vi.clearAllMocks() })

  it('keeps reporting not-ready while texture and WebGL are unavailable', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    element = document.createElement('div')
    root = createRoot(element)
    loadOrbitPreview.mockRejectedValue(new Error('texture pack unavailable'))
    const ready = vi.fn()
    const render = (targetId: string) => act(async () => {
      root.render(<MapPlanet3D targetId={targetId} colours={['#112233', '#445566', '#778899']} onReady={ready} />)
      await Promise.resolve()
      await Promise.resolve()
    })

    try {
      await render('earth')
      expect(ready).toHaveBeenCalledWith(false)
      expect(ready).not.toHaveBeenCalledWith(true)
      ready.mockClear()
      await render('mars')
      expect(loadOrbitPreview).toHaveBeenLastCalledWith('mars')
      expect(ready).toHaveBeenCalledWith(false)
      expect(ready).not.toHaveBeenCalledWith(true)
    } finally { warn.mockRestore() }
  })

  it('builds a seeded procedural globe with terrain relief', () => {
    const ramp = ['#112233', '#445566', '#778899'] as const
    const first = proceduralGlobe('mars', ramp)
    const second = proceduralGlobe('mars', ramp)
    expect(first.positions.length).toBe(first.coloursRGB.length)
    expect(first.positions.length).toBeGreaterThan(3000)
    expect(first.indices.length).toBeGreaterThan(0)
    expect(first.positions.every(Number.isFinite)).toBe(true)
    expect(first.positions).toEqual(second.positions)
    expect(first.coloursRGB.some(channel => channel !== first.coloursRGB[0])).toBe(true)
  })
})
