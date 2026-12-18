import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE } from '@/lib/game-state'
import { ROCKET_IDS, ROCKET_MODELS, type Mission } from '@/lib/data'
import { applyConfirmShipCustomizerBuild, applyPurchaseRocket, rocketPurchaseRefusal, shipCustomizerBuildCheck } from '@/lib/systems/EconomySystem'
import type { GameState } from '@/lib/game-types'
import {
  checkFirstOutpostPurchase,
  firstOutpostPurchaseRefusal,
  firstOutpostRoutes,
  remainingOnboardingIncome,
} from './firstOutpostGuard'

const explorer = ROCKET_MODELS.find(model => model.id === ROCKET_IDS.explorer)!

function mission(overrides: Partial<Mission> & Pick<Mission, 'id'>): Mission {
  return {
    title: overrides.id,
    brief: 'Test mission',
    tag: 'PROGRAM',
    difficulty: 'L1',
    locked: false,
    sequence: 1,
    payload: { type: 'satellite', name: 'Satellite', cargoCost: 0 },
    requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 5 },
    payout: { francs: 0, affinity: 0 },
    ...overrides,
  }
}

const scanMission = mission({ id: 'story-planet-scan-satellite-launch', payload: { type: 'satellite', name: 'Planetary Survey Satellite', cargoCost: 0, instrumentId: 'planet-scan-satellite' } })
const flybyMission = mission({ id: 'flyby-moon', payload: { type: 'deep-space-survey', name: 'Flyby instruments', cargoCost: 0 } })
const orbiterMission = mission({ id: 'orbiter-moon', payload: { type: 'satellite', name: 'Orbital insertion probe', cargoCost: 0, instrumentId: 'body-orbiter' } })
const landerMission = mission({ id: 'lander-moon', payload: { type: 'deep-space-survey', name: 'Standalone lander', cargoCost: 0 }, requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 5, lander: true } })
const partsMission = (mineral: string, amount: number) => mission({
  id: `self-plan-parts-${mineral}`,
  payload: undefined,
  deliveryTargetId: 'moon',
  customPlan: { id: `self-plan-parts-${mineral}`, targetId: 'moon', work: 'deliver', mineral, amount, createdAt: 0, zone: 'prime' },
  requires: { minerals: { [mineral]: amount }, cargo_min: amount, drill_tier: 1, max_orbit: 5 },
})

function freshState(francs = 9_000_000): GameState {
  return {
    ...structuredClone(DEFAULT_STATE),
    screen: 'rocket-buy',
    missionId: scanMission.id,
    targetId: 'moon',
    player: { ...structuredClone(DEFAULT_STATE.player), francs, missionsDone: 0 },
  }
}

function withPurchaseState(state: GameState, m: Mission, targetId: string): GameState {
  return {
    ...state,
    screen: 'rocket-buy',
    missionId: m.id,
    targetId,
    deliveryTargetId: m.deliveryTargetId ?? (m.customPlan?.work === 'deliver' ? targetId : null),
  }
}

