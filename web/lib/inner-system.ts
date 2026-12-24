/** Current cycle's ordinary exploration map. A general exploration flag or old
 * chart does not unlock the belt or outer system. Keep historical saves intact. */
type InnerSystemBody = 'moon' | 'mercury' | 'venus' | 'mars'
const INNER_SYSTEM_BODIES = new Set<string>(['moon', 'mercury', 'venus', 'mars'])

export function isInnerSystemBody(id: string | null | undefined): id is InnerSystemBody {
  return !!id && INNER_SYSTEM_BODIES.has(id)
}

/** Physical travel in this release only. Earth observation lanes and near-Earth
 * shower events are not journeys to their observed celestial objects. */
export function isReleaseDestination(id: string | null | undefined): boolean {
  return isInnerSystemBody(id) || id === 'earth' || id === 'earth-orbit'
    || (!!id && (id.startsWith('earth-orbit-') || id.endsWith('-shower-field')))
}

export const RELEASE_REGION_LOCK = 'Asteroid and outer-system travel is locked in this release. Choose a location in the inner system.'

/** Reject every explicit origin, destination or delivery leg, including a legacy plan. */
export function releaseRouteAllowed(...ids: (string | null | undefined)[]): boolean {
  return ids.every(id => !id || isReleaseDestination(id))
}

/** Flight/payments must check both the live selection and persisted active route. */
export function releaseStateRouteAllowed(state: {
  targetId?: string | null
  deliveryTargetId?: string | null
  player: { activeMission?: { target?: { id: string } | null; mission?: { targetId?: string; deliveryTargetId?: string; customPlan?: { targetId: string } } | null } | null }
}): boolean {
  const active = state.player.activeMission
  return releaseRouteAllowed(state.targetId, state.deliveryTargetId, active?.target?.id,
    active?.mission?.targetId, active?.mission?.deliveryTargetId, active?.mission?.customPlan?.targetId)
}
