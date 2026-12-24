// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { MissionState, SyncAdapter } from '@takeon/engine'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PlayerOutpostField from './PlayerOutpostField'

const mocks = vi.hoisted(() => ({
  game: { authUserId: null as string | null, markFirstOutpostPlaced: vi.fn(async () => true) },
  state: { create: null as null | ((props: Record<string, unknown>) => unknown), options: {} as Record<string, unknown> },
  savedSnapshots: [] as MissionState[],
}))

vi.mock('@/game-context', () => ({ useGame: () => mocks.game }))
vi.mock('@/components/takeon/TakeOnMount', async () => {
  const React = await import('react')
  return {
    default: (props: { ref?: React.Ref<unknown>; onReady?: (state: MissionState) => void }) => {
      const handleRef = React.useRef<ReturnType<NonNullable<typeof mocks.state.create>> | null>(null)
      if (!handleRef.current) handleRef.current = mocks.state.create!(props as unknown as Record<string, unknown>) as never
      const handle = handleRef.current as { props?: unknown; currentState: () => MissionState }
      handle.props = props
      React.useEffect(() => { props.onReady?.(handle.currentState()) }, [])
      React.useImperativeHandle(props.ref, () => handle as never, [])
      return null
    },
  }
})

const IDENTITY = { kind: 'solar', version: 1, bodyId: 'moon', zone: 'prime', seed: 12 }
function coreSnapshot(cargo: Record<string, number>, cargoUsed: number) {
  return JSON.stringify({
    landnamTerrain: IDENTITY,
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

function kitState(): MissionState {
  const cargo = { 'iron-plate': 4, silica: 4, titanium: 2 }
  return {
    id: 'solar:moon:prime',
    rover: { spec: { name: 'Mule' }, cargo, cargoUsed: 10, stats: { cargoCapacity: 10 } },
    structures: [],
    coreSnapshot: coreSnapshot(cargo, 10),
  } as unknown as MissionState
}

function createFakeField(props: Record<string, unknown>) {
  const options = mocks.state.options as { initial?: MissionState; saveFailures?: number }
  const state = JSON.parse(JSON.stringify(options.initial ?? kitState())) as MissionState & { structures: Array<{ id: string; type: string; pos: { x: number; y: number }; progress?: number }> }
  const rover = { pos: { x: 10, y: 10 }, facing: 0 }
  const calls: string[] = []
  let solarPos: { x: number; y: number } | null = null
  let movedForSolar = false
  let saveFailures = options.saveFailures ?? 0
  let stopSavingCalled = 0
  const step = { 0: { dx: 1, dy: 0 }, 1: { dx: 0, dy: 1 }, 2: { dx: -1, dy: 0 }, 3: { dx: 0, dy: -1 } } as const
  const faced = () => ({ x: rover.pos.x + step[rover.facing as 0 | 1 | 2 | 3].dx, y: rover.pos.y + step[rover.facing as 0 | 1 | 2 | 3].dy })
  const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
  const syncCore = () => {
    state.coreSnapshot = JSON.stringify({ ...JSON.parse(state.coreSnapshot ?? '{}'), rover: { cargo: { ...state.rover.cargo }, cargoUsed: state.rover.cargoUsed } })
  }
  const currentState = () => {
    const frame = state.structures.find(structure => structure.type === 'habitat-frame')
    if (frame && solarPos && distance(frame.pos, solarPos) <= 5) {
      frame.progress = Math.min(1, (frame.progress ?? 0) + 0.5)
      if (frame.progress >= 1) frame.type = 'habitat'
    }
    syncCore()
    return JSON.parse(JSON.stringify(state)) as MissionState
  }
  const powered = (structure: { id: string; type: string; pos: { x: number; y: number } }) => {
    if (structure.type === 'habitat') return true
    return structure.type === 'habitat-frame' && !!solarPos && distance(structure.pos, solarPos) <= 5
  }
  const take = (cost: Record<string, number>) => {
    for (const [resource, amount] of Object.entries(cost)) {
      const held = (state.rover.cargo as Record<string, number>)[resource] ?? 0
      if (held < amount) return false
    }
    for (const [resource, amount] of Object.entries(cost)) {
      const held = (state.rover.cargo as Record<string, number>)[resource] ?? 0
      const next = held - amount
      if (next > 0) (state.rover.cargo as Record<string, number>)[resource] = next
      else delete (state.rover.cargo as Record<string, number>)[resource]
    }
    state.rover.cargoUsed = Object.values(state.rover.cargo as Record<string, number>).reduce((sum, amount) => sum + amount, 0)
    syncCore()
    return true
  }
  const moveRover = (dir: 0 | 1 | 2 | 3) => {
    calls.push(`move:${dir}`)
    rover.pos = { x: rover.pos.x + step[dir].dx, y: rover.pos.y + step[dir].dy }
    rover.facing = dir
    return true
  }
  const handle = {
    props: undefined as Record<string, unknown> | undefined,
    calls,
    currentState,
    stopSavingCalled: () => stopSavingCalled,
    rover: () => ({
      x: rover.pos.x, y: rover.pos.y, facing: rover.facing, moving: false, mining: false,
      battery: 1, cargoUsed: state.rover.cargoUsed, cargoCapacity: state.rover.stats.cargoCapacity,
      cargo: { ...state.rover.cargo }, daylight: true,
    }),
    structures: () => state.structures.map(structure => ({
      id: structure.id, type: structure.type, x: structure.pos.x, y: structure.pos.y, facing: 0, powered: powered(structure),
    })),
    facedTile: () => faced(),
    landingSite: () => ({ x: 10, y: 10 }),
    tileScreenPosition: () => ({ x: 200, y: 220 }),
    placementTarget: (type: string) => {
      const frame = state.structures.find(structure => structure.type === 'habitat-frame' || structure.type === 'habitat')
      if (type === 'solar-array' && frame) {
        if (state.structures.some(structure => structure.pos.x === faced().x && structure.pos.y === faced().y)) {
          return { tile: { x: rover.pos.x, y: rover.pos.y + 2 }, path: [1], reachable: true }
        }
        return { tile: faced(), path: [], reachable: true }
      }
      return { tile: faced(), path: [], reachable: true }
    },
    move: (dir: 0 | 1 | 2 | 3) => moveRover(dir),
    craft: (recipe: string) => {
      calls.push(`craft:${recipe}`)
      if (recipe !== 'glass') return false
      return take({ silica: 2 }) && (Object.assign(state.rover.cargo, { glass: ((state.rover.cargo as Record<string, number>).glass ?? 0) + 1 }), state.rover.cargoUsed += 1, syncCore(), true) as boolean
    },
    autoBuild: (type: string) => {
      calls.push(`build:${type}`)
      if (type === 'habitat-frame') {
        if (state.structures.some(structure => structure.type === 'habitat-frame' || structure.type === 'habitat')) return { status: 'blocked', tile: faced(), reason: 'already built' }
        if (!take({ 'iron-plate': 2, glass: 1, titanium: 1 })) return { status: 'blocked', tile: faced(), reason: 'Not enough materials' }
        const tile = faced()
        state.structures.push({ id: 'frame-1', type: 'habitat-frame', pos: tile, progress: 0 })
        return { status: 'placed', tile }
      }
      if (type === 'solar-array') {
        if (solarPos) return { status: 'blocked', tile: faced(), reason: 'already built' }
        const frame = state.structures.find(structure => structure.type === 'habitat-frame')
        if (!frame) return { status: 'blocked', tile: faced(), reason: 'Place the foundation first' }
        const blocked = state.structures.some(structure => structure.pos.x === faced().x && structure.pos.y === faced().y)
        if (blocked && !movedForSolar) {
          movedForSolar = true
          // The real engine refuses the occupied faced tile and autoBuild starts a down move.
          moveRover(1)
          return { status: 'moving', dir: 1, label: 'down', tile: faced() }
        }
        if (distance(faced(), frame.pos) > 5) return { status: 'blocked', tile: faced(), reason: 'The solar array must be within 5 tiles of the habitat foundation.' }
        if (!take({ 'iron-plate': 2, silica: 2 })) return { status: 'blocked', tile: faced(), reason: 'Not enough materials' }
        const tile = faced()
        state.structures.push({ id: 'solar-1', type: 'solar-array', pos: tile })
        solarPos = tile
        return { status: 'placed', tile }
      }
      return { status: 'blocked', tile: faced(), reason: 'unknown structure' }
    },
    recoverOutpostSolar: () => {
      const frame = state.structures.find(structure => structure.type === 'habitat-frame')
      if (!frame || !solarPos) return { kind: 'not-applicable' }
      if (distance(frame.pos, solarPos) <= 5) return { kind: 'already-powered' }
      return { kind: 'no-layout' }
    },
    autoDeposit: () => ({ status: 'blocked', reason: 'No cache.' }),
    onBlocked: () => () => {},
    saveNow: async () => {
      calls.push('save')
      const snapshot = currentState()
      if (saveFailures > 0) {
        saveFailures -= 1
        ;(props.onSaveState as ((state: { status: string; error?: string }) => void) | undefined)?.({ status: 'error', error: 'offline' })
        throw new Error('offline')
      }
      mocks.savedSnapshots.push(snapshot)
      ;(props.onSaveState as ((state: { status: string; error?: string }) => void) | undefined)?.({ status: 'saved' })
      return snapshot
    },
    stopSaving: async () => { stopSavingCalled += 1 },
  }
  return handle
}

const adapter = {
  loadMission: vi.fn(async () => mocks.savedSnapshots[mocks.savedSnapshots.length - 1] ?? null),
} as unknown as SyncAdapter

beforeEach(() => {
  localStorage.clear()
  mocks.savedSnapshots.length = 0
  mocks.game.markFirstOutpostPlaced.mockClear()
  mocks.game.markFirstOutpostPlaced.mockResolvedValue(true)
  mocks.state.options = {}
  mocks.state.create = createFakeField
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 0))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

function mount(onBack = vi.fn(), onHabitatVerified?: () => void) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const target = { id: 'moon', name: 'Moon' }
  act(() => root.render(<PlayerOutpostField target={target as never} siteId="solar:moon:prime" adapter={adapter} localOnly requireDeliveredParts partsDelivered onBack={onBack} onHabitatVerified={onHabitatVerified} />))
  return { host, root, onBack }
}

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

describe('PlayerOutpostField automatic construction HUD', () => {
  it('builds the first habitat from the delivered kit without manual material or solar retries, then verifies and saves once', async () => {
    vi.useFakeTimers()
    const { host, root, onBack } = mount()
    await advance(0)
    const begin = host.querySelector<HTMLButtonElement>('[data-testid="outpost-begin"]')!
    expect(begin.textContent).toBe('Begin construction')
    expect(begin.disabled).toBe(false)
    expect(host.querySelector('[data-testid="outpost-steps"]')?.textContent).toContain('Glass')
    expect(host.querySelector('[data-testid="outpost-cargo"]')?.textContent).toContain('10/10')
    // Four fixed movement slots stay in the same place during construction.
    expect([...host.querySelectorAll('[data-testid="hud-dpad"] button')].map(button => button.getAttribute('data-dir'))).toEqual(['up', 'left', 'right', 'down'])

    act(() => begin.click())
    for (let i = 0; i < 24 && !host.querySelector('[data-testid="outpost-built"]'); i++) await advance(260)

    expect(host.querySelector('[data-testid="outpost-built"]')?.textContent).toContain('Outpost built · Clients open')
    expect(host.querySelector('[data-testid="outpost-built"]')?.textContent).toContain('Grant')
    const saved = mocks.savedSnapshots[mocks.savedSnapshots.length - 1]
    expect(saved.structures.some(structure => structure.type === 'habitat')).toBe(true)
    expect(saved.rover.cargo).toEqual({ titanium: 1 })
    expect(saved.rover.cargoUsed).toBe(1)
    expect(Object.values(saved.rover.cargo).every(amount => (amount ?? 0) >= 0)).toBe(true)
    expect(mocks.game.markFirstOutpostPlaced).toHaveBeenCalledTimes(1)
    expect(mocks.game.markFirstOutpostPlaced).toHaveBeenCalledWith({ targetId: 'moon', zone: 'prime' })
    // The plan retried the solar tile automatically (one move), never a manual dead-end.
    expect(host.querySelector('[data-testid="outpost-finish"]')?.textContent).toBe('Finish & leave')
    expect(host.querySelector<HTMLButtonElement>('[data-testid="move-down"]')!.disabled).toBe(false)

    act(() => host.querySelector<HTMLButtonElement>('[data-testid="outpost-finish"]')!.click())
    await advance(20)
    expect(onBack).toHaveBeenCalledTimes(1)
    act(() => root.unmount())
  })

  it('automatically leaves a delivery construction only after durable habitat verification and draining saves', async () => {
    vi.useFakeTimers()
    const originalCreate = mocks.state.create!
    let created: ReturnType<typeof createFakeField> | null = null
    mocks.state.create = props => { created = originalCreate(props) as ReturnType<typeof createFakeField>; return created }
    const onBack = vi.fn()
    const onVerified = vi.fn(() => {
      expect(mocks.savedSnapshots.at(-1)?.structures.some(structure => structure.type === 'habitat')).toBe(true)
      expect(mocks.game.markFirstOutpostPlaced).toHaveBeenCalledTimes(1)
      expect(created!.stopSavingCalled()).toBe(1)
    })
    const { host, root } = mount(onBack, onVerified)
    await advance(0)
    expect(onVerified).not.toHaveBeenCalled()
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="outpost-begin"]')!.click())
    for (let i = 0; i < 24 && !onVerified.mock.calls.length; i++) await advance(260)
    expect(onVerified).toHaveBeenCalledTimes(1)
    expect(onBack).not.toHaveBeenCalled()
    expect(host.querySelector('[data-testid="outpost-finish"]')).toBeNull()
    await advance(1000)
    expect(onVerified).toHaveBeenCalledTimes(1)
    expect(mocks.savedSnapshots.at(-1)?.rover.cargo).toEqual({ titanium: 1 })
    act(() => root.unmount())
  })

  it('records the automatic solar repositioning move and never charges for it', async () => {
    vi.useFakeTimers()
    // Spy on the fake handle created by the TakeOnMount mock.
    const originalCreate = mocks.state.create!
    let created: ReturnType<typeof createFakeField> | null = null
    mocks.state.create = props => { created = originalCreate(props) as ReturnType<typeof createFakeField>; return created }
    const { host, root } = mount()
    await advance(0)
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="outpost-begin"]')!.click())
    for (let i = 0; i < 24 && !host.querySelector('[data-testid="outpost-built"]'); i++) await advance(260)
    const calls = created!.calls
    const glass = calls.indexOf('craft:glass')
    const frame = calls.indexOf('build:habitat-frame')
    const solarAttempt = calls.indexOf('build:solar-array')
    const move = calls.indexOf('move:1')
    const solarPlaced = calls.lastIndexOf('build:solar-array')
    expect(glass).toBeGreaterThanOrEqual(0)
    expect(frame).toBeGreaterThan(glass)
    expect(solarAttempt).toBeGreaterThan(frame)
    // The first solar attempt finds the faced tile occupied, moves down once, and retries.
    expect(move).toBeGreaterThan(solarAttempt)
    expect(solarPlaced).toBeGreaterThan(move)
    expect(calls.filter(call => call === 'move:1')).toHaveLength(1)
    expect(calls.filter(call => call === 'build:solar-array')).toHaveLength(2)
    // No material debit happens on the repositioning move: only glass, frame, solar, and the initial kit exist.
    expect(mocks.savedSnapshots[mocks.savedSnapshots.length - 1].rover.cargo).toEqual({ titanium: 1 })
    act(() => root.unmount())
  })

  it('offers a retry when habitat verification or saving fails, then confirms exactly once', async () => {
    vi.useFakeTimers()
    const cargo = { titanium: 1 }
    mocks.state.options = {
      saveFailures: 1,
      initial: {
        id: 'solar:moon:prime',
        rover: { spec: { name: 'Mule' }, cargo, cargoUsed: 1, stats: { cargoCapacity: 10 } },
        structures: [{ id: 'hab-1', type: 'habitat', pos: { x: 11, y: 10 }, progress: 1 }],
        coreSnapshot: coreSnapshot(cargo, 1),
      } as unknown as MissionState,
    }
    const { host, root } = mount()
    await advance(800)
    expect(host.querySelector('[data-testid="outpost-built"]')).toBeNull()
    expect(host.querySelector('[data-testid="outpost-save"]')?.textContent).toBe('Save failed')
    const retry = host.querySelector<HTMLButtonElement>('[data-testid="outpost-verify-save"]')!
    expect(retry.textContent).toBe('Retry verify')
    expect(mocks.game.markFirstOutpostPlaced).not.toHaveBeenCalled()
    // The failed verification does not spin on its own.
    await advance(800)
    expect(host.querySelector('[data-testid="outpost-built"]')).toBeNull()
    act(() => retry.click())
    await advance(100)
    expect(host.querySelector('[data-testid="outpost-built"]')).toBeTruthy()
    expect(mocks.game.markFirstOutpostPlaced).toHaveBeenCalledTimes(1)
    await advance(800)
    expect(mocks.game.markFirstOutpostPlaced).toHaveBeenCalledTimes(1)
    act(() => root.unmount())
  })

  it('reloads a saved habitat, shows the completed state and retries the completion gate', async () => {
    vi.useFakeTimers()
    const cargo = { titanium: 1 }
    const saved = {
      id: 'solar:moon:prime',
      rover: { spec: { name: 'Mule' }, cargo, cargoUsed: 1, stats: { cargoCapacity: 10 } },
      structures: [{ id: 'hab-1', type: 'habitat', pos: { x: 11, y: 10 }, progress: 1 }],
      coreSnapshot: coreSnapshot(cargo, 1),
    } as unknown as MissionState
    mocks.savedSnapshots.push(saved)
    mocks.state.options = { initial: saved }
    const first = mount()
    await advance(400)
    expect(first.host.querySelector('[data-testid="outpost-built"]')).toBeTruthy()
    expect(mocks.game.markFirstOutpostPlaced).toHaveBeenCalledTimes(1)
    act(() => first.root.unmount())

    mocks.game.markFirstOutpostPlaced.mockClear()
    const second = mount()
    await advance(400)
    expect(second.host.querySelector('[data-testid="outpost-built"]')).toBeTruthy()
    expect(second.host.querySelector('[data-testid="outpost-finish"]')).toBeTruthy()
    expect(mocks.game.markFirstOutpostPlaced).toHaveBeenCalledTimes(1)
    act(() => second.root.unmount())
  })
})
