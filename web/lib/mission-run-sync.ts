import { pbShared } from '@/lib/pb'
import { pbLandnam } from '@/lib/pb-landnam'
import { queueCreate, queueUpdate } from '@/lib/offline/pbOutbox'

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
