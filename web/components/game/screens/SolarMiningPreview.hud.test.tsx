// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { MissionState } from '@takeon/engine'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SolarMiningPreview from './SolarMiningPreview'

const mocks = vi.hoisted(() => ({
  state: { create: null as null | ((props: Record<string, unknown>) => unknown), options: {} as Record<string, unknown> },
}))

vi.mock('@/components/takeon/TakeOnMount', async () => {
  const React = await import('react')
  return {
    default: (props: Record<string, unknown> & { ref?: React.Ref<unknown>; onReady?: (state: MissionState) => void; onError?: (error: Error) => void }) => {
      const handleRef = React.useRef<ReturnType<NonNullable<typeof mocks.state.create>> | null>(null)
      if (!handleRef.current) handleRef.current = mocks.state.create!(props) as never
      const handle = handleRef.current as { props?: unknown; currentState: () => MissionState; failMount?: boolean }
      handle.props = props
      React.useEffect(() => {
        if (handle.failMount) props.onError?.(new Error('Surface unavailable'))
        else props.onReady?.(handle.currentState())
      }, [])
      React.useImperativeHandle(props.ref, () => handle as never, [])
      return null
    },
  }
})

function createFakeField(props: Record<string, unknown>) {
  const options = mocks.state.options as { cargo?: Record<string, number>; capacity?: number; saveNull?: boolean; mountError?: boolean; withCache?: boolean }
  const capacity = options.capacity ?? 10
  const state = {
    id: 'solar:moon:prime',
    rover: { spec: { name: 'Mule' }, cargo: { ...(options.cargo ?? { stone: 9 }) }, cargoUsed: 0, stats: { cargoCapacity: capacity } },
    structures: (options.withCache ? [{ id: 'cache-1', type: 'cache', pos: { x: 10, y: 12 }, buffer: {}, facing: 0 }] : []) as never,
    coreSnapshot: JSON.stringify({ landnamTerrain: { kind: 'solar', version: 1, bodyId: 'moon', zone: 'prime', seed: 1 } }),
  } as unknown as MissionState
  state.rover.cargoUsed = Object.values(state.rover.cargo as Record<string, number>).reduce((sum: number, amount: number) => sum + amount, 0)
  const rover = { pos: { x: 10, y: 10 }, facing: 0 }
  const calls: string[] = []
  let saveNull = options.saveNull ?? false
  let cacheAttempts = 0
  const syncCore = () => {
    state.coreSnapshot = JSON.stringify({ ...JSON.parse(state.coreSnapshot ?? '{}'), rover: { cargo: { ...state.rover.cargo }, cargoUsed: state.rover.cargoUsed } })
  }
  const currentState = () => {
    if (options.mountError) return null as unknown as MissionState
    syncCore()
    return JSON.parse(JSON.stringify(state)) as MissionState
  }
  const handle = {
    props: undefined as Record<string, unknown> | undefined,
    calls,
    failMount: !!options.mountError,
    currentState,
    rover: () => ({
      x: rover.pos.x, y: rover.pos.y, facing: rover.facing, moving: false, mining: false,
      battery: 1, cargoUsed: state.rover.cargoUsed, cargoCapacity: capacity, cargo: { ...state.rover.cargo }, daylight: true,
    }),
    structures: () => state.structures.map(structure => ({ ...structure, x: structure.pos.x, y: structure.pos.y, facing: 0, powered: false })),
    landingSite: () => ({ x: 10, y: 10 }),
    facedTile: () => ({ x: 11, y: 10 }),
    tileScreenPosition: () => ({ x: 110, y: 130 }),
    onBlocked: () => () => {},
    move: (dir: number) => { calls.push(`move:${dir}`); return true },
    toggleView: () => { calls.push('toggleView') },
    mine: () => {
      calls.push('mine')
      if (state.rover.cargoUsed >= capacity) return false
      const add = Math.min(2, capacity - state.rover.cargoUsed)
      state.rover.cargo.stone = (state.rover.cargo.stone ?? 0) + add
      state.rover.cargoUsed += add
      return true
    },
    emptyCargo: () => { state.rover.cargo = {}; state.rover.cargoUsed = 0 },
    autoBuild: (type: string) => {
      calls.push(`autoBuild:${type}`)
      if (cacheAttempts++ === 0) return { status: 'moving', dir: 1, label: 'down', tile: { x: 10, y: 12 } }
      const stone = state.rover.cargo.stone ?? 0
      if (stone < 2) return { status: 'blocked', reason: 'Need 2 stone.' }
      if (stone === 2) delete state.rover.cargo.stone
      else state.rover.cargo.stone = stone - 2
      state.rover.cargoUsed = Object.values(state.rover.cargo as Record<string, number>).reduce((sum: number, amount: number) => sum + amount, 0)
      state.structures.push({ id: 'cache-1', type: 'cache', pos: { x: 10, y: 12 }, buffer: {}, facing: 0 } as never)
      return { status: 'placed', tile: { x: 10, y: 12 } }
    },
    autoDeposit: () => {
      calls.push('autoDeposit')
      if (!state.structures.some(structure => structure.type === 'cache')) return { status: 'blocked', reason: 'Build a cargo cache first (2 stone).' }
      const moved = state.rover.cargoUsed
      if (moved === 0) return { status: 'empty' }
      state.rover.cargo = {}
      state.rover.cargoUsed = 0
      syncCore()
      return { status: 'stored', moved }
    },
    saveNow: async () => {
      calls.push('save')
      if (saveNull) { saveNull = false; return null }
      ;(props.onSaveState as ((state: { status: string }) => void) | undefined)?.({ status: 'saved' })
      return currentState()
    },
    stopSaving: async () => { calls.push('stopSaving') },
  }
  return handle
}

