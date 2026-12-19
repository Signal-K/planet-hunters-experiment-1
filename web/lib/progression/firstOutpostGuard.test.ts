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
  it('checks reachable outpost routes, the 26.068M first-outpost cost and the 10.232M safety margin', () => {
    const player = structuredClone(DEFAULT_STATE.player)
    const routes = firstOutpostRoutes(player)
    // Fresh Explorer reach (orbit 5) covers 12 supported outpost bodies after Venus.
    expect(routes).toHaveLength(12)
    expect(Math.min(...routes.map(route => route.cost))).toBe(26_068_000)
    expect(routes.find(route => route.targetId === 'moon')).toMatchObject({ cost: 26_068_000, nextStep: 'scan', moduleCost: 5_500_000, partsFee: 568_000, uncovered: { parts: 1 } })
    expect(remainingOnboardingIncome(0)).toBe(27_300_000)
    expect(remainingOnboardingIncome(1)).toBe(13_650_000)
    expect(remainingOnboardingIncome(2)).toBe(0)

    const budget = checkFirstOutpostPurchase({ player, cost: 0 })
    expect(budget).toMatchObject({
      active: true,
      remainingBefore: 26_068_000,
      futureIncome: 27_300_000,
      shortfallBefore: -10_232_000,
      headroom: 10_232_000,
      refusal: null,
    })
  })

  it('keeps Moon affordable after a Mars scan and flyby detour, then blocks optional spending that would strand it', () => {
    // Fresh account: start 9M, Mars scan and flyby bank the two onboarding floors (27.3M), leaving 28.3M.
    const afterMarsDetour: GameState = {
      ...freshState(28_300_000),
      targetId: 'moon',
      missionId: scanMission.id,
      player: {
        ...structuredClone(DEFAULT_STATE.player),
        francs: 28_300_000,
        missionsDone: 2,
        completedMissions: [
          { id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 1 },
          { id: 'scan-mars', title: 'Mars scan', targetId: 'mars', completedAt: 2 },
        ],
      },
    }
    const routes = firstOutpostRoutes(afterMarsDetour.player)
    expect(routes.find(route => route.targetId === 'moon')).toMatchObject({ cost: 26_068_000, nextStep: 'scan' })
    // The Mars flyby is already paid, so the guard also sees the cheaper Mars finish route.
    expect(routes.find(route => route.targetId === 'mars')).toMatchObject({ cost: 22_068_000, uncovered: { flyby: 0, parts: 1 } })
    expect(checkFirstOutpostPurchase({ player: afterMarsDetour.player, cost: 0 }).headroom).toBe(6_232_000)

    // Pay the Moon route one rocket at a time: scan, flyby, orbiter, lander, then the kit rocket.
    let state = withPurchaseState(afterMarsDetour, scanMission, 'moon')
    expect(rocketPurchaseRefusal(state, explorer, scanMission)).toBeNull()
    state = applyPurchaseRocket(state, explorer, scanMission)
    expect(state.player.francs).toBe(24_300_000)
    state = {
      ...withPurchaseState(state, flybyMission, 'moon'),
      player: { ...state.player, missionsDone: 2, chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } }, stagedRockets: [] },
    }
    expect(rocketPurchaseRefusal(state, explorer, flybyMission)).toBeNull()
    state = applyPurchaseRocket(state, explorer, flybyMission)
    expect(state.player.francs).toBe(20_300_000)
    state = {
      ...withPurchaseState(state, orbiterMission, 'moon'),
      player: { ...state.player, completedMissions: [...(state.player.completedMissions ?? []), { id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: 3 }], stagedRockets: [] },
    }
    expect(rocketPurchaseRefusal(state, explorer, orbiterMission)).toBeNull()
    state = applyPurchaseRocket(state, explorer, orbiterMission)
    expect(state.player.francs).toBe(16_300_000)
    state = {
      ...state,
      player: { ...state.player, completedMissions: [...(state.player.completedMissions ?? []), { id: 'orbiter-moon', title: 'Moon orbital insertion', targetId: 'moon', completedAt: 4 }], stagedRockets: [] },
    }
    const moduleFit = applyConfirmShipCustomizerBuild(state, { lander: 'lander-module-t1' }, {})
    expect(moduleFit.ok).toBe(true)
    state = moduleFit.state
    expect(state.player.francs).toBe(10_800_000)
    state = withPurchaseState(state, landerMission, 'moon')
    expect(rocketPurchaseRefusal(state, explorer, landerMission)).toBeNull()
    state = applyPurchaseRocket(state, explorer, landerMission)
    expect(state.player.francs).toBe(6_800_000)
    state = {
      ...state,
      player: { ...state.player, missionsDone: 3, landedSites: { moon: { landedAt: 10, zone: 'prime' } }, stagedRockets: [] },
    }
    const kit = mission({
      id: 'self-plan-outpost-kit-moon',
      payload: undefined,
      deliveryTargetId: 'moon',
      customPlan: { id: 'self-plan-outpost-kit-moon', targetId: 'moon', work: 'deliver', mineral: 'aluminium', amount: 4, createdAt: 0, zone: 'prime', outpostKit: true },
      requires: { minerals: { aluminium: 4, silicon: 4, nickel: 2 }, cargo_min: 3, drill_tier: 1, max_orbit: 5 },
    })
    state = withPurchaseState(state, kit, 'moon')
    expect(rocketPurchaseRefusal(state, explorer, kit)).toBeNull()
    state = applyPurchaseRocket(state, explorer, kit)
    expect(state.player.francs).toBe(2_800_000)
    // Launching the kit rocket charges the 568k marketplace fee, leaving 2.232M.
    expect(state.player.francs - 568_000).toBe(2_232_000)
  })

  it('blocks an extra scan and a Prospector upgrade once the safety margin is gone', () => {
    const afterFlyby: GameState = {
      ...freshState(20_000_000),
      targetId: 'moon',
      missionId: orbiterMission.id,
      player: {
        ...structuredClone(DEFAULT_STATE.player),
        francs: 20_000_000,
        missionsDone: 2,
        chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } },
        completedMissions: [{ id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: 1 }],
      },
    }
    const venusScan = withPurchaseState(afterFlyby, scanMission, 'venus')
    expect(rocketPurchaseRefusal(venusScan, explorer, scanMission)).toContain('first outpost')

    const orbiter = withPurchaseState(afterFlyby, orbiterMission, 'moon')
    expect(rocketPurchaseRefusal(orbiter, explorer, orbiterMission)).toBeNull()

    const afterScan: GameState = {
      ...freshState(18_650_000),
      missionId: flybyMission.id,
      targetId: 'moon',
      player: {
        ...structuredClone(DEFAULT_STATE.player),
        francs: 18_650_000,
        missionsDone: 2,
        chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } },
        completedMissions: [{ id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 1 }],
      },
    }
    const prospector = ROCKET_MODELS.find(model => model.id === ROCKET_IDS.prospector)!
    const refusal = rocketPurchaseRefusal(withPurchaseState(afterScan, flybyMission, 'moon'), prospector, flybyMission)
    expect(refusal).toContain('first outpost')
    expect(applyPurchaseRocket(withPurchaseState(afterScan, flybyMission, 'moon'), prospector, flybyMission).player.francs).toBe(18_650_000)
  })

  it('allows a cheap optional part inside the margin and blocks an expensive optional fit', () => {
    const afterMarsDetour: GameState = {
      ...freshState(28_300_000),
      player: {
        ...structuredClone(DEFAULT_STATE.player),
        francs: 28_300_000,
        missionsDone: 2,
        completedMissions: [
          { id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 1 },
          { id: 'scan-mars', title: 'Mars scan', targetId: 'mars', completedAt: 2 },
        ],
      },
    }
    const engine = applyConfirmShipCustomizerBuild(afterMarsDetour, { engine: 'ion-thruster-t1' }, {})
    expect(engine.ok).toBe(true)
    expect(engine.state.player.francs).toBe(26_100_000)

    const expensiveNext = { booster: 'focused-laser-t2' }
    const expensive = applyConfirmShipCustomizerBuild(afterMarsDetour, expensiveNext, {})
    expect(expensive.ok).toBe(false)
    expect(expensive.state.player.francs).toBe(28_300_000)
    const check = shipCustomizerBuildCheck(afterMarsDetour.player, expensiveNext)
    expect(check.ok).toBe(false)
    expect(check.reason).toContain('first outpost')
  })

  it('blocks removing the lander module when the refit would strand the run', () => {
    const state: GameState = {
      ...freshState(14_000_000),
      player: {
        ...structuredClone(DEFAULT_STATE.player),
        francs: 14_000_000,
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

  it('lets a clean route buy all 5 rockets and the lander module, leaving 10.232M after the marketplace fee', () => {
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
    // One outpost-kit flight carries aluminium, silicon and nickel together.
    const kit = mission({
      id: 'self-plan-outpost-kit-moon',
      payload: undefined,
      deliveryTargetId: 'moon',
      customPlan: { id: 'self-plan-outpost-kit-moon', targetId: 'moon', work: 'deliver', mineral: 'aluminium', amount: 4, createdAt: 0, zone: 'prime', outpostKit: true },
      requires: { minerals: { aluminium: 4, silicon: 4, nickel: 2 }, cargo_min: 3, drill_tier: 1, max_orbit: 5 },
    })
    state = withPurchaseState(state, kit, 'moon')
    state = applyPurchaseRocket(state, explorer, kit)
    expect(state.player.francs).toBe(10_800_000)
    state = {
      ...state,
      player: {
        ...state.player,
        deliveryReceipts: {
          ...(state.player.deliveryReceipts ?? {}),
          [kit.id]: { targetId: 'moon', zone: 'prime', at: 20, cargo: { aluminium: 4, silicon: 4, nickel: 2 } },
        },
        stagedRockets: [],
      },
    }
    // All construction parts are delivered, so the habitat itself costs no more Francs.
    expect(firstOutpostRoutes(state.player).find(route => route.targetId === 'moon')?.cost).toBe(0)
    // Launching the kit rocket charges the 5% marketplace fee (568k), leaving the 10.232M margin.
    expect(state.player.francs - 568_000).toBe(10_232_000)
  })

  it('credits paid staged rockets and blocks a second route scan that would strand a fresh account', () => {
    const fresh = freshState()
    const moonBuilt = applyPurchaseRocket(fresh, explorer, scanMission)
    expect(moonBuilt.player.francs).toBe(5_000_000)
    expect(moonBuilt.player.stagedRockets).toHaveLength(1)
    const moonRoute = firstOutpostRoutes(moonBuilt.player).find(route => route.targetId === 'moon')
    expect(moonRoute).toMatchObject({
      cost: 22_068_000,
      uncovered: { scan: 0, flyby: 1, orbiter: 1, lander: 1, parts: 1 },
    })

    // With the Moon rocket paid for, a cheap optional engine still fits the 10.232M margin.
    const engine = applyConfirmShipCustomizerBuild(moonBuilt, { engine: 'ion-thruster-t1' }, {})
    expect(engine.ok).toBe(true)
    expect(engine.state.player.francs).toBe(2_800_000)

    // After that optional engine the account cannot afford another 4M rocket for Mars.
    const mars = withPurchaseState(engine.state, scanMission, 'mars')
    const refusal = rocketPurchaseRefusal(mars, explorer, scanMission)
    expect(refusal).toBeTruthy()
    expect(applyPurchaseRocket(mars, explorer, scanMission)).toBe(mars)
    expect(mars.player.francs).toBe(2_800_000)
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
      cost: 71_068_000,
    })

    const rangedRoutes = firstOutpostRoutes({ ...DEFAULT_STATE.player, shipCustomizerParts: { engine: 'ion-thruster-t1' } })
    expect(rangedRoutes.find(route => route.targetId === 'europa')).toMatchObject({
      unitRocketCost: 4_000_000,
      cost: 26_068_000,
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
