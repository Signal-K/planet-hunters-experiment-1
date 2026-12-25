// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { TARGETS } from '@/lib/data/targets'
import { MARS_GLOBE_ART } from '@/lib/body-art'
import { GalaxyMap } from './SolarMapScene'

it('draws the actual canonical Mars asset in both system and inner map, not recoloured rock', () => {
  const images: { src: string; complete: boolean; naturalWidth: number }[] = []
  class LoadedImage {
    src = ''
    complete = true
    naturalWidth = 100
    decoding = ''
    constructor() { images.push(this) }
  }
  const drawImage = vi.fn()
  const gradient = { addColorStop: vi.fn() }
  const ctx = new Proxy({ drawImage, createRadialGradient: () => gradient, createLinearGradient: () => gradient }, {
    get(target, key: string) { return key in target ? Reflect.get(target, key) : () => {} },
  })
  const canvas2d = HTMLCanvasElement.prototype as unknown as { getContext(type: '2d'): CanvasRenderingContext2D | null }
  const context = vi.spyOn(canvas2d, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  vi.stubGlobal('Image', LoadedImage)
  const element = document.createElement('div')
  const root = createRoot(element)
  const target = TARGETS.find(t => t.id === 'mars')!
  try {
    for (const view of ['system', 'inner'] as const) {
      drawImage.mockClear()
      act(() => root.render(<GalaxyMap targets={[target]} view={view} mode="pick" candidates={['mars']} onView={() => {}} />))
      const drawn = drawImage.mock.calls.filter(([img]) => img.src === MARS_GLOBE_ART)
      expect(drawn.length).toBeGreaterThan(0)
      expect(drawn.every(([, , , width, height]) => width === height && width > 0)).toBe(true)
      expect(drawImage.mock.calls.some(([img]) => img.src.endsWith('planet_rock.png'))).toBe(false)
      expect(element.querySelector('[data-testid="map-node-mars"]')).not.toBeNull()
      expect(images.some(img => img.src === MARS_GLOBE_ART)).toBe(true)
    }
  } finally {
    act(() => root.unmount())
    context.mockRestore()
    vi.unstubAllGlobals()
  }
})
