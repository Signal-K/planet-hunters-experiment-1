// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Target } from '@/lib/data'

vi.mock('@/components/takeon/TakeOnFlight', () => ({ default: () => <div /> }))
vi.mock('./Transit3DScene', () => ({ default: () => <div /> }))
vi.mock('@/components/game/screens/MiningControls', () => ({
  MiningDPad: () => <div />,
  MiningFireButton: () => <div />,
}))

import TransitScreen from './TransitScreen'

const target: Target = { id: 'mars', name: 'Mars', type: 'planet', orbit: 4, difficulty: 'L2', brief: '', minerals: [] }

describe('orbiter transit insertion', () => {
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = '' })

  it('waits for explicit insertion, reports a missed window, and lets the player retry', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(20_000)
    const arrived = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => root.render(<TransitScreen target={target} arrivalAt={19_000} transitStartedAt={10_000} requiresOrbitInsertion onArrive={arrived} onBack={() => {}} />))

    expect(host.querySelector('[data-testid="transit-boost-btn"]')?.textContent).toBe('Open insertion window')
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000) })
    expect(arrived).not.toHaveBeenCalled()

    await act(async () => (host.querySelector('[data-testid="transit-boost-btn"]') as HTMLButtonElement).click())
    expect(host.querySelector('[data-testid="transit-boost-btn"]')?.textContent).toBe('Insert into orbit')
    await act(async () => { await vi.advanceTimersByTimeAsync(8_001) })
    expect(host.querySelector('[data-testid="orbit-insertion-status"]')?.textContent).toContain('window missed')
    expect(host.querySelector('[data-testid="transit-boost-btn"]')?.textContent).toBe('Retry insertion')
    expect(arrived).not.toHaveBeenCalled()

    await act(async () => (host.querySelector('[data-testid="transit-boost-btn"]') as HTMLButtonElement).click())
    await act(async () => (host.querySelector('[data-testid="transit-boost-btn"]') as HTMLButtonElement).click())
    expect(arrived).toHaveBeenCalledTimes(1)
    await act(async () => root.unmount())
  })
})
