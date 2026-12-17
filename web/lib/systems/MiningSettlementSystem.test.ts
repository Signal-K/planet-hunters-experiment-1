import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, mergeRemoteState, normalizeAndRepair } from '@/lib/game-state'
import type { GameState, Player, StagedRocket } from '@/lib/game-types'
import {
  dispatchRoverToOutpost,
  eligibleOutpostRovers,
  SETTLEMENT_BUILDING_SUPPLIES,
  SETTLEMENT_CYCLE_MS,
  SETTLEMENT_MAX_CATCHUP_CYCLES,
  SETTLEMENT_RAW_OUTPUT,
  settleMiningSettlements,
} from './MiningSettlementSystem'

const SITE = 'solar:moon:prime'

function staged(id: string, patch: Partial<StagedRocket> = {}): StagedRocket {
  return {
    id, rocketId: 'sr1', rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'cargo-module-t1' },
    location: 'launchpad', source: 'company', missionId: 'self-plan-moon-rover', targetId: 'moon',
    payload: { type: 'rover', name: 'TakeOn surface rover', cargoCost: 0 },
    ...patch,
  }
}

function readyState(): GameState {
  const base = normalizeAndRepair(DEFAULT_STATE)
  return {
    ...base,
    player: {
      ...base.player,
      landedSites: { moon: { landedAt: 500, zone: 'prime' } },
      outposts: { [SITE]: { targetId: 'moon', zone: 'prime', builtAt: 500 } },
      stagedRockets: [staged('loaded-moon-rover')],
      selectedStagedRocketId: 'loaded-moon-rover',
    },
  }
}

function dispatched(now = 100): GameState {
  const start = readyState()
  return { ...start, player: dispatchRoverToOutpost(start.player, 'loaded-moon-rover', now)! }
}

