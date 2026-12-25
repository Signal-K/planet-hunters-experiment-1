// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ROCKET_ASSETS } from '@/lib/rocket-assets'
import { MARS_GLOBE_ART } from '@/lib/body-art'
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

describe('route geometry follows actual persisted transit time', () => {
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = '' })
  it.each([[false, 'explorer'], [true, 'explorer'], [false, 'prospector'], [true, 'prospector']] as const)('flies from the labelled departure toward the labelled arrival (return=%s, %s)', async (returning, rocketId) => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)
    const duration = 40_000
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const onArrive = vi.fn()
    const props = { target: returning ? { ...target, id: 'earth', name: 'Earth' } : target, returning, returnOriginName: returning ? 'Mars' : undefined,
      arrivalAt: 1000 + duration, transitStartedAt: 1000, onArrive, onBack: vi.fn(), vehicle: vehicle(rocketId) }
    await act(async () => root.render(<TransitScreen {...props} />))
    const ship = host.querySelector<HTMLElement>('.transit-vehicle')!
    const bodyArt = host.querySelector('[data-testid="transit-destination-body"]')!
    expect(bodyArt.getAttribute('data-body')).toBe(returning ? 'earth' : 'mars')
    const marsArt = returning ? host.querySelector('.transit-body--origin') : bodyArt
    expect(marsArt?.querySelector('svg image')?.getAttribute('href')).toBe(MARS_GLOBE_ART)
    if (returning) expect(bodyArt.querySelector('svg circle[fill]')).not.toBeNull()
    expect(host.querySelector('.transit-body--origin')?.getAttribute('data-body')).toBe(returning ? 'mars' : 'earth')
    const origin = host.querySelector('.transit-route-art circle:first-of-type')!
    const destination = host.querySelector('.transit-route-art circle:last-of-type')!
    expect(host.querySelector('.transit-origin-label')?.textContent).toBe(returning ? 'Mars' : 'Earth')
    expect(host.querySelector('.transit-destination-label')?.textContent).toBe(returning ? 'Earth' : 'Mars')
    expect(parseFloat(ship.style.left)).toBe(Number(origin.getAttribute('cx')))
    expect(parseFloat(ship.style.top)).toBe(Number(origin.getAttribute('cy')))
    expect(ship.querySelector('img')).not.toBeNull()
    expect(ship.querySelector('.transit-thrust')).not.toBeNull()
    const orientation = rocketId === 'explorer' && !returning ? 'vertical-art' : 'horizontal-art'
    expect(ship.dataset.orientation).toBe(orientation)
    await act(async () => vi.advanceTimersByTimeAsync(duration / 2))
    expect(parseFloat(ship.style.left)).toBeCloseTo(50)
    expect(parseFloat(ship.style.top)).toBeCloseTo(43.5)
    expect(host.querySelector('[data-testid="transit-progress"]')?.getAttribute('aria-valuenow')).toBe('50')
    expect(ship.dataset.orientation).toBe('horizontal-art')
    expect(ship.querySelector('img')?.getAttribute('src')).toBe(ROCKET_ASSETS[rocketId].upper)
    expect(onArrive).not.toHaveBeenCalled()
    expect(host.querySelector('[data-testid="transit-destination-body"] svg')).not.toBeNull()
    await act(async () => vi.advanceTimersByTimeAsync(duration / 2))
    expect(parseFloat(ship.style.left)).toBe(Number(destination.getAttribute('cx')))
    expect(parseFloat(ship.style.top)).toBe(Number(destination.getAttribute('cy')))
    expect(host.querySelector('[data-testid="transit-progress"]')?.getAttribute('aria-valuenow')).toBe('100')
    expect(ship.dataset.orientation).toBe('horizontal-art')
    await act(async () => vi.advanceTimersByTimeAsync(2500))
    expect(onArrive).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTimeAsync(5000))
    expect(onArrive).toHaveBeenCalledTimes(1)
    await act(async () => root.unmount())
  })
})


it('renders the Moon terrain palette rather than Earth for an ordinary lunar orbiter', async () => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const moon: Target = { ...target, id: 'moon', name: 'Moon' }
  await act(async () => root.render(<TransitScreen target={moon} arrivalAt={Date.now() + 30_000} requiresOrbitInsertion onArrive={vi.fn()} onBack={vi.fn()} vehicle={vehicle('explorer')} />))
  const destination = host.querySelector('[data-testid="transit-destination-body"]')!
  expect(destination.getAttribute('data-body')).toBe('moon')
  expect(destination.querySelectorAll('svg circle').length).toBeGreaterThan(8)
  expect(destination.querySelector('circle[fill]')?.getAttribute('fill')).not.toBe('#1a5270')
  await act(async () => root.unmount())
  host.remove()
})
