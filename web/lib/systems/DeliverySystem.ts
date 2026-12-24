import { releaseStateRouteAllowed } from '@/lib/inner-system'
import type { GameState } from '@/lib/game-types'
import { manifestMatchesPlan } from '@/lib/mission-planner'

export const DELIVERY_UNLOAD_DURATION_MS = 8_000

export function deliveryUnloadProgress(
  startedAt: number | undefined,
  now: number = Date.now(),
  durationMs: number = DELIVERY_UNLOAD_DURATION_MS,
): number {
  if (!startedAt || !Number.isFinite(startedAt) || durationMs <= 0) return 0
  return Math.max(0, Math.min(1, (now - startedAt) / durationMs))
}

/** Enter the physical unload scene when the delivery transit leg arrives. */
export function applyDeliveryArrived(
  state: GameState,
  startedAt: number = Date.now(),
): GameState {
  if (!releaseStateRouteAllowed(state)) return state
  if (
    state.screen !== 'flight'
    || !state.player.headingToDelivery
    || !state.deliveryTargetId
    || !state.lastCargo
  ) {
    return state
  }

  const plan = state.player.activeMission?.mission?.customPlan
  if (plan?.work === 'deliver' && plan.zone !== undefined && plan.targetId === state.deliveryTargetId) {
    return { ...state, screen: 'landing', player: { ...state.player, arrivalAt: null, transitStartedAt: null, missionPhase: 'landing', landingStartedAt: startedAt, debriefPending: false, returningToEarth: false } }
  }

  return {
    ...state,
    screen: 'delivery',
    player: {
      ...state.player,
      arrivalAt: null,
      transitStartedAt: null,
      missionPhase: 'delivery',
      deliveryUnloadStartedAt: startedAt,
      debriefPending: false,
      returningToEarth: false,
    },
  }
}

/** Commit the ship manifest at dump time while the rover is still on site. */
export function applyPartsStored(state: GameState, key: string, cargo: Record<string, number>): GameState {
  if (!releaseStateRouteAllowed(state)) return state
  const player = state.player
  const plan = player.activeMission?.mission?.customPlan
  const expected = player.missionRunId ?? `guest:${state.missionId}:${player.deliveryUnloadStartedAt}`
  if (state.screen !== 'delivery' || player.missionPhase !== 'delivery' || !player.headingToDelivery ||
      key !== expected || plan?.work !== 'deliver' || !plan.zone || plan.targetId !== state.deliveryTargetId ||
      !manifestMatchesPlan(plan, cargo) || !(plan.amount > 0)) return state
  if (player.deliveryReceipts?.[key] && !Object.keys(state.lastCargo ?? {}).length && manifestMatchesPlan(plan, state.deliveredCargo ?? {})) return state
  return { ...state, lastCargo: {}, deliveredCargo: { ...cargo }, player: { ...player, deliveryReceipts: {
    ...player.deliveryReceipts, [key]: { targetId: plan.targetId, zone: plan.zone, at: player.deliveryUnloadStartedAt ?? Date.now(), cargo: { ...cargo } },
  } } }
}

/**
 * Empty the ship into the delivery-target depot, retain a contract receipt,
 * and begin the Earth-return transit leg.
 */
export function applyDeliveryUnloadComplete(
  state: GameState,
  arrivalAt: number | null,
  transitStartedAt: number = Date.now(),
): GameState {
  if (!releaseStateRouteAllowed(state)) return state
  if (
    state.screen !== 'delivery'
    || !state.player.headingToDelivery
    || !state.deliveryTargetId
    || !state.lastCargo
  ) {
    return state
  }

  const plan = state.player.activeMission?.mission?.customPlan
  const key = state.player.missionRunId ?? `${state.missionId}:${state.player.missionStartedAt ?? state.player.transitStartedAt ?? 'current'}`
  const partsKey = state.player.missionRunId ?? `guest:${state.missionId}:${state.player.deliveryUnloadStartedAt}`
  const previouslyStored = plan?.work === 'deliver' && !!plan.zone && !!state.player.deliveryReceipts?.[partsKey] && !Object.keys(state.lastCargo).length && !!state.deliveredCargo
  const receipt = !previouslyStored && plan?.work === 'deliver' && !state.player.deliveryReceipts?.[key]
    ? { [key]: { targetId: state.deliveryTargetId, cargo: { ...state.lastCargo }, at: transitStartedAt, ...(plan.zone ? { zone: plan.zone } : {}) } } : {}
  return {
    ...state,
    lastCargo: {},
    deliveredCargo: previouslyStored ? state.deliveredCargo : { ...state.lastCargo },
    screen: 'flight',
    player: {
      ...state.player,
      arrivalAt,
      transitStartedAt: arrivalAt ? transitStartedAt : null,
      deliveryReceipts: { ...state.player.deliveryReceipts, ...receipt },
      missionPhase: 'transit',
      deliveryUnloadStartedAt: undefined,
      headingToDelivery: false,
      debriefPending: true,
      returningToEarth: true,
    },
  }
}
