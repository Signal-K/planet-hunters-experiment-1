// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Target } from '@/lib/data'
import type { AssembledVehicle } from '@/lib/launchpad/vehicle'
import TransitScreen from './TransitScreen'

const target: Target = { id: 'mars', name: 'Mars', type: 'planet', orbit: 4, difficulty: 'L2', brief: '', minerals: [] }
const vehicle = (rocketId: string): AssembledVehicle => ({
  id: `run-${rocketId}`, rocketId, rocket: { chassis: 'agency', propulsion: 'agency', drill: 'agency' },
  loadout: {}, payload: null, targetId: 'mars', deliveryTargetId: null, stage: 'stack', landerFitted: false,
})

describe('clock-driven vehicle travel', () => {
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = '' })

  it.each(['explorer', 'prospector'])('keeps the %s id in both route directions without fake flight controls', async rocketId => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const props = { target, arrivalAt: 19_000, transitStartedAt: 1000, onArrive: vi.fn(), onBack: vi.fn() }
    await act(async () => root.render(<TransitScreen {...props} vehicle={vehicle(rocketId)} />))
    expect(host.querySelector('[data-testid="transit-2d-scene"]')?.getAttribute('data-vehicle')).toBe(rocketId)
    expect(host.querySelector('[data-testid="transit-progress"]')?.getAttribute('aria-valuenow')).toBe('0')
    expect(host.textContent).not.toMatch(/Boost|steer|rings|nudge/i)
    expect(host.querySelector('[data-testid="transit-base-btn"]')?.textContent).toBe('View Base')
    const earth: Target = { ...target, id: 'earth', name: 'Earth' }
    await act(async () => root.render(<TransitScreen {...props} target={earth} returning returnOriginName="Mars" vehicle={vehicle(rocketId)} />))
    expect(host.querySelector('[data-testid="transit-2d-scene"]')?.getAttribute('data-vehicle')).toBe(rocketId)
    expect(host.querySelector('[data-testid="transit-destination"]')?.textContent).toBe('Returning to Earth')
    expect(host.querySelector('.transit-origin-label')?.textContent).toBe('Mars')
    expect(host.querySelector('.transit-destination-label')?.textContent).toBe('Earth')
    await act(async () => root.unmount())
  })
})
