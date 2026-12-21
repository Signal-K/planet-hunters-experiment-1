import { describe, expect, it } from 'vitest'
import type { GameState } from '@/lib/game-types'
import { MISSIONS } from '@/lib/data'
import {
  applyGainResearchXP,
  applyAbandonMission,
  applyUnlockBlueprint,
} from './ProgressionSystem'

type GameStateOverrides = Omit<Partial<GameState>, 'player'> & {
  player?: Partial<GameState['player']>
}

function makeState(overrides: GameStateOverrides = {}): GameState {
  const base: GameState = {
    screen: 'hub',
    player: {
      francs: 1_000,
      activeMission: null,
      missionCount: 1,
      pendingLaunch: false,
      placed: [],
      placementPlots: {},
      controlBuilt: false,
      missionsDone: 0,
      explorationUnlocked: false,
      clientMissions: {},
      clientStreaks: {},
      clientCooldowns: {},
      researchAnnotations: 0,
      loanDebt: 0,
      loanOffered: false,
      seen_planets: [],
      roverDeployments: [],
      clientTerritories: {},
      researchXP: 0,
      unlockedBlueprints: [],
    },
    missionId: null,
    targetId: null,
    rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
    lastCargo: null,
    tutorial: false,
    doneSteps: {},
    popup: null,
    menuOpen: false,
  }

  return {
    ...base,
    ...overrides,
    player: {
      ...base.player,
      ...overrides.player,
    },
  }
}

describe('research progression', () => {
  it('adds floored positive Research XP and ignores invalid gains', () => {
    const gained = applyGainResearchXP(makeState(), 12.8)
    expect(gained.player.researchXP).toBe(12)

    const unchanged = applyGainResearchXP(gained, -4)
    expect(unchanged).toBe(gained)
  })

  it('unlocks a blueprint by spending Francs, Research XP, and materials once', () => {
    const state = makeState({
      player: {
        francs: 500,
        researchXP: 50,
        stash: { copper: 4, iron: 2 },
      },
    })
    const unlocked = applyUnlockBlueprint(state, 'garage', 125, 20, { copper: 3 })

    expect(unlocked.player.unlockedBlueprints).toEqual(['garage'])
    expect(unlocked.player.francs).toBe(375)
    expect(unlocked.player.researchXP).toBe(30)
    expect(unlocked.player.stash?.copper).toBe(1)

    const duplicate = applyUnlockBlueprint(unlocked, 'garage', 125, 20, { copper: 1 })
    expect(duplicate).toBe(unlocked)
  })

  it('does not unlock a blueprint when any cost is unaffordable', () => {
    const state = makeState({ player: { francs: 10, researchXP: 10, stash: { copper: 1 } } })

    expect(applyUnlockBlueprint(state, 'garage', 11)).toBe(state)
    expect(applyUnlockBlueprint(state, 'garage', 0, 11)).toBe(state)
    expect(applyUnlockBlueprint(state, 'garage', 0, 0, { copper: 2 })).toBe(state)
  })

  it('clears paused mining, rover, and delivery state when abandoning an active mission', () => {
    const state = makeState({
      screen: 'mining',
      missionId: 'generated-s1-starter-bulk-1',
      targetId: 'eros',
      player: {
        activeMission: { id: 'generated-s1-starter-bulk-1', label: 'Iron starter order -> Eros' },
        miningCargoInProgress: { iron: 2 },
        deliveryUnloadStartedAt: 234567,
        arrivalAt: Date.now() + 60_000,
        headingToDelivery: true,
        debriefPending: true,
        returningToEarth: true,
      },
      deliveredCargo: { iron: 2 },
    })

    const next = applyAbandonMission(state, MISSIONS)

    expect(next.screen).toBe('hub')
    expect(next.player.activeMission).toBeNull()
    expect(next.player.miningCargoInProgress).toBeUndefined()
    expect(next.player.deliveryUnloadStartedAt).toBeUndefined()
    expect(next.player.arrivalAt).toBeNull()
    expect(next.player.headingToDelivery).toBe(false)
    expect(next.player.debriefPending).toBe(false)
    expect(next.player.returningToEarth).toBe(false)
    expect(next.deliveredCargo).toBeNull()
  })

  it('abandons a Mars outpost-kit run and keeps its site delivery receipt', () => {
    const receipt = { targetId: 'mars', cargo: { aluminium: 4, nickel: 2, silicon: 4 }, at: 123, zone: 'east' as const }
    const landedSites = { mars: { landedAt: 100, zone: 'east' as const } }
    const state = makeState({
      screen: 'flight',
      missionId: 'self-plan-mars-kit',
      targetId: 'mars',
      deliveryTargetId: 'mars',
      player: {
        francs: 500,
        activeMission: { id: 'self-plan-mars-kit', label: 'Mars outpost kit' },
        missionRunId: 'mars-delivery-fixture',
        missionPhase: 'transit',
        returningToEarth: true,
        debriefPending: true,
        homeDeliveryPending: true,
        homeSettlement: { payout: 0, affinity: 0, consumed: {}, siloed: {}, left: {} },
        cargoSettledOffworld: false,
        missionRocketSource: 'fabricated',
        activeVehicle: { rocketId: 'prospector' } as unknown as NonNullable<GameState['player']['activeVehicle']>,
        deliveryReceipts: { 'mars-delivery-fixture': receipt },
        landedSites,
      },
    })

    const next = applyAbandonMission(state, MISSIONS)

    expect(next.screen).toBe('hub')
    expect(next.player.francs).toBe(500)
    expect(next.player.activeMission).toBeNull()
    expect(next.player.missionRunId).toBeUndefined()
    expect(next.player.homeDeliveryPending).toBe(false)
    expect(next.player.homeSettlement).toBeUndefined()
    expect(next.player.cargoSettledOffworld).toBe(false)
    expect(next.player.missionRocketSource).toBeUndefined()
    expect(next.player.activeVehicle).toBeUndefined()
    expect(next.player.deliveryReceipts).toEqual({ 'mars-delivery-fixture': receipt })
    expect(next.player.landedSites).toEqual(landedSites)
    expect(next.deliveryTargetId).toBeNull()
    expect(next.lastCargo).toBeNull()
  })

  it('charges the abort penalty normally, but waives it when a broken run is discarded', () => {
    const mission = MISSIONS[0]
    const state = makeState({
      screen: 'mining',
      missionId: mission.id,
      targetId: 'eros',
      player: { francs: 1_000_000_000, activeMission: { id: mission.id, label: 'Run -> Eros' } },
    })

    expect(applyAbandonMission(state, MISSIONS).player.francs).toBe(1_000_000_000 - Math.round(mission.payout.francs * 0.1))
    const discarded = applyAbandonMission(state, MISSIONS, { waivePenalty: true })
    expect(discarded.player.francs).toBe(1_000_000_000)
    expect(discarded.player.activeMission).toBeNull()
    expect(discarded.missionId).toBeNull()
    expect(discarded.screen).toBe('hub')
  })
})
