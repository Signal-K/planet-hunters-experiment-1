import { releaseRouteAllowed } from '@/lib/inner-system'
import { pbShared } from '@/lib/pb'
import { pbLandnam } from '@/lib/pb-landnam'
import { queueCreate, queueUpdate } from '@/lib/offline/pbOutbox'
import { MISSIONS, TARGETS, travelDurationMs } from '@/lib/data'
import { isRetiredOnboardingMission } from '@/lib/game-state'
import { dropSettledMissionRuns, isSettledMissionRun } from '@/lib/systems/MissionRunLifecycle'
import type { GameState } from '@/lib/game-types'

/** The shared account id, used by the mission log as before. */
export function sharedUserId(): string | null {
  return pbShared.authStore.record?.id ?? null
}

/** The Landnam account id that owns mission run rows. */
export function landnamUserId(): string | null {
  return pbLandnam.authStore.record?.id ?? null
}

/** Create the run row and return its id now, so updates can queue while offline. */
export function startMissionRun(input: {
  userId: string
  missionId: string
  targetId: string | null
  cargo: Record<string, number>
}): string {
  return queueCreate('mission_runs', {
    user: input.userId,
    mission_id: input.missionId,
    target_id: input.targetId,
    status: 'in_progress',
    phase: 'transit',
    cargo: input.cargo,
    launched_at: new Date().toISOString(),
  })
}

export type MissionRunPhase = 'transit' | 'debrief' | 'delivery'

/** Move a run to its next phase. The outbox keeps the order. */
export function setMissionRunPhase(runId: string, phase: MissionRunPhase, cargo?: Record<string, number>): void {
  queueUpdate('mission_runs', runId, {
    status: 'in_progress',
    phase,
    ...(cargo === undefined ? {} : { cargo }),
  })
}

/** Write the permanent mission log entry. */
export function recordMissionLog(input: {
  userId: string
  missionId: string | null
  targetId: string | null
  payoutFrancs: number
  mineralsDelivered: Record<string, number>
  missionsDoneAfter: number
}): void {
  queueCreate('mission_log', {
    user: input.userId,
    mission_id: input.missionId,
    target_id: input.targetId,
    payout_francs: input.payoutFrancs,
    minerals_delivered: input.mineralsDelivered,
    missions_done_after: input.missionsDoneAfter,
    completed_at: new Date().toISOString(),
  })
}

/**
 * Repair the save from the launch receipt after a reload. This is persistence
 * plus the run lifecycle, so it lives here rather than in the auth hook.
 */
export function restoreInProgressRun(input: {
  userId: string
  getState: () => GameState
  updateState: (update: (current: GameState) => GameState) => void
  normalize: (partial: Partial<GameState>) => GameState
}): void {
  const markedComplete = new Set<string>()
  pbLandnam.collection('mission_runs')
    .getFirstListItem(`user = "${input.userId}" && status = "in_progress"`, { sort: '-launched_at' })
    .then(run => {
      const missionId = typeof run.mission_id === 'string' ? run.mission_id : null
      const targetId = typeof run.target_id === 'string' ? run.target_id : null
      const mission = missionId ? MISSIONS.find(candidate => candidate.id === missionId) : undefined
      const target = targetId ? TARGETS.find(candidate => candidate.id === targetId) : undefined
      // SSL-553: a receipt that can never be resumed (no ids, a retired
      // onboarding mission, or a contract no longer in the catalog or the
      // player's daily pool) used to stay in_progress forever while the
      // save said activeMission = null. Close it instead of skipping it.
      // A scrubbed run's receipt is closed, never reattached.
      const current = input.getState()
      if (!releaseRouteAllowed(targetId, mission?.deliveryTargetId)) return // keep historical server receipt, never resume a forbidden route
      if ((current.player.scrubbedRuns ?? []).includes(run.id)) {
        queueUpdate('mission_runs', run.id, { status: 'abandoned', completed_at: new Date().toISOString() })
        return
      }
      const pooled = !!missionId && (current.player.dailyClientPool?.missions ?? []).some(m => m.id === missionId)
      if (!missionId || !targetId || !target || (!mission && !pooled) || isRetiredOnboardingMission(missionId)) {
        queueUpdate('mission_runs', run.id, { status: 'abandoned', completed_at: new Date().toISOString() })
        return
      }
      // A parked run stays in the save's paused list with this receipt open.
      // Do not attach it as a second active run while it waits to be resumed.
      if ((current.player.pausedMissionRuns ?? []).some(parked => parked.missionRunId === run.id || parked.key === run.id)) return
      const launchedAt = typeof run.launched_at === 'string' ? new Date(run.launched_at).getTime() : NaN
      const phase = run.phase === 'survey'
        ? 'mining'
        : ['transit', 'landing', 'mining', 'delivery', 'debrief'].includes(run.phase)
        ? run.phase as NonNullable<GameState['player']['missionPhase']>
        : 'transit'
      input.updateState(current => {
        const transitStartedAt = Number.isFinite(launchedAt) ? launchedAt : null
        if (isSettledMissionRun(current.player, {
          runId: run.id,
          missionId,
          targetId,
          launchedAt: transitStartedAt,
        })) {
          if (!markedComplete.has(run.id)) {
            markedComplete.add(run.id)
            queueUpdate('mission_runs', run.id, {
              status: 'completed',
              phase: 'debrief',
              completed_at: new Date().toISOString(),
            })
          }
          return dropSettledMissionRuns(current)
        }
        // A receipt may arrive while the player is choosing a new flight.
        // Do not attach an older run over that preparation and clear its staged rocket.
        if (current.player.activeMission || ['targets', 'rocket-buy', 'fab'].includes(current.screen)) return current
        const arrivalAt = phase === 'transit' && target && transitStartedAt !== null
          ? transitStartedAt + (current.player.explorationUnlocked ? travelDurationMs(target, 42 * 1000) : 18_000)
          : null
        const label = `${mission?.title ?? 'Active mission'} → ${target?.name ?? targetId}`
        return input.normalize({
          ...current,
          missionId,
          targetId,
          player: {
            ...current.player,
            activeMission: { id: missionId, label },
            missionRunId: run.id,
            missionStartedAt: transitStartedAt,
            missionPhase: phase,
            pendingLaunch: false,
            pendingRocketId: undefined,
            transitStartedAt,
            arrivalAt,
          },
        })
      })
    })
    .catch(() => {})
}

/**
 * Close the run. If its id was lost (reload, merge), close any in-progress run
 * for the same mission by contract, so a save with activeMission = null does
 * not leave a row in progress forever.
 */
export function completeMissionRun(input: {
  userId: string | null
  runId: string | null
  missionId: string | null
  cargo: Record<string, number> | null
  payoutFrancs: number
}): void {
  const completedRun = {
    status: 'completed',
    phase: 'debrief',
    cargo: input.cargo,
    payout_francs: input.payoutFrancs,
    completed_at: new Date().toISOString(),
  }
  if (input.runId) {
    queueUpdate('mission_runs', input.runId, completedRun)
    return
  }
  if (input.userId) {
    void pbLandnam.collection('mission_runs')
      .getFullList({ filter: pbLandnam.filter('user = {:user} && status = "in_progress" && mission_id = {:mission}', { user: input.userId, mission: input.missionId }) })
      .then(runs => runs.forEach(run => queueUpdate('mission_runs', run.id, completedRun)))
      .catch(() => {})
  }
}
