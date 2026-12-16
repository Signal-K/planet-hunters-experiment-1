import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, mergeRemoteState, normalizeAndRepair } from '@/lib/game-state'
import type { GameState } from '@/lib/game-types'
import { ROVER_DISPATCH_DURATION_MS, settleRoverDispatch, startRoverDispatch } from './RoverDispatchSystem'

function readyState(): GameState {
  const base = normalizeAndRepair(DEFAULT_STATE)
  return {
    ...base,
    player: {
      ...base.player,
      landedSites: { moon: { landedAt: 500, zone: 'prime' } },
      stagedRockets: [{
        id: 'loaded-moon-rover', rocketId: 'sr1', rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'cargo-module-t1' },
        location: 'launchpad', source: 'company', missionId: 'self-plan-moon-rover', targetId: 'moon',
        payload: { type: 'rover', name: 'TakeOn surface rover', cargoCost: 0 },
      }],
      selectedStagedRocketId: 'loaded-moon-rover',
    },
  }
}

describe('persisted rover dispatch', () => {
  it('requires a loaded rover, consumes it once, waits until due, and credits Earth stash once', () => {
    const start = readyState()
    expect(startRoverDispatch(start.player, 'missing', 100)).toBeNull()
    const launchedPlayer = startRoverDispatch(start.player, 'loaded-moon-rover', 100)!
    expect(launchedPlayer.stagedRockets).toEqual([])
    expect(startRoverDispatch(launchedPlayer, 'loaded-moon-rover', 101)).toBeNull()
    const active = { ...start, player: launchedPlayer }
    expect(settleRoverDispatch(active, 100 + ROVER_DISPATCH_DURATION_MS - 1)).toBe(active)
    const returned = settleRoverDispatch(active, 100 + ROVER_DISPATCH_DURATION_MS)
    expect(returned.player.roverDispatchJobs?.[Object.keys(launchedPlayer.roverDispatchJobs!)[0]]?.status).toBe('returned')
    expect(returned.player.stash).toMatchObject({ aluminium: 2, silicon: 2, nickel: 1 })
    const replay = settleRoverDispatch(returned, 100 + ROVER_DISPATCH_DURATION_MS + 1)
    expect(replay.player.stash).toEqual(returned.player.stash)
  })

  it('merges the same returned dispatch without double-crediting its cargo', () => {
    const start = readyState()
    const launchedPlayer = startRoverDispatch(start.player, 'loaded-moon-rover', 100)!
    const active = { ...start, player: launchedPlayer }
    const left = settleRoverDispatch(active, 100 + ROVER_DISPATCH_DURATION_MS)
    const right = settleRoverDispatch(active, 100 + ROVER_DISPATCH_DURATION_MS)
    const merged = mergeRemoteState(left, right)
    expect(merged.player.stash).toMatchObject({ aluminium: 2, silicon: 2, nickel: 1 })
  })

  it('resolves overlapping jobs from stale devices to one return and one keyed credit', () => {
    const start = readyState()
    const secondVehicle = { ...start.player.stagedRockets![0], id: 'loaded-moon-rover-2' }
    const a = startRoverDispatch(start.player, 'loaded-moon-rover', 100)!
    const prior = { id: 'rover-moon-500-previous', targetId: 'moon', zone: 'prime' as const, roverId: 'old-rover', startedAt: 1, dueAt: 50, cargo: { aluminium: 2 }, status: 'returned' as const }
    const b = startRoverDispatch({ ...start.player, stagedRockets: [secondVehicle], roverDispatchJobs: { [prior.id]: prior } }, 'loaded-moon-rover-2', 101)!
    const left = settleRoverDispatch({ ...start, player: a }, 100 + ROVER_DISPATCH_DURATION_MS)
    const right = settleRoverDispatch({ ...start, player: b }, 101 + ROVER_DISPATCH_DURATION_MS)
    const merged = mergeRemoteState(left, right)
    expect(Object.values(merged.player.roverDispatchJobs ?? {}).filter(job => job.status === 'returned' && job.roverId !== 'old-rover')).toHaveLength(1)
    expect(merged.player.stash).toMatchObject({ aluminium: 2, silicon: 2, nickel: 1 })
  })
})
