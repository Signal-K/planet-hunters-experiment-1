// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { TARGETS } from '@/lib/data/targets'
import { DEFAULT_STATE } from '@/lib/game-state'
import { MARS_GLOBE_ART } from '@/lib/body-art'
import LocationScan from './LocationScan'

it('draws the same Mars globe throughout the actual active orbital scan and never mounts a competing renderer', async () => {
  const target = TARGETS.find(t => t.id === 'mars')!
  const player = { ...DEFAULT_STATE.player, activeScan: { targetId: 'mars', startedAt: 1000, readings: 0, aim: 180 } }
  const element = document.createElement('div')
  const root = createRoot(element)
  const render = (readings: number) => act(() => root.render(<LocationScan target={target} player={{ ...player, activeScan: { ...player.activeScan, readings } }} onClose={vi.fn()} />))
  for (const readings of [0, 1, 2]) {
    render(readings)
    expect(element.querySelector('svg image')?.getAttribute('href')).toBe(MARS_GLOBE_ART)
    expect(element.querySelector('canvas')).toBeNull()
    expect(element.querySelector('[data-testid="scan-stage"]')).not.toBeNull()
  }
  act(() => root.unmount())
})
