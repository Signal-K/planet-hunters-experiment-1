// @vitest-environment jsdom
import { act, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { MissionState } from '@takeon/engine'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GuestSolarFieldSync } from '@/lib/takeon/GuestSolarFieldSync'
import { planCargoManifest } from '@/lib/mission-planner'
import DeliveryScreen from './DeliveryScreen'

const mocks = vi.hoisted(() => ({
  state: { create: null as null | ((props: Record<string, unknown>) => unknown), options: {} as Record<string, unknown> },
}))
const captureGameEvent = vi.hoisted(() => vi.fn())

vi.mock('@/lib/stage-guest', () => ({ isStageGuestAllowedOnCurrentHost: () => true }))
vi.mock('@/lib/posthog', () => ({ captureGameEvent }))
vi.mock('@/components/layout/frame/ScreenFrame', () => ({ default: (p: { children: React.ReactNode }) => <>{p.children}</> }))
vi.mock('@/components/game/hud/SceneChrome', () => ({ SceneVignette: () => null }))
vi.mock('./PlayerOutpostField', () => ({ default: () => <div data-testid="mock-outpost" /> }))
vi.mock('@/components/takeon/TakeOnMount', async () => {
  const React = await import('react')
  return {
    default: (props: { ref?: React.Ref<unknown>; onReady?: () => void }) => {
      const handleRef = React.useRef<ReturnType<NonNullable<typeof mocks.state.create>> | null>(null)
      if (!handleRef.current) handleRef.current = mocks.state.create!(props as unknown as Record<string, unknown>) as never
      const handle = handleRef.current as { props?: unknown }
      handle.props = props
      React.useEffect(() => { props.onReady?.() }, [])
      React.useImperativeHandle(props.ref, () => handle as never, [])
      return null
    },
  }
})

const site = 'solar:moon:east'
const runId = 'run-kit-1'
const identity = { kind: 'solar', version: 1, bodyId: 'moon', zone: 'east', seed: 7 }
const kitCargo = { aluminium: 4, silicon: 4, nickel: 2 }

function coreSnapshot(cargo: Record<string, number>, cargoUsed: number) {
  return JSON.stringify({
    landnamTerrain: identity,
    rover: { cargo, cargoUsed },
    config: {
      body: { coreDEM: { size: 2, heights: [0, 0, 0, 0], surfaceMaterials: [110, 110, 110, 110] } },
      rules: {
        recipes: [{ id: 'glass', input: { silica: 2 }, output: { amount: 1 } }],
        structures: {
          cache: { cost: { stone: 2 } },
          'habitat-frame': { cost: { 'iron-plate': 2, glass: 1, titanium: 1 } },
          'solar-array': { cost: { 'iron-plate': 2, silica: 2 } },
        },
      },
    },
  })
}

function siteState(cargo: Record<string, number>): MissionState {
  const cargoUsed = Object.values(cargo).reduce((sum, amount) => sum + amount, 0)
  return {
    id: site,
    rover: { spec: { name: 'Mule' }, cargo, cargoUsed, stats: { cargoCapacity: 10 } },
    structures: [],
    coreSnapshot: coreSnapshot(cargo, cargoUsed),
  } as unknown as MissionState
}

