import { isLocationClientMission } from '@/lib/mission-order'
import type { GameState, MissionRunSnapshot } from '@/lib/game-types'
import { releaseStateRouteAllowed } from '@/lib/inner-system'
import { clearActiveRunPlayer } from '@/lib/systems/MissionRunLifecycle'

export function snapshotActiveMission(state: GameState): MissionRunSnapshot | null {
  const { activeMission } = state.player
  const missionId = state.missionId ?? activeMission?.id
  const targetId = state.targetId ?? activeMission?.target?.id ?? activeMission?.mission?.targetId
  if (!activeMission || !missionId || !targetId) return null
  const key = state.player.missionRunId ?? `${activeMission.id}:${state.player.transitStartedAt ?? Date.now()}`
  return {
    key,
    activeMission,
    missionId,
    targetId,
    deliveryTargetId: state.deliveryTargetId,
    rocket: state.rocket,
    lastCargo: state.lastCargo,
    deliveredCargo: state.deliveredCargo,
    missionRunId: state.player.missionRunId,
    missionStartedAt: state.player.missionStartedAt,
    missionPhase: state.player.missionPhase,
    miningCargoInProgress: state.player.miningCargoInProgress,
    miningLaserCharges: state.player.miningLaserCharges,
    deliveryUnloadStartedAt: state.player.deliveryUnloadStartedAt,
    landingStartedAt: state.player.landingStartedAt,
    landingReturnStartedAt: state.player.landingReturnStartedAt,
    arrivalAt: state.player.arrivalAt,
    transitStartedAt: state.player.transitStartedAt,
    missionRocketSource: state.player.missionRocketSource,
    debriefPending: state.player.debriefPending,
    cargoSettledOffworld: state.player.cargoSettledOffworld,
    returningToEarth: state.player.returningToEarth,
    headingToDelivery: state.player.headingToDelivery,
    shipDestroyed: state.player.shipDestroyed,
    homeDeliveryPending: state.player.homeDeliveryPending,
    homeSettlement: state.player.homeSettlement,
    solarCargoReturn: state.player.solarCargoReturn,
    activeVehicle: state.player.activeVehicle ? { ...state.player.activeVehicle } : undefined,
  }
}

/** The legacy sortie remains in the paused list, never paid or silently deleted.
 * Only the live view is returned to Base. Owned hulls, charts, cargo receipts and
 * historic completions are untouched. Do not run a locked mission on reload. */
export function pauseOutOfReleaseRoute(state: GameState): GameState {
  if (releaseStateRouteAllowed(state)) return state
  const snapshot = snapshotActiveMission(state)
  if (state.player.activeMission && !snapshot) return { ...state, screen: 'hub' }
  return {
    ...state, screen: 'hub', missionId: null, targetId: null, deliveryTargetId: null,
    lastCargo: null, deliveredCargo: null,
    player: {
      ...clearActiveRunPlayer(state.player),
      solarCargoReturn: undefined,
      dailyClientPool: state.player.dailyClientPool ? { ...state.player.dailyClientPool, acceptedId: null } : undefined,
      pausedMissionRuns: snapshot ? [...(state.player.pausedMissionRuns ?? []).filter(run => run.key !== snapshot.key), snapshot] : state.player.pausedMissionRuns,
    },
  }
}

/** Former client flight terms remain in the parked snapshot, never paid by the new local flow. */
export function isLegacyClientRun(run: GameState['player']['activeMission']): boolean {
  return !!run && (typeof run.id === 'string' && run.id.startsWith('dcp-') || (!!run.mission && isLocationClientMission(run.mission)))
}
export function parkLegacyClientRun(state: GameState): GameState {
  if (!isLegacyClientRun(state.player.activeMission)) return state
  const snapshot = snapshotActiveMission(state)
  if (!snapshot) return { ...state, screen: 'hub' }
  return {
    ...state, screen: 'hub', missionId: null, targetId: null, deliveryTargetId: null, lastCargo: null, deliveredCargo: null,
    player: {
      ...clearActiveRunPlayer(state.player),
      pausedMissionRuns: [...(state.player.pausedMissionRuns ?? []).filter(run => run.key !== snapshot.key), snapshot],
    },
  }
}