describe('pre-outpost spending safeguard', () => {
  it('checks reachable outpost routes, the 33.5M first-outpost cost and the 2.8M safety margin', () => {
    const player = structuredClone(DEFAULT_STATE.player)
    const routes = firstOutpostRoutes(player)
    // Fresh Explorer reach (orbit 5) covers 12 supported outpost bodies after Venus.
    expect(routes).toHaveLength(12)
    expect(Math.min(...routes.map(route => route.cost))).toBe(33_500_000)
    expect(routes.find(route => route.targetId === 'moon')).toMatchObject({ cost: 33_500_000, nextStep: 'scan', moduleCost: 5_500_000 })
    expect(remainingOnboardingIncome(0)).toBe(27_300_000)
    expect(remainingOnboardingIncome(1)).toBe(13_650_000)
    expect(remainingOnboardingIncome(2)).toBe(0)

    const budget = checkFirstOutpostPurchase({ player, cost: 0 })
    expect(budget).toMatchObject({
      active: true,
      remainingBefore: 33_500_000,
      futureIncome: 27_300_000,
      shortfallBefore: -2_800_000,
      headroom: 2_800_000,
      refusal: null,
    })
  })

  it('lets the paid Moon scan rocket through but blocks an optional Venus scan on a fresh account', () => {
    const fresh = freshState()
    expect(rocketPurchaseRefusal(fresh, explorer, scanMission)).toBeNull()
    const moonBuilt = applyPurchaseRocket(fresh, explorer, scanMission)
    expect(moonBuilt.player.francs).toBe(5_000_000)

    const venus = withPurchaseState(fresh, scanMission, 'venus')
    const refusal = rocketPurchaseRefusal(venus, explorer, scanMission)
    expect(refusal).toContain('short of finishing your first outpost')
    expect(refusal).toContain('₣')
    expect(applyPurchaseRocket(venus, explorer, scanMission)).toBe(venus)
    expect(venus.player.francs).toBe(9_000_000)

    // A nearer supported body is still a valid first route.
    const mars = withPurchaseState(fresh, scanMission, 'mars')
    expect(rocketPurchaseRefusal(mars, explorer, scanMission)).toBeNull()
  })

  it('blocks an extra scan and a Prospector upgrade once the safety margin is gone', () => {
    const afterFlyby: GameState = {
      ...freshState(28_300_000),
      targetId: 'moon',
      missionId: orbiterMission.id,
      player: {
        ...structuredClone(DEFAULT_STATE.player),
        francs: 28_300_000,
        missionsDone: 2,
        chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } },
        completedMissions: [{ id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: 1 }],
      },
    }
    const marsScan = withPurchaseState(afterFlyby, scanMission, 'mars')
    expect(rocketPurchaseRefusal(marsScan, explorer, scanMission)).toContain('first outpost')

    const orbiter = withPurchaseState(afterFlyby, orbiterMission, 'moon')
    expect(rocketPurchaseRefusal(orbiter, explorer, orbiterMission)).toBeNull()

    const afterScan: GameState = {
      ...freshState(18_650_000),
      missionId: flybyMission.id,
      targetId: 'moon',
      player: {
        ...structuredClone(DEFAULT_STATE.player),
        francs: 18_650_000,
        missionsDone: 1,
        chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } },
      },
    }
    const prospector = ROCKET_MODELS.find(model => model.id === ROCKET_IDS.prospector)!
    const refusal = rocketPurchaseRefusal(withPurchaseState(afterScan, flybyMission, 'moon'), prospector, flybyMission)
    expect(refusal).toContain('first outpost')
    expect(applyPurchaseRocket(withPurchaseState(afterScan, flybyMission, 'moon'), prospector, flybyMission).player.francs).toBe(18_650_000)
  })

  it('allows a cheap optional part inside the margin and blocks an expensive optional fit', () => {
    const fresh = freshState()
    const engine = applyConfirmShipCustomizerBuild(fresh, { engine: 'ion-thruster-t1' }, {})
    expect(engine.ok).toBe(true)
    expect(engine.state.player.francs).toBe(6_800_000)

    const afterFlyby: GameState = {
      ...freshState(28_300_000),
      player: {
        ...structuredClone(DEFAULT_STATE.player),
        francs: 28_300_000,
        missionsDone: 2,
        chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } },
        completedMissions: [{ id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: 1 }],
      },
    }
    const lander = applyConfirmShipCustomizerBuild(afterFlyby, { lander: 'lander-module-t1' }, {})
    expect(lander.ok).toBe(true)
    expect(lander.state.player.francs).toBe(22_800_000)
    expect(lander.state.player.shipCustomizerParts?.lander).toBe('lander-module-t1')

    const afterModule: GameState = {
      ...afterFlyby,
      player: { ...afterFlyby.player, francs: 22_800_000, shipCustomizerParts: { lander: 'lander-module-t1' } },
    }
    const expensiveNext = { lander: 'lander-module-t1', booster: 'focused-laser-t2' }
    const expensive = applyConfirmShipCustomizerBuild(afterModule, expensiveNext, { lander: 'lander-module-t1' })
    expect(expensive.ok).toBe(false)
    expect(expensive.state.player.francs).toBe(22_800_000)
    const check = shipCustomizerBuildCheck(afterModule.player, expensiveNext)
    expect(check.ok).toBe(false)
    expect(check.reason).toContain('first outpost')
  })

  it('blocks removing the lander module when the refit would strand the run', () => {
    const state: GameState = {
      ...freshState(22_800_000),
      player: {
        ...structuredClone(DEFAULT_STATE.player),
        francs: 22_800_000,
        missionsDone: 2,
        chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } },
        completedMissions: [{ id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: 1 }],
        shipCustomizerParts: { lander: 'lander-module-t1' },
      },
    }
    const refusal = firstOutpostPurchaseRefusal({ player: state.player, cost: 0, loadoutAfter: {} })
    expect(refusal).toContain('first outpost')
    // With surplus funds the removal stays allowed because the refit is still affordable.
    expect(firstOutpostPurchaseRefusal({ player: { ...state.player, francs: 60_000_000 }, cost: 0, loadoutAfter: {} })).toBeNull()
  })

  it('lets a clean route buy all 7 rockets and the lander module, leaving 2.8M', () => {
    let state = freshState()
    state = applyPurchaseRocket(state, explorer, scanMission)
    expect(state.player.francs).toBe(5_000_000)

    state = {
      ...withPurchaseState(state, flybyMission, 'moon'),
      player: { ...state.player, francs: 18_650_000, missionsDone: 1, chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } }, stagedRockets: [] },
    }
    state = applyPurchaseRocket(state, explorer, flybyMission)
    expect(state.player.francs).toBe(14_650_000)

    state = {
      ...withPurchaseState(state, orbiterMission, 'moon'),
      player: { ...state.player, francs: 28_300_000, missionsDone: 2, completedMissions: [{ id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: 1 }], stagedRockets: [] },
    }
    state = applyPurchaseRocket(state, explorer, orbiterMission)
    expect(state.player.francs).toBe(24_300_000)

    state = {
      ...state,
      player: { ...state.player, francs: 24_300_000, completedMissions: [...(state.player.completedMissions ?? []), { id: 'orbiter-moon', title: 'Moon orbital insertion', targetId: 'moon', completedAt: 2 }], stagedRockets: [] },
    }
    const moduleFit = applyConfirmShipCustomizerBuild(state, { lander: 'lander-module-t1' }, {})
    expect(moduleFit.ok).toBe(true)
    state = moduleFit.state
    expect(state.player.francs).toBe(18_800_000)

    state = { ...withPurchaseState(state, landerMission, 'moon'), player: { ...state.player, francs: 18_800_000 } }
    state = applyPurchaseRocket(state, explorer, landerMission)
    expect(state.player.francs).toBe(14_800_000)

    state = {
      ...state,
      player: { ...state.player, francs: 14_800_000, missionsDone: 3, landedSites: { moon: { landedAt: 10, zone: 'prime' } }, stagedRockets: [] },
    }
    const parts = [['aluminium', 4], ['silicon', 4], ['nickel', 2]] as const
    for (const [index, [mineral, amount]] of parts.entries()) {
      if (index === 2) {
        // Before the last shipment, an optional Mars scan would leave only 2.8M for the 4M delivery.
        const extra = withPurchaseState(state, scanMission, 'mars')
        expect(state.player.francs).toBe(6_800_000)
        expect(rocketPurchaseRefusal(extra, explorer, scanMission)).toContain('first outpost')
      }
      const m = partsMission(mineral, amount)
      state = withPurchaseState(state, m, 'moon')
      state = applyPurchaseRocket(state, explorer, m)
      state = {
        ...state,
        player: {
          ...state.player,
          deliveryReceipts: {
            ...(state.player.deliveryReceipts ?? {}),
            [m.id]: { targetId: 'moon', zone: 'prime', at: 20 + index, cargo: { [mineral]: amount } },
          },
          stagedRockets: [],
        },
      }
    }
    expect(state.player.francs).toBe(2_800_000)
    // All construction parts are delivered, so the habitat itself costs no more Francs.
    expect(firstOutpostRoutes(state.player).find(route => route.targetId === 'moon')?.cost).toBe(0)
  })

  it('credits paid staged rockets and blocks a second route scan that would strand a fresh account', () => {
    const fresh = freshState()
    const moonBuilt = applyPurchaseRocket(fresh, explorer, scanMission)
    expect(moonBuilt.player.francs).toBe(5_000_000)
    expect(moonBuilt.player.stagedRockets).toHaveLength(1)
    const moonRoute = firstOutpostRoutes(moonBuilt.player).find(route => route.targetId === 'moon')
    expect(moonRoute).toMatchObject({
      cost: 29_500_000,
      uncovered: { scan: 0, flyby: 1, orbiter: 1, lander: 1, parts: 3 },
    })

    // With the Moon rocket paid for, a cheap optional engine still fits the 2.8M margin.
    const engine = applyConfirmShipCustomizerBuild(moonBuilt, { engine: 'ion-thruster-t1' }, {})
    expect(engine.ok).toBe(true)
    expect(engine.state.player.francs).toBe(2_800_000)

    // Building a Mars scan rocket after the Moon one would leave 1.2M short.
    const mars = withPurchaseState(moonBuilt, scanMission, 'mars')
    const refusal = rocketPurchaseRefusal(mars, explorer, scanMission)
    expect(refusal).toContain('This choice would leave you ₣1.2M short of finishing your first outpost.')
    expect(refusal).toContain('You still need ₣29.5M for the remaining outpost steps.')
    expect(applyPurchaseRocket(mars, explorer, scanMission)).toBe(mars)
    expect(mars.player.francs).toBe(5_000_000)
    expect(mars.player.stagedRockets).toHaveLength(1)
    expect(mars.player.stagedRockets?.[0].targetId).toBe('moon')
  })

  it('prices outer routes with a Prospector or fitted range parts', () => {
    const base = firstOutpostRoutes(DEFAULT_STATE.player)
    expect(base.some(route => route.targetId === 'titan')).toBe(false)
    expect(base.some(route => route.targetId === 'europa')).toBe(false)

    const prospectorRoutes = firstOutpostRoutes({ ...DEFAULT_STATE.player, missionsDone: 1 })
    expect(prospectorRoutes.find(route => route.targetId === 'titan')).toMatchObject({
      unitRocketCost: 13_000_000,
      cost: 96_500_000,
    })

    const rangedRoutes = firstOutpostRoutes({ ...DEFAULT_STATE.player, shipCustomizerParts: { engine: 'ion-thruster-t1' } })
    expect(rangedRoutes.find(route => route.targetId === 'europa')).toMatchObject({
      unitRocketCost: 4_000_000,
      cost: 33_500_000,
    })
  })

  it('never refuses refunds or free changes that leave the shortfall unchanged', () => {
    const fresh = freshState()
    expect(firstOutpostPurchaseRefusal({ player: fresh.player, cost: -1_000_000 })).toBeNull()
    expect(firstOutpostPurchaseRefusal({ player: fresh.player, cost: 0, loadoutAfter: { engine: 'ion-thruster-t1' } })).toBeNull()
  })

  it('stops guarding once the first outpost is placed', () => {
    const afterOutpost: GameState = {
      ...freshState(4_000_000),
      player: { ...structuredClone(DEFAULT_STATE.player), francs: 4_000_000, missionsDone: 7, firstOutpostPlacedAt: 100 },
    }
    expect(checkFirstOutpostPurchase({ player: afterOutpost.player, cost: 4_000_000 }).active).toBe(false)
    expect(rocketPurchaseRefusal(withPurchaseState(afterOutpost, scanMission, 'venus'), explorer, scanMission)).toBeNull()
  })
})