function createFakeField(props: Record<string, unknown>) {
  const options = mocks.state.options as { initial: MissionState }
  const state = JSON.parse(JSON.stringify(options.initial)) as MissionState & {
    structures: Array<{ id: string; type: string; pos: { x: number; y: number }; buffer?: Record<string, number> }>
    banked?: Record<string, number>
  }
  const rover = { pos: { x: 10, y: 10 }, facing: 0 }
  const calls: string[] = []
  let cacheMoved = false
  let depositMoved = false
  const syncCore = () => {
    state.coreSnapshot = JSON.stringify({ ...JSON.parse(state.coreSnapshot ?? '{}'), rover: { cargo: { ...state.rover.cargo }, cargoUsed: state.rover.cargoUsed } })
  }
  const currentState = () => { syncCore(); return JSON.parse(JSON.stringify(state)) as MissionState }
  const handle = {
    props: undefined as Record<string, unknown> | undefined,
    calls,
    currentState,
    rover: () => ({
      x: rover.pos.x, y: rover.pos.y, facing: rover.facing, moving: false, mining: false,
      battery: 1, cargoUsed: state.rover.cargoUsed, cargoCapacity: state.rover.stats.cargoCapacity,
      cargo: { ...state.rover.cargo }, daylight: true,
    }),
    structures: () => state.structures.map(structure => ({
      id: structure.id, type: structure.type, x: structure.pos.x, y: structure.pos.y, facing: 0, powered: false,
    })),
    facedTile: () => ({ x: rover.pos.x + 1, y: rover.pos.y }),
    landingSite: () => ({ x: 10, y: 10 }),
    tileScreenPosition: () => ({ x: 120, y: 140 }),
    onBlocked: () => () => {},
    move: (dir: number) => { calls.push(`move:${dir}`); return true },
    toggleView: () => { calls.push('toggleView') },
    autoBuild: (type: string) => {
      calls.push(`autoBuild:${type}`)
      if (type !== 'cache') return { status: 'blocked', reason: 'Unknown structure.' }
      if (state.structures.some(structure => structure.type === 'cache')) return { status: 'blocked', reason: 'A cache already exists here.' }
      if (!cacheMoved) {
        cacheMoved = true
        rover.pos = { x: 10, y: 11 }
        rover.facing = 1
        calls.push('move:1')
        return { status: 'moving', dir: 1, label: 'down', tile: { x: 10, y: 12 } }
      }
      const stone = state.rover.cargo.stone ?? 0
      if (stone < 2) return { status: 'blocked', reason: 'Not enough stone for a cargo cache.' }
      if (stone === 2) delete state.rover.cargo.stone
      else state.rover.cargo.stone = stone - 2
      state.rover.cargoUsed = Object.values(state.rover.cargo as Record<string, number>).reduce((sum: number, amount: number) => sum + amount, 0)
      const tile = { x: rover.pos.x, y: rover.pos.y + 1 }
      state.structures.push({ id: 'cache-1', type: 'cache', pos: tile, buffer: {} })
      syncCore()
      return { status: 'placed', tile }
    },
    autoDeposit: () => {
      calls.push('autoDeposit')
      const cache = state.structures.find(structure => structure.type === 'cache')
      if (!cache) return { status: 'blocked', reason: 'No cargo cache at this outpost yet.' }
      const entries = Object.entries(state.rover.cargo)
      if (entries.length === 0) return { status: 'empty' }
      if (!depositMoved) {
        depositMoved = true
        rover.pos = { x: cache.pos.x, y: cache.pos.y }
        calls.push('move:0')
        return { status: 'moving', dir: 0, label: 'right', tile: cache.pos }
      }
      // Engine depositCargo accepts the hold into the site depot once a cache is adjacent.
      const banked = { ...(state.banked ?? {}) }
      let moved = 0
      for (const [resource, amount] of entries) {
        banked[resource] = (banked[resource] ?? 0) + (amount ?? 0)
        moved += amount ?? 0
      }
      state.banked = banked
      state.coreSnapshot = JSON.stringify({ ...JSON.parse(state.coreSnapshot ?? '{}'), banked })
      state.rover.cargo = {}
      state.rover.cargoUsed = 0
      syncCore()
      return { status: 'stored', moved }
    },
    saveNow: async () => {
      calls.push('save')
      const snapshot = currentState()
      await (props.adapter as GuestSolarFieldSync).saveMission(snapshot, 'Mule Field Rover')
      ;(props.onSaveState as ((state: { status: string }) => void) | undefined)?.({ status: 'saved' })
      return snapshot
    },
    stopSaving: async () => { calls.push('stopSaving') },
  }
  return handle
}

beforeEach(() => {
  localStorage.clear()
  captureGameEvent.mockClear()
  mocks.state.options = {}
  mocks.state.create = createFakeField
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 0))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = '' })

const plan = { id: 'self-plan-kit-moon', targetId: 'moon', zone: 'east', mineral: 'aluminium', amount: 4, work: 'deliver', createdAt: 1, outpostKit: true } as const
const mission = {
  id: plan.id, targetId: 'moon', customPlan: plan, payout: { francs: 0 },
  requires: { minerals: kitCargo },
} as unknown as ComponentProps<typeof DeliveryScreen>['mission']

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

function mount(onPartsStored = vi.fn(), onComplete = vi.fn(), solarPartsComplete = false) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root: Root = createRoot(host)
  const render = (partsComplete: boolean) => {
    act(() => root.render(<DeliveryScreen
      scene={{} as ComponentProps<typeof DeliveryScreen>['scene']}
      mission={mission}
      target={{ id: 'moon', name: 'Moon' } as ComponentProps<typeof DeliveryScreen>['target']}
      minerals={{}}
      cargo={kitCargo}
      useTakeonDropoff
      stageGuestMode
      solarSiteId={site}
      runId={runId}
      solarPartsComplete={partsComplete}
      onPartsStored={onPartsStored}
      onComplete={onComplete}
      onBack={() => {}}
    />))
  }
  render(solarPartsComplete)
  return { host, root, render }
}

async function seed(cargo: Record<string, number>) {
  const initial = siteState(cargo)
  mocks.state.options = { initial }
  await new GuestSolarFieldSync(localStorage).saveMission(initial, 'Mule')
}

