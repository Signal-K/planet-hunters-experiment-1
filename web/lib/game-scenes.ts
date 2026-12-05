import type { RocketConfig } from '@/lib/data'
import type { Screen } from '@/lib/game-types'
import type { ScreenLayoutType } from '@/lib/screen-layouts'

/** Parent scene contracts. Individual routes provide child modes and actions. */
export type GameSceneParameters =
  | {
      kind: 'planet-surface'
      locationId: string
      structureIds: readonly string[]
    }
  | {
      kind: 'solar-system-map'
      view: 'inner' | 'outer'
      selectedLocationId: string | null
    }
  | RocketTravelSceneParameters

export type RocketTravelSceneParameters = {
  kind: 'rocket-travel'
  rocket: RocketConfig
  originId: string
  destinationId: string
  phase: 'flight' | 'landing' | 'mining' | 'delivery' | 'debrief'
}
export type RocketTravelScreen = Extract<Screen, 'flight' | 'landing' | 'mining' | 'delivery' | 'debrief'>

export function sceneKindForScreen(screen: Screen): ScreenLayoutType {
  if (['missions', 'targets', 'mission-planner', 'rocket-buy', 'fab'].includes(screen)) return 'solar-system-map'
  if (['flight', 'landing', 'mining', 'delivery', 'debrief'].includes(screen)) return 'rocket-travel'
  return 'planet-surface'
}

export function sceneParametersForScreen(
  screen: Screen,
  state: {
    player: { placed: string[]; returningToEarth?: boolean; headingToDelivery?: boolean }
    targetId: string | null
    deliveryTargetId?: string | null
    rocket: RocketConfig
  },
): GameSceneParameters {
  const kind = sceneKindForScreen(screen)
  if (kind === 'solar-system-map') {
    return { kind, view: 'inner', selectedLocationId: state.targetId }
  }
  if (kind === 'rocket-travel') return travelSceneParametersForScreen(screen as RocketTravelScreen, state)
  return {
    kind,
    locationId: screen === 'hub' || screen === 'intro' ? 'earth' : (state.targetId ?? 'earth'),
    structureIds: state.player.placed,
  }
}

/** Resolve route parameters from the live mission and phase. Delivery and
 * debrief need explicit waypoints because their child views may run after the
 * corresponding transit flags have already cleared. */
export function travelSceneParametersForScreen(
  screen: RocketTravelScreen,
  state: {
    player: { returningToEarth?: boolean; headingToDelivery?: boolean }
    targetId: string | null
    deliveryTargetId?: string | null
    rocket: RocketConfig
  },
): RocketTravelSceneParameters {
  const targetId = state.targetId ?? 'earth'
  const deliveryTargetId = state.deliveryTargetId ?? targetId
  const returning = !!state.player.returningToEarth
  const deliveryLeg = !returning && !!state.player.headingToDelivery && !!state.deliveryTargetId
  return {
    kind: 'rocket-travel',
    rocket: state.rocket,
    ...travelRouteForScreen(screen, { targetId, deliveryTargetId, returning, deliveryLeg }),
    phase: screen,
  }
}

function travelRouteForScreen(
  screen: RocketTravelScreen,
  route: { targetId: string; deliveryTargetId: string; returning: boolean; deliveryLeg: boolean },
): Pick<RocketTravelSceneParameters, 'originId' | 'destinationId'> {
  if (screen === 'debrief' || (screen === 'flight' && route.returning)) {
    return { originId: route.deliveryTargetId, destinationId: 'earth' }
  }
  if (screen === 'delivery' || (screen === 'flight' && route.deliveryLeg)) {
    return { originId: route.targetId, destinationId: route.deliveryTargetId }
  }
  if (screen === 'landing' || screen === 'mining') {
    return { originId: route.targetId, destinationId: route.targetId }
  }
  return { originId: 'earth', destinationId: route.targetId }
}
