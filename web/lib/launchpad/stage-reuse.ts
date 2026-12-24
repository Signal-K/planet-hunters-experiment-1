import { releaseRouteAllowed } from '@/lib/inner-system'
import type { Catalog } from '@/lib/catalog'
import type { Mission, Target } from '@/lib/data'
import type { GameState, StagedRocket } from '@/lib/game-types'
import { firstOutpostReaimRefusal } from '@/lib/progression/firstOutpostGuard'
import { assembledVehicleFromStaged, vehicleReadiness } from './vehicle'

/** True when this staged hull and fit can fly the given mission and target. */
export function stagedRocketSupportsMission(
  stagedRocket: StagedRocket,
  state: Pick<GameState, 'player'>,
  mission: Mission,
  target: Target,
  catalog: Pick<Catalog, 'parts'>,
): boolean {
  if (!releaseRouteAllowed(target.id, mission.targetId, mission.deliveryTargetId, mission.customPlan?.targetId)) return false
  return vehicleReadiness({
    mission,
    target,
    vehicle: assembledVehicleFromStaged(stagedRocket, state.player),
    player: state.player,
    catalog,
  }).ok
}

/** Point a paid staged rocket at another job, keeping its hull, fit and location. */
export function reaimStagedRocket(
  staged: StagedRocket,
  mission: Mission,
  target: Pick<Target, 'id'>,
  deliveryTargetId: string | null = mission.deliveryTargetId ?? null,
): StagedRocket {
  if (!releaseRouteAllowed(target.id, mission.targetId, deliveryTargetId, mission.customPlan?.targetId)) return staged
  const rocket = mission.payload?.type === 'rover'
    ? { ...staged.rocket, drill: 'cargo-module-t1' }
    : staged.rocket
  return {
    ...staged,
    missionId: mission.id,
    targetId: target.id,
    deliveryTargetId,
    payload: mission.payload ?? null,
    rocket,
  }
}

export interface StagedRocketReuse {
  state: GameState
  vehicle: StagedRocket
}

/**
 * Find the rocket a newly picked mission should fly. A rocket already staged
 * for the exact job wins. Otherwise the selected, pad, then Workshop rocket is
 * re-aimed when it can fly the new job, so an existing paid rocket never blocks
 * mission creation or demands a duplicate build.
 */
export function reassignCompatibleStagedRocket(
  state: GameState,
  mission: Mission,
  target: Target,
  catalog: Pick<Catalog, 'parts'>,
): StagedRocketReuse | null {
  const rockets = state.player.stagedRockets ?? []
  if (!releaseRouteAllowed(target.id, mission.targetId, mission.deliveryTargetId, mission.customPlan?.targetId)) return null
  const exact = rockets.find(vehicle => vehicle.missionId === mission.id && vehicle.targetId === target.id)
  if (exact) return { state, vehicle: exact }
  if (!rockets.length) return null

  const selectedId = state.player.selectedStagedRocketId
  const score = (vehicle: StagedRocket) =>
    (vehicle.id === selectedId ? 4 : 0) + (vehicle.location === 'launchpad' ? 2 : 0) + (vehicle.location === 'hangar' ? 1 : 0)
  const ordered = rockets
    .map((vehicle, index) => ({ vehicle, index, score: score(vehicle) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)

  for (const { vehicle } of ordered) {
    // A rover hull paid the hardware premium when it was built; a satellite
    // rocket must not switch into that price class for free (or back out).
    if ((vehicle.payload?.type === 'rover') !== (mission.payload?.type === 'rover')) continue
    if (!stagedRocketSupportsMission(vehicle, state, mission, target, catalog)) continue
    const reaimed = reaimStagedRocket(vehicle, mission, target)
    const nextState: GameState = {
      ...state,
      player: {
        ...state.player,
        stagedRockets: rockets.map(candidate => candidate.id === vehicle.id ? reaimed : candidate),
      },
    }
    if (firstOutpostReaimRefusal(state.player, nextState.player)) continue
    return { state: nextState, vehicle: reaimed }
  }
  return null
}
