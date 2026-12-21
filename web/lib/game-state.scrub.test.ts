import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, mergeRemoteState, normalizeAndRepair } from './game-state'
import { applyAbandonMission } from './systems/ProgressionSystem'
import { MISSIONS, TARGETS } from '@/lib/data'
import type { GameState } from './game-types'

const mission = MISSIONS[0]
const target = TARGETS[0]

function stateWithRun(runId: string | undefined): GameState {
  return normalizeAndRepair({
    ...DEFAULT_STATE,
    screen: 'hub',
    missionId: mission.id,
    targetId: target.id,
    player: {
      ...DEFAULT_STATE.player,
      placed: ['launchpad'],
      missionsDone: 3,
      explorationUnlocked: true,
      activeMission: { id: mission.id, label: `Run → ${target.name}` },
      missionRunId: runId,
      missionPhase: 'mining',
      transitStartedAt: 1000,
    },
  })
}

describe('parked runs during preparation', () => {
  it('does not reactivate a parked remote run over a new launch', () => {
    const remote = stateWithRun('parked-run')
    const snapshot = { key: 'parked-run', activeMission: remote.player.activeMission!, missionId: mission.id, targetId: target.id, rocket: remote.rocket, lastCargo: null, missionRunId: 'parked-run', missionPhase: 'mining' as const }
    const current = { ...remote, screen: 'fab' as const, missionId: 'new-trip', player: { ...remote.player, activeMission: null, missionRunId: undefined, missionPhase: undefined, pausedMissionRuns: [snapshot] } }
    const merged = mergeRemoteState(current, remote)
    expect(merged.player.activeMission).toBeNull()
    expect(merged.missionId).toBe('new-trip')
    expect(merged.player.pausedMissionRuns?.some(run => run.missionRunId === 'parked-run')).toBe(true)
  })

  it('does not resurrect a resumed run from a stale paused copy', () => {
    const remote = normalizeAndRepair({
      ...DEFAULT_STATE,
      screen: 'hub',
      player: {
        ...DEFAULT_STATE.player,
        placed: ['launchpad'],
        missionsDone: 3,
        explorationUnlocked: true,
        pausedMissionRuns: [{
          key: 'parked-run',
          activeMission: { id: mission.id, label: `Run → ${target.name}` },
          missionId: mission.id,
          targetId: target.id,
          rocket: DEFAULT_STATE.rocket,
          lastCargo: { iron: 3 },
          missionRunId: 'parked-run',
          missionPhase: 'delivery',
        }],
      },
    })
    const resumed = normalizeAndRepair({
      ...remote,
      screen: 'delivery',
      missionId: mission.id,
      targetId: target.id,
      lastCargo: { iron: 3 },
      player: {
        ...remote.player,
        activeMission: { id: mission.id, label: `Run → ${target.name}` },
        missionRunId: 'parked-run',
        missionPhase: 'delivery',
        pausedMissionRuns: [],
      },
    })
    const merged = mergeRemoteState(resumed, remote)
    expect(merged.player.activeMission?.id).toBe(mission.id)
    expect(merged.player.pausedMissionRuns).toEqual([])

    const repaired = normalizeAndRepair({ ...resumed, player: { ...resumed.player, pausedMissionRuns: remote.player.pausedMissionRuns } })
    expect(repaired.player.pausedMissionRuns).toEqual([])
  })
})

describe('scrubbed runs stay scrubbed', () => {
  it.each([['with a run id', 'run-1'], ['without a run id', undefined]])('a scrub survives a merge with a stale server copy %s', (_label, runId) => {
    const withRun = stateWithRun(runId)
    const remote = JSON.parse(JSON.stringify(withRun)) as GameState
    const scrubbed = applyAbandonMission(withRun, MISSIONS, { waivePenalty: true })
    expect(scrubbed.player.activeMission).toBeNull()

    const merged = mergeRemoteState(scrubbed, remote)

    expect(merged.player.activeMission).toBeNull()
    expect(merged.missionId).toBeNull()
    expect(merged.player.scrubbedRuns?.length).toBeGreaterThan(0)
  })

  it('drops a scrubbed run that a loaded save still carries', () => {
    const withRun = stateWithRun('run-2')
    const loaded = normalizeAndRepair({ ...withRun, player: { ...withRun.player, scrubbedRuns: ['run-2'] } })
    expect(loaded.player.activeMission).toBeNull()
  })

  it('does not catch a later flight of the same contract', () => {
    const first = applyAbandonMission(stateWithRun('run-3'), MISSIONS, { waivePenalty: true })
    const relaunched = normalizeAndRepair({
      ...first,
      missionId: mission.id,
      targetId: target.id,
      player: { ...first.player, activeMission: { id: mission.id, label: `Run → ${target.name}` }, missionRunId: 'run-4', transitStartedAt: 2000, missionPhase: 'mining' },
    })
    expect(relaunched.player.activeMission?.id).toBe(mission.id)
  })
})
