import { describe, it, expect } from 'vitest'
import { DEFAULT_STATE, normalizeAndRepair } from './game-state'
import type { GameState } from './game-types'
import { applyReturnArrived } from './systems/MiningSystem'
import { applyDeliveryArrived } from './systems/DeliverySystem'
import { applyHomeSplit } from './systems/HomeDeliverySystem'
import { pauseOutOfReleaseRoute } from './release-route-recovery'

function legacy(): GameState {
  return { ...structuredClone(DEFAULT_STATE), screen: 'flight', missionId: 'legacy-eros', targetId: 'eros', lastCargo: { iron: 3 }, player: { ...structuredClone(DEFAULT_STATE.player), francs: 123456, stash: { iron: 5 }, placed: ['launchpad'], explorationUnlocked: true, firstOutpostPlacedAt: 10, activeMission: { id: 'legacy-eros', label: 'Eros trip' }, missionRunId: 'eros-in-flight', missionPhase: 'transit', transitStartedAt: 1000, returningToEarth: true, debriefPending: true } }
}

describe('legacy locked travel recovery', () => {
  it('parks an in-progress locked route and keeps cargo, money and prior progress', () => {
    const state = legacy()
    const parked = pauseOutOfReleaseRoute(state)
    expect(parked.screen).toBe('hub')
    expect(parked.missionId).toBeNull()
    expect(parked.player.activeMission).toBeNull()
    expect(parked.player.francs).toBe(state.player.francs)
    expect(parked.player.stash).toEqual(state.player.stash)
    expect(parked.player.pausedMissionRuns).toContainEqual(expect.objectContaining({ key: 'eros-in-flight', targetId: 'eros', lastCargo: { iron: 3 } }))
    const reloaded = normalizeAndRepair(state)
    expect(reloaded.screen).toBe('hub')
    expect(reloaded.player.pausedMissionRuns).toContainEqual(expect.objectContaining({ targetId: 'eros' }))
  })
  it('refuses direct return/debrief payout and forbidden delivery destinations', () => {
    const state = legacy()
    expect(applyReturnArrived(state)).toBe(state)
    expect(applyHomeSplit(state, { iron: { client: 0, silo: 0, market: 3 } }, { iron: 3 }, { payout: 100, affinity: 2 }).state).toBe(state)
    const delivery = { ...state, targetId: 'moon', deliveryTargetId: 'europa', player: { ...state.player, headingToDelivery: true } }
    expect(applyDeliveryArrived(delivery)).toBe(delivery)
    const inner = { ...state, targetId: 'moon', player: { ...state.player } }
    expect(applyReturnArrived(inner).screen).toBe('debrief')
  })
})
