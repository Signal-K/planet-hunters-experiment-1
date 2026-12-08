export const TRAINING_TRY_IDS = ['mining', 'part'] as const

// Keep the retired ID in saved progress so prior work is not discarded.
export type TrainingTryId = typeof TRAINING_TRY_IDS[number] | 'scan'
export type FlightPlanEvent = 'mining-debriefed' | 'tess-classified' | 'part-tweaked'

/** A replay is a paid practice operation, settled only after its matching
 * real action is completed again. */
export const TRAINING_REPLAY_REWARD = {
  francs: 150_000,
  researchXP: 10,
  stash: { iron: 2 },
} as const

export interface FlightPlanProgress {
  completed: Partial<Record<TrainingTryId, true>>
  hidden: boolean
  replayTry?: TrainingTryId
  activeSince?: number
  hintShownFor?: TrainingTryId
}

export const EMPTY_FLIGHT_PLAN: FlightPlanProgress = { completed: {}, hidden: false }

const EVENT_TRY: Record<FlightPlanEvent, TrainingTryId> = {
  'mining-debriefed': 'mining',
  'tess-classified': 'scan',
  'part-tweaked': 'part',
}

export function currentTrainingTry(progress?: FlightPlanProgress): TrainingTryId | null {
  const completed = progress?.completed ?? {}
  return (progress?.replayTry === 'scan' ? undefined : progress?.replayTry) ?? TRAINING_TRY_IDS.find(id => !completed[id]) ?? null
}

/** The onboarding mission is the mining try. After it, coaches and help sheets stay behind their "?" until asked for (Liam, 2026-11-01). */
export function onboardingMissionDone(progress?: FlightPlanProgress): boolean {
  return !!progress?.completed?.mining
}

export function isTrainingComplete(progress?: FlightPlanProgress): boolean {
  return TRAINING_TRY_IDS.every(id => progress?.completed?.[id])
}

export function startFlightPlan(progress: FlightPlanProgress | undefined, now: number): FlightPlanProgress {
  const next = { ...EMPTY_FLIGHT_PLAN, ...progress, completed: { ...(progress?.completed ?? {}) } }
  return { ...next, activeSince: now, hintShownFor: undefined }
}

export function revealFlightPlanHint(progress: FlightPlanProgress | undefined, now: number): FlightPlanProgress {
  const next = startFlightPlan(progress, progress?.activeSince ?? now)
  const active = currentTrainingTry(next)
  if (!active || next.hintShownFor === active || now - (next.activeSince ?? now) < 8_000) return next
  return { ...next, hintShownFor: active }
}

export function completeFlightPlanEvent(progress: FlightPlanProgress | undefined, event: FlightPlanEvent): FlightPlanProgress {
  let next = startFlightPlan(progress, Date.now())
  const tryId = EVENT_TRY[event]
  // SSL-478: a replay of an already-finished try must not outlive the player
  // moving on. Any other real try event (mining -> cargo -> debrief -> hub)
  // drops the replay so the objective follows the live plan again.
  // A replay of a try that was never finished (Menu -> Flight Plan) used to
  // swallow every other event too, so a finished mining run was never recorded.
  if (next.replayTry && next.replayTry !== tryId) {
    next = { ...next, replayTry: undefined, hintShownFor: undefined }
  }
  if (currentTrainingTry(next) !== tryId) return next
  // Once a try is done (the first one is the onboarding mission), the next try's
  // coach starts folded to its "?" chip: it takes too much of the scene to open
  // by itself (Liam, 2026-11-01). A Menu replay still opens it.
  return { ...next, completed: { ...next.completed, [tryId]: true }, replayTry: undefined, hidden: true, activeSince: undefined, hintShownFor: undefined }
}

export function replayFlightPlanTry(progress: FlightPlanProgress | undefined, tryId: TrainingTryId): FlightPlanProgress {
  if (tryId === 'scan') return { ...startFlightPlan(progress, Date.now()), replayTry: undefined }
  return { ...startFlightPlan(progress, Date.now()), replayTry: tryId, hidden: false }
}

export function earnsTrainingReplayReward(progress: FlightPlanProgress | undefined, tryId: TrainingTryId): boolean {
  return progress?.replayTry === tryId && progress.completed?.[tryId] === true
}

export function skipFlightPlan(progress: FlightPlanProgress | undefined): FlightPlanProgress {
  return { ...startFlightPlan(progress, Date.now()), completed: { mining: true, scan: true, part: true }, replayTry: undefined, hidden: true }
}
