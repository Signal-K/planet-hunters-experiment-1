import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE } from '@/lib/game-state'
import { ROCKET_IDS, ROCKET_MODELS, type Mission } from '@/lib/data'
import { ROCKET_PRICES } from '@/lib/data/economy'
import { applyPurchaseRocket, rocketPurchaseRefusal } from './EconomySystem'

type TestState = Parameters<typeof applyPurchaseRocket>[0]

const explorer = ROCKET_MODELS.find(rocket => rocket.id === ROCKET_IDS.explorer)!

function stateFor(mission: Mission, francs = 30_000_000): TestState {
  return {
    ...structuredClone(DEFAULT_STATE),
    screen: 'fab',
    missionId: mission.id,
    targetId: 'moon',
    player: { ...structuredClone(DEFAULT_STATE.player), francs, missionsDone: 0 },
  } as unknown as TestState
}

function runtimeMission(type: 'satellite' | 'rover', name: string): Mission {
  return {
    id: `runtime-${type}`,
    title: `Runtime ${type}`,
    brief: 'A mission resolved at runtime, not in the static catalogue.',
    tag: 'CLIENT',
    difficulty: 'L1',
    locked: false,
    sequence: 0,
    payload: { type, name, cargoCost: 0 },
    requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 9 },
    payout: { francs: 1_000_000, affinity: 0 },
  }
}

describe('paid rocket build for every mission type', () => {
  it('charges Francs and pins the runtime mission payload for a satellite scan', () => {
    const mission = runtimeMission('satellite', 'Scanning satellite')
    const state = stateFor(mission)
    const after = applyPurchaseRocket(state, explorer, mission)

    expect(after.player.francs).toBe(state.player.francs - ROCKET_PRICES.explorerAfterTraining)
    expect(after.player.stagedRockets?.at(-1)).toMatchObject({
      rocketId: ROCKET_IDS.explorer,
      missionId: mission.id,
      targetId: 'moon',
      payload: mission.payload,
    })
  })

  it('applies the hardware premium and pins the payload for a runtime rover lander job', () => {
    const mission = runtimeMission('rover', 'Moon rover')
    const state = stateFor(mission)
    const after = applyPurchaseRocket(state, explorer, mission)
    const price = state.player.francs - after.player.francs

    // Starter surface silo gives ore-storage 1, so the 3x hardware premium drops to 2.6x.
    expect(price).toBe(ROCKET_PRICES.explorerAfterTraining * 2.6)
    expect(after.player.stagedRockets?.at(-1)?.payload).toEqual(mission.payload)
  })

  it('refuses the build when the runtime mission price is not covered', () => {
    const mission = runtimeMission('rover', 'Moon rover')
    const state = stateFor(mission, 1_000_000)
    const refusal = rocketPurchaseRefusal(state, explorer, mission)

    expect(refusal).toContain('more francs to build this rocket')
    expect(applyPurchaseRocket(state, explorer, mission)).toBe(state)
  })

  it('refuses to charge for a rocket that cannot fly the job, unless it is a custom build', () => {
    const base = runtimeMission('satellite', 'Heavy cargo run')
    const mission: Mission = { ...base, requires: { ...base.requires, cargo_min: 12 } }
    const target = { orbit: 3 }
    const state = stateFor(mission)

    const refusal = rocketPurchaseRefusal(state, explorer, mission, { target })
    expect(refusal).toContain('holds 6U')
    expect(refusal).toContain('needs 12U')
    expect(applyPurchaseRocket(state, explorer, mission, { target })).toBe(state)
    expect(state.player.francs).toBe(30_000_000)

    const custom = applyPurchaseRocket(state, explorer, mission, { target, allowUnfit: true })
    expect(custom.player.francs).toBeLessThan(state.player.francs)
    expect(custom.player.stagedRockets?.at(-1)?.rocketId).toBe(ROCKET_IDS.explorer)
  })
})


describe('release travel and location-client purchase gates', () => {
  const mission: Mission = { ...runtimeMission('rover', 'Moon rover'), client: 'test-client', targetId: 'moon' }
  it('rejects direct asteroid purchases before debiting or staging', () => {
    const state = { ...stateFor(mission), targetId: 'eros' }
    expect(rocketPurchaseRefusal(state, explorer, mission)).toContain('locked')
    expect(applyPurchaseRocket(state, explorer, mission)).toBe(state)
  })
  it('requires a scan and actual landing at the exact client location', () => {
    const state = stateFor(mission)
    const ready = { ...state, player: { ...state.player, firstOutpostPlacedAt: 1, chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } }, landedSites: { mars: { landedAt: 1, zone: 'prime' } } } } as TestState
    expect(rocketPurchaseRefusal(ready, explorer, mission)).toContain('Land at this exact')
    expect(applyPurchaseRocket(ready, explorer, mission)).toBe(ready)
    const landed = { ...ready, player: { ...ready.player, landedSites: { moon: { landedAt: 1, zone: 'prime' } }, chartedBodies: {} } } as TestState
    expect(rocketPurchaseRefusal(landed, explorer, mission)).toContain('Scan this exact')
    expect(applyPurchaseRocket(landed, explorer, mission)).toBe(landed)
    const eligible = { ...landed, player: { ...landed.player, chartedBodies: ready.player.chartedBodies } }
    expect(rocketPurchaseRefusal(eligible, explorer, mission)).toBeNull()
    expect(applyPurchaseRocket(eligible, explorer, mission).player.francs).toBeLessThan(eligible.player.francs)
  })
})
