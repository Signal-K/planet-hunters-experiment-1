// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TARGETS } from '@/lib/data'
import LandingScreen from './LandingScreen'

vi.mock('./LandingScene', () => ({ default: () => null }))
vi.mock('@/components/ui/useHelp', () => ({ useHelp: () => ({ button: null, layer: null }) }))

const scene = { kind: 'rocket-travel' as const, rocket: { chassis: 'agency', propulsion: 'agency', drill: 'agency' }, originId: 'earth', destinationId: TARGETS[0].id, phase: 'landing' as const }

afterEach(() => vi.useRealTimers())

describe('landing handoff', () => {
  it('cancels a pending handoff on departure and completes a resumed landing once', async () => {
    vi.useFakeTimers()
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const done = vi.fn()
    const root = createRoot(document.createElement('div'))
    const landing = <StrictMode><LandingScreen scene={scene} target={TARGETS[0]} mode="descend" onBack={() => {}} onContinue={done} /></StrictMode>
    await act(async () => root.render(landing))
    await act(async () => vi.advanceTimersByTime(750))
    await act(async () => root.unmount())
    await act(async () => vi.advanceTimersByTime(1500))
    expect(done).not.toHaveBeenCalled()

    const resumed = createRoot(document.createElement('div'))
    await act(async () => resumed.render(landing))
    await act(async () => vi.advanceTimersByTime(1500))
    expect(done).toHaveBeenCalledTimes(1)
    await act(async () => resumed.unmount())
  })

  it('finishes an invalid saved clock instead of leaving the landing stalled', async () => {
    vi.useFakeTimers()
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const done = vi.fn()
    const root = createRoot(document.createElement('div'))
    await act(async () => root.render(<LandingScreen scene={scene} target={TARGETS[0]} mode="descend" startedAt={Number.NaN} onBack={() => {}} onContinue={done} />))
    await act(async () => vi.advanceTimersByTime(1500))
    expect(done).toHaveBeenCalledTimes(1)
    await act(async () => root.unmount())
  })

  it('keeps the four fixed movement slots disabled with a reason during descent and orders the shared menu', async () => {
    vi.useFakeTimers()
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const host = document.createElement('div')
    document.body.appendChild(host)
    const onBack = vi.fn()
    const root = createRoot(host)
    await act(async () => root.render(<LandingScreen scene={scene} target={TARGETS[0]} mode="descend" startedAt={Date.now()} onBack={onBack} onContinue={() => {}} />))
    expect([...host.querySelectorAll('[data-testid="hud-dpad"] button')].map(button => [button.getAttribute('data-dir'), (button as HTMLButtonElement).disabled])).toEqual([
      ['up', true], ['left', true], ['right', true], ['down', true],
    ])
    expect(host.textContent).toContain('The landing sequence is automatic — movement unlocks on the surface.')
    expect(host.querySelector('[data-testid="landing-progress"]')?.getAttribute('role')).toBe('progressbar')
    expect(host.querySelector('[data-testid="field-minimap"]')).toBeTruthy()
    expect(host.querySelectorAll('button')).toHaveLength(5)
    await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="hud-menu"]')!.click())
    expect([...host.querySelectorAll<HTMLButtonElement>('[data-testid="hud-menu-panel"] button')].map(button => [button.textContent, button.disabled])).toEqual([
      ['Back', false], ['Help', false], ['Change view', true], ['Cargo', false],
    ])
    await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="landing-back"]')!.click())
    expect(onBack).toHaveBeenCalledTimes(1)
    await act(async () => root.unmount())
  })
})
