import type { MissionPhase, Player, Screen } from './game-types'

/** The router screen that plays a mission phase. The `transit` phase is shown on the `flight` screen. */
export function missionPhaseScreen(phase: MissionPhase | undefined): Screen {
  return !phase || phase === 'transit' ? 'flight' : phase
}

/** Resume transit through its arrival handler, even if its timer elapsed while away. */
export function missionResumeScreen(
  player: Pick<Player, 'missionPhase' | 'arrivalAt' | 'returningToEarth' | 'headingToDelivery'>,
  _now = Date.now(),
): Screen {
  const phase = player.missionPhase ?? 'transit'
  // A run saved mid-survey (the rover survey was removed) resumes on the mining surface.
  if ((phase as string) === 'survey') return 'mining'
  return missionPhaseScreen(phase)
}
