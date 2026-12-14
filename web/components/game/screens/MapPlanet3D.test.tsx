// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MapPlanet3D from './MapPlanet3D'

const { loadOrbitPreview } = vi.hoisted(() => ({ loadOrbitPreview: vi.fn() }))
vi.mock('@/lib/takeon/solarOrbit', () => ({ loadOrbitPreview, gasGiantPoint: vi.fn(), gasGiantRings: vi.fn(() => []) }))

describe('map planet fallback', () => {
  let element: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  afterEach(() => { if (root) act(() => root.unmount()); element?.remove(); vi.clearAllMocks() })

  it('keeps failed and switched planet textures in the not-ready state', async () => {
    element = document.createElement('div')
    root = createRoot(element)
    loadOrbitPreview.mockRejectedValue(new Error('texture pack unavailable'))
    const ready = vi.fn()
    const render = (targetId: string) => act(async () => {
      root.render(<MapPlanet3D targetId={targetId} colours={['#112233', '#445566', '#778899']} onReady={ready} />)
      await Promise.resolve()
      await Promise.resolve()
    })

    await render('earth')
    expect(ready).toHaveBeenCalledWith(false)
    expect(ready).not.toHaveBeenCalledWith(true)
    ready.mockClear()
    await render('mars')
    expect(loadOrbitPreview).toHaveBeenLastCalledWith('mars')
    expect(ready).toHaveBeenCalledWith(false)
    expect(ready).not.toHaveBeenCalledWith(true)
  })
})