describe('mining settlements from outpost rovers', () => {
  it('stations a loaded rover at a built outpost once and clears it from the pad', () => {
    const start = readyState()
    expect(dispatchRoverToOutpost(start.player, 'missing', 100)).toBeNull()
    expect(dispatchRoverToOutpost({ ...start.player, outposts: {} }, 'loaded-moon-rover', 100)).toBeNull()
    const noDrill = { ...start.player, stagedRockets: [staged('loaded-moon-rover', { rocket: { ...DEFAULT_STATE.rocket, drill: 'hand-drill' } })] }
    expect(eligibleOutpostRovers(noDrill, 'moon')).toEqual([])
    expect(dispatchRoverToOutpost(noDrill, 'loaded-moon-rover', 100)).toBeNull()
    const onMission = { ...start.player, activeMission: { id: 'run-1' } as unknown as Player['activeMission'] }
    expect(dispatchRoverToOutpost(onMission, 'loaded-moon-rover', 100)).toBeNull()
    const launched = dispatchRoverToOutpost(start.player, 'loaded-moon-rover', 100)!
    expect(launched.stagedRockets).toEqual([])
    expect(launched.selectedStagedRocketId).toBeUndefined()
    expect(launched.miningSettlements?.[SITE]).toEqual({
      siteId: SITE, targetId: 'moon', zone: 'prime', roverId: 'loaded-moon-rover',
      establishedAt: 100, lastCycleAt: 100, cycles: 0, rawOutput: { ...SETTLEMENT_RAW_OUTPUT },
    })
    expect(dispatchRoverToOutpost(launched, 'loaded-moon-rover', 101)).toBeNull()
    expect(dispatchRoverToOutpost({ ...launched, stagedRockets: [staged('loaded-moon-rover-2')] }, 'loaded-moon-rover-2', 101)).toBeNull()
  })

  it('stations a rover at an outpost on another body', () => {
    const start = readyState()
    const marsVehicle = staged('loaded-mars-rover', { targetId: 'mars', missionId: 'self-plan-mars-rover' })
    const player = {
      ...start.player,
      landedSites: { ...start.player.landedSites, mars: { landedAt: 600, zone: 'east' as const } },
      outposts: { ...start.player.outposts, 'solar:mars:east': { targetId: 'mars', zone: 'east' as const, builtAt: 600 } },
      stagedRockets: [marsVehicle],
      selectedStagedRocketId: marsVehicle.id,
    }
    expect(eligibleOutpostRovers(player, 'mars').map(vehicle => vehicle.id)).toEqual([marsVehicle.id])
    expect(eligibleOutpostRovers(player, 'moon')).toEqual([])
    const launched = dispatchRoverToOutpost(player, marsVehicle.id, 200)!
    expect(launched.miningSettlements?.['solar:mars:east']).toMatchObject({ targetId: 'mars', zone: 'east', roverId: marsVehicle.id })
    expect(launched.miningSettlements?.[SITE]).toBeUndefined()
  })

  it('auto-converts each hourly cycle into building supplies once through ledger grants', () => {
    const active = dispatched(100)
    expect(SETTLEMENT_BUILDING_SUPPLIES).toEqual({ aluminium: 1, silicon: 1, nickel: 1 })
    expect(settleMiningSettlements(active, 100 + SETTLEMENT_CYCLE_MS - 1)).toBe(active)
    const settled = settleMiningSettlements(active, 100 + SETTLEMENT_CYCLE_MS)
    expect(settled.player.stash).toMatchObject({ aluminium: 1, silicon: 1, nickel: 1 })
    expect(settled.player.miningSettlements?.[SITE]).toMatchObject({ cycles: 1, lastCycleAt: 100 + SETTLEMENT_CYCLE_MS })
    expect(settled.syncLedger?.grants?.[`settlement:${SITE}:1`]).toEqual({ 'stash.aluminium': 1, 'stash.silicon': 1, 'stash.nickel': 1 })
    expect(settleMiningSettlements(settled, 100 + SETTLEMENT_CYCLE_MS)).toBe(settled)
    const later = settleMiningSettlements(settled, 100 + 3 * SETTLEMENT_CYCLE_MS + 5)
    expect(later.player.stash).toMatchObject({ aluminium: 3, silicon: 3, nickel: 3 })
    expect(later.player.miningSettlements?.[SITE]).toMatchObject({ cycles: 3 })
    expect(later.syncLedger?.grants?.[`settlement:${SITE}:2`]).toBeDefined()
    expect(later.syncLedger?.grants?.[`settlement:${SITE}:3`]).toBeDefined()
  })

  it('merges concurrent production from two devices without double-crediting', () => {
    const active = dispatched(100)
    const sameLeft = settleMiningSettlements(active, 100 + SETTLEMENT_CYCLE_MS)
    const sameRight = settleMiningSettlements(active, 100 + SETTLEMENT_CYCLE_MS)
    const mergedSame = mergeRemoteState(sameLeft, sameRight)
    expect(mergedSame.player.stash).toMatchObject({ aluminium: 1, silicon: 1, nickel: 1 })
    expect(mergedSame.player.miningSettlements?.[SITE]).toMatchObject({ cycles: 1 })

    const oneCycle = settleMiningSettlements(active, 100 + SETTLEMENT_CYCLE_MS)
    const twoCycles = settleMiningSettlements(active, 100 + 2 * SETTLEMENT_CYCLE_MS)
    for (const merged of [mergeRemoteState(oneCycle, twoCycles), mergeRemoteState(twoCycles, oneCycle)]) {
      expect(merged.player.stash).toMatchObject({ aluminium: 2, silicon: 2, nickel: 2 })
      expect(merged.player.miningSettlements?.[SITE]).toMatchObject({ cycles: 2, lastCycleAt: 100 + 2 * SETTLEMENT_CYCLE_MS })
    }
  })

  it('keeps future production after a capped offline device merges with a further-ahead device', () => {
    const active = dispatched(100)
    // One device paid 50 hourly cycles; a second device was offline for 100 h and dropped cycles past its 24-cycle cap.
    let farAhead = active
    for (let hour = 1; hour <= 50; hour++) farAhead = settleMiningSettlements(farAhead, 100 + hour * SETTLEMENT_CYCLE_MS)
    const cappedOffline = settleMiningSettlements(active, 100 + 100 * SETTLEMENT_CYCLE_MS)
    expect(farAhead.player.miningSettlements?.[SITE]).toMatchObject({ cycles: 50, lastCycleAt: 100 + 50 * SETTLEMENT_CYCLE_MS })
    expect(cappedOffline.player.miningSettlements?.[SITE]).toMatchObject({ cycles: SETTLEMENT_MAX_CATCHUP_CYCLES, lastCycleAt: 100 + 100 * SETTLEMENT_CYCLE_MS })
    for (const merged of [mergeRemoteState(cappedOffline, farAhead), mergeRemoteState(farAhead, cappedOffline)]) {
      expect(merged.player.miningSettlements?.[SITE]).toMatchObject({ cycles: 50, lastCycleAt: 100 + 100 * SETTLEMENT_CYCLE_MS })
      expect(merged.player.stash).toMatchObject({ aluminium: 50, silicon: 50, nickel: 50 })
      const next = settleMiningSettlements(merged, 100 + 101 * SETTLEMENT_CYCLE_MS)
      expect(next.player.miningSettlements?.[SITE]).toMatchObject({ cycles: 51, lastCycleAt: 100 + 101 * SETTLEMENT_CYCLE_MS })
      expect(next.player.stash).toMatchObject({ aluminium: 51, silicon: 51, nickel: 51 })
      expect(next.syncLedger?.grants?.[`settlement:${SITE}:51`]).toBeDefined()
    }
  })

  it('caps catch-up production after a long absence', () => {
    const active = dispatched(100)
    const now = 100 + (SETTLEMENT_MAX_CATCHUP_CYCLES + 4) * SETTLEMENT_CYCLE_MS + 30_000
    const settled = settleMiningSettlements(active, now)
    expect(settled.player.miningSettlements?.[SITE]).toMatchObject({ cycles: SETTLEMENT_MAX_CATCHUP_CYCLES, lastCycleAt: now - 30_000 })
    expect(settled.player.stash).toMatchObject({ aluminium: SETTLEMENT_MAX_CATCHUP_CYCLES, silicon: SETTLEMENT_MAX_CATCHUP_CYCLES, nickel: SETTLEMENT_MAX_CATCHUP_CYCLES })
    expect(settleMiningSettlements(settled, now)).toBe(settled)
  })

  it('backfills the Moon outpost for saves that only recorded firstOutpostPlacedAt', () => {
    const legacy = normalizeAndRepair({
      ...DEFAULT_STATE,
      player: { ...DEFAULT_STATE.player, landedSites: { moon: { landedAt: 1, zone: 'east' } }, firstOutpostPlacedAt: 9 },
    })
    expect(legacy.player.outposts).toEqual({ 'solar:moon:east': { targetId: 'moon', zone: 'east', builtAt: 9 } })
    const noOutpost = normalizeAndRepair({ ...DEFAULT_STATE, player: { ...DEFAULT_STATE.player, landedSites: { moon: { landedAt: 1, zone: 'prime' } } } })
    expect(noOutpost.player.outposts).toEqual({})
  })
})
