import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, mergeRemoteState, normalizeAndRepair } from '@/lib/game-state'
import type { GameState } from '@/lib/game-types'
import { ROVER_DISPATCH_DURATION_MS, ROVER_DISPATCH_STARTER_CARGO, mergeRoverDispatchJobs, settleRoverDispatch } from './RoverDispatchSystem'

const legacyJob = {
  id: 'rover-moon-500-1', targetId: 'moon', zone: 'prime' as const, roverId: 'old-rover', startedAt: 100,
  dueAt: 100 + ROVER_DISPATCH_DURATION_MS, cargo: { ...ROVER_DISPATCH_STARTER_CARGO }, status: 'active' as const,
}

function legacyActiveState(): GameState {
  const base = normalizeAndRepair(DEFAULT_STATE)
  return { ...base, player: { ...base.player, roverDispatchJobs: { [legacyJob.id]: legacyJob } } }
}

describe('legacy rover dispatch jobs', () => {
  it('settles an in-flight job once into the Surface Silo', () => {
    const active = legacyActiveState()
    expect(settleRoverDispatch(active, legacyJob.dueAt - 1)).toBe(active)
    const returned = settleRoverDispatch(active, legacyJob.dueAt)
    expect(returned.player.roverDispatchJobs?.[legacyJob.id]?.status).toBe('returned')
    expect(returned.player.stash).toMatchObject({ aluminium: 2, silicon: 2, nickel: 1 })
    const replay = settleRoverDispatch(returned, legacyJob.dueAt + 1)
    expect(replay.player.stash).toEqual(returned.player.stash)
    const left = settleRoverDispatch(active, legacyJob.dueAt)
    const right = settleRoverDispatch(active, legacyJob.dueAt)
    const merged = mergeRemoteState(left, right)
    expect(merged.player.stash).toMatchObject({ aluminium: 2, silicon: 2, nickel: 1 })
  })

  it('keeps one overlapping job timeline across stale devices', () => {
    const second = { ...legacyJob, id: 'rover-moon-500-2', startedAt: 101, dueAt: 101 + ROVER_DISPATCH_DURATION_MS }
    const merged = mergeRoverDispatchJobs({ [legacyJob.id]: legacyJob }, { [second.id]: second })
    expect(Object.keys(merged)).toEqual([legacyJob.id])
  })
})