describe('DeliveryScreen kit unload hold recovery', () => {
  it('makes room for the full kit by building a cache and storing site cargo, then unloads with exact-once receipts', async () => {
    await seed({ silica: 4, stone: 2 })
    const onPartsStored = vi.fn()
    const onComplete = vi.fn()
    const { host, root, render } = mount(onPartsStored, onComplete)
    await advance(100)
    const unload = host.querySelector<HTMLButtonElement>('[data-testid="delivery-dump-cargo"]')!
    expect(unload.disabled).toBe(false)
    expect(unload.textContent).toBe('Unload kit at building site')
    await act(async () => { unload.click() })
    for (let i = 0; i < 12 && !host.querySelector('[data-testid="delivery-empty-note"]'); i++) await advance(500)

    expect(host.querySelector('[data-testid="delivery-empty-note"]')?.textContent).toContain('Ship hold empty.')
    expect(host.querySelector('[data-testid="delivery-dump-cargo"]')).toBeNull()
    expect(onPartsStored).toHaveBeenCalledTimes(1)
    expect(onPartsStored).toHaveBeenCalledWith(runId, kitCargo)

    const adapter = new GuestSolarFieldSync(localStorage)
    const saved = await adapter.loadMission(site) as (MissionState & {
      structures: Array<{ type: string }>
      banked?: Record<string, number>
      landnamPartsRuns?: Record<string, unknown>
    }) | null
    expect(saved?.rover.cargo).toEqual({ 'iron-plate': 4, silica: 4, titanium: 2 })
    expect(saved?.rover.cargoUsed).toBe(10)
    expect(saved?.structures.some(structure => structure.type === 'cache')).toBe(true)
    expect(saved?.banked).toEqual({ silica: 4 })
    expect(JSON.parse(saved!.coreSnapshot!).banked).toEqual({ silica: 4 })
    expect(saved?.landnamPartsRuns?.[`run:${runId}`]).toEqual({ aluminium: 4, silicon: 4, nickel: 2 })
    expect(await adapter.recoverParts(site, runId, planCargoManifest(plan))).toEqual(kitCargo)

    // Replaying the same run or unloading again cannot duplicate cargo or receipts.
    await adapter.receiveParts(site, runId, kitCargo)
    await expect(adapter.receiveParts(site, 'run-kit-2', kitCargo)).rejects.toThrow('does not have enough room')
    await expect(adapter.receiveParts('solar:mars:east', runId, kitCargo)).rejects.toThrow('not ready')
    const again = await adapter.loadMission(site)
    expect(again?.rover.cargo).toEqual({ 'iron-plate': 4, silica: 4, titanium: 2 })
    expect(again?.rover.cargoUsed).toBe(10)

    // After the parts receipt lands, the site offers Open construction first and Return rover second.
    render(true)
    await advance(100)
    const actions = [...host.querySelectorAll<HTMLButtonElement>('[data-testid="context-actions"] button')].map(button => [button.getAttribute('data-slot'), button.textContent])
    expect(actions).toEqual([['C1', 'Open site construction'], ['C2', 'Return rover to ship']])
    expect([...host.querySelectorAll('[data-testid="hud-dpad"] button')].map(button => button.getAttribute('data-dir'))).toEqual(['up', 'left', 'right', 'down'])

    act(() => host.querySelector<HTMLButtonElement>('[data-testid="delivery-return-rover"]')!.click())
    await advance(400)
    expect(onComplete).toHaveBeenCalledTimes(1)
    act(() => root.unmount())
  })

  it('explains a full hold that cannot free space, keeps the retry action and writes no receipt', async () => {
    await seed({ silica: 4 })
    const onPartsStored = vi.fn()
    const { host, root } = mount(onPartsStored)
    await advance(100)
    const unload = host.querySelector<HTMLButtonElement>('[data-testid="delivery-dump-cargo"]')!
    await act(async () => { unload.click() })
    await advance(1500)

    const errorText = host.querySelector('[data-testid="delivery-context-status"]')?.textContent ?? ''
    expect(errorText).toContain('The site rover holds 4/10 units and the kit needs 4 more slots.')
    expect(errorText).toContain('Not enough stone for a cargo cache.')
    expect(host.querySelector('[data-testid="delivery-dump-cargo"]')?.textContent).toBe('Retry unload cargo')
    expect(host.querySelector<HTMLButtonElement>('[data-testid="delivery-dump-cargo"]')!.disabled).toBe(false)
    expect(host.querySelector('[data-testid="delivery-empty-note"]')).toBeNull()
    expect(onPartsStored).not.toHaveBeenCalled()
    expect(captureGameEvent).toHaveBeenCalledWith('delivery_cargo_dump_failed', expect.objectContaining({ reason: 'hold' }))
    const stored = await new GuestSolarFieldSync(localStorage).loadMission(site) as (MissionState & { landnamPartsRuns?: Record<string, unknown> }) | null
    expect(stored?.landnamPartsRuns?.[`run:${runId}`]).toBeUndefined()
    expect(stored?.rover.cargo).toEqual({ silica: 4 })
    act(() => root.unmount())
  })
})