const target = { id: 'moon', name: 'Moon' } as never

beforeEach(() => {
  localStorage.clear()
  mocks.state.options = {}
  mocks.state.create = createFakeField
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 0))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = '' })

async function advance(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
async function mount(props: { onPause?: () => void; onComplete?: (cargo: Record<string, number>) => void } = {}) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(<SolarMiningPreview target={target} zone="prime" onPause={props.onPause} onComplete={props.onComplete} />))
  await advance(20)
  return { host, root }
}
const actions = (host: HTMLElement) => [...host.querySelectorAll<HTMLButtonElement>('[data-testid="context-actions"] button')]
  .map(button => [button.getAttribute('data-slot'), button.textContent, button.disabled])

describe('SolarMiningPreview contextual HUD', () => {
  it('keeps the four fixed movement slots and the shared context slots during drill, cache build and cargo storage', async () => {
    const onComplete = vi.fn()
    const { host, root } = await mount({ onComplete })
    expect([...host.querySelectorAll('[data-testid="hud-dpad"] button')].map(button => button.getAttribute('data-dir'))).toEqual(['up', 'left', 'right', 'down'])
    expect(host.querySelectorAll('button')).toHaveLength(8)
    expect(actions(host)).toEqual([
      ['C1', 'Drill', false],
      ['C2', 'Return to ship', false],
      ['C3', 'Build cache · 2 stone', false],
    ])
    expect(host.querySelector('[data-testid="solar-cargo"]')?.textContent).toContain('9/10')
    expect(host.querySelector('[data-testid="context-actions"]')).toBeTruthy()

    act(() => host.querySelector<HTMLButtonElement>('[data-testid="solar-drill"]')!.click())
    expect(host.querySelector('[data-testid="solar-context-status"]')?.textContent).toBe('Drilling…')
    await advance(300)
    expect(host.querySelector('[data-testid="solar-cargo"]')?.textContent).toContain('10/10')

    // A full hold swaps C1 to cache building; the cache build moves down once automatically.
    expect(actions(host).map(([slot, label]) => [slot, label])).toEqual([['C1', 'Build cache · 2 stone'], ['C2', 'Return to ship']])
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="solar-build-cache"]')!.click())
    for (let i = 0; i < 6 && !(host.querySelector('[data-testid="solar-context-status"]')?.textContent === 'Cargo cache placed (2 stone).'); i++) await advance(600)
    expect(host.querySelector('[data-testid="solar-context-status"]')?.textContent).toBe('Cargo cache placed (2 stone).')
    expect(actions(host).map(([slot, label]) => [slot, label])).toEqual([['C1', 'Drill'], ['C2', 'Return to ship']])

    // Drilling refills the hold; with a cache present, full C1 is Store cargo and stores all units.
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="solar-drill"]')!.click())
    await advance(300)
    expect(actions(host)).toEqual([['C1', 'Store cargo', false], ['C2', 'Return to ship', false]])
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="solar-store-cargo"]')!.click())
    await advance(100)
    expect(host.querySelector('[data-testid="solar-cargo"]')?.textContent).toContain('0/10')
    expect(host.querySelector('[data-testid="solar-context-status"]')?.textContent).toBe('Stored 10 units in the cargo cache.')
    expect(actions(host).map(([slot, label]) => [slot, label])).toEqual([['C1', 'Drill'], ['C2', 'Return to ship']])

    const menu = host.querySelector<HTMLButtonElement>('[data-testid="hud-menu"]')!
    act(() => menu.click())
    expect([...host.querySelectorAll<HTMLButtonElement>('[data-testid="hud-menu-panel"] button')].map(button => button.textContent))
      .toEqual(['Back', 'Help', 'Change view', 'Cargo', 'Return to ship'])
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="hud-menu-view"]')!.click())
    expect(host.querySelector('[data-testid="hud-menu-panel"]')).toBeNull()

    act(() => host.querySelector<HTMLButtonElement>('[data-testid="solar-return-ship"]')!.click())
    await advance(100)
    expect(onComplete).toHaveBeenCalledWith({})
    act(() => root.unmount())
  })

  it('offers a save retry when cargo storage fails to save and keeps the retry as the primary action', async () => {
    mocks.state.options = { cargo: { stone: 9 }, withCache: true, saveNull: true }
    const { host, root } = await mount({ onComplete: vi.fn() })
    expect(actions(host).map(([slot, label]) => [slot, label])).toEqual([['C1', 'Drill'], ['C2', 'Return to ship'], ['C3', 'Store cargo']])
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="solar-store-cargo"]')!.click())
    await advance(100)
    expect(host.querySelector('[data-testid="solar-context-status"]')?.textContent).toBe('Cargo is in the cache, but the field did not save. Retry save before leaving.')
    expect(actions(host).map(([slot, label]) => [slot, label])).toEqual([['C1', 'Retry save'], ['C2', 'Drill'], ['C3', 'Return to ship']])
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="solar-retry-save"]')!.click())
    await advance(100)
    expect(host.querySelector('[data-testid="solar-context-status"]')?.textContent).toBe('Field saved.')
    expect(actions(host).map(([slot, label]) => [slot, label])).toEqual([['C1', 'Drill'], ['C2', 'Return to ship']])
    expect(host.querySelector('[data-testid="solar-store-cargo"]')).toBeNull()
    expect(host.querySelector('[data-testid="solar-cargo"]')?.textContent).toContain('0/10')
    act(() => root.unmount())
  })

  it('lets Back leave a field that failed to load and lets Retry field remount it', async () => {
    mocks.state.options = { mountError: true }
    const onPause = vi.fn()
    const { host, root } = await mount({ onPause })
    expect(host.querySelector('[data-testid="solar-context-status"]')?.textContent).toBe('Surface unavailable')
    expect(host.querySelector('[data-testid="solar-retry-field"]')?.textContent).toBe('Retry field')
    expect(host.querySelectorAll<HTMLButtonElement>('[data-testid="hud-dpad"] button')).toHaveLength(4)
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="hud-menu"]')!.click())
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="solar-back"]')!.click())
    expect(onPause).toHaveBeenCalledTimes(1)

    // Retry clears the mount error and brings the field back with its context actions.
    mocks.state.options = { mountError: false, cargo: { stone: 1 } }
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="solar-retry-field"]')!.click())
    await advance(50)
    expect(host.querySelector('[data-testid="solar-context-status"]')?.textContent).not.toBe('Surface unavailable')
    expect(host.querySelector('[data-testid="solar-drill"]')).toBeTruthy()
    act(() => root.unmount())
  })
})
