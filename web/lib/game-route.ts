import type { GameState, Screen } from '@/lib/game-types'
import { VALID_SCREENS } from '@/lib/game-screens'

type RouteState = Pick<GameState, 'screen' | 'missionId' | 'targetId'>

export function isMissionSetupInternalScreen(screen: Screen): boolean {
  return MISSION_SETUP_INTERNAL_SCREENS.has(screen)
}

/** Mission creation is one routed scene. Target, vehicle, and preflight are
 * internal steps and must not cause a Next navigation. A bare Exploration build
 * screen still owns /game/fab because it is not part of a mission setup run. */
export function canonicalGameRoute({ screen, missionId, targetId }: RouteState): Screen {
  if (screen === 'targets' || screen === 'rocket-buy') return 'missions'
  if (screen === 'fab' && missionId && targetId) return 'missions'
  return screen
}

export function canonicalGamePath(state: RouteState): string {
  return `/game/${canonicalGameRoute(state)}`
}

export function trayScreenFromPath(pathname: string): Screen | null {
  const match = /^\/game\/([^/]+)\/?$/.exec(pathname)
  const screen = match?.[1] as Screen | undefined
  return screen && TRAY_ROUTE_SCREENS.has(screen) ? screen : null
}

/** SSL-476/KES-226: the screen a cold load of `pathname` must open, regardless of the saved screen. null = keep the saved one. */
export function entryScreenForPath(pathname: string, _placed: readonly string[], preferExplicitRoute = false): Screen | null {
  if (pathname === '/game/mission-planner') return 'missions'
  if (pathname === '/game/narrative-ledger') return 'hub'
  if (pathname === '/game/rocket-workshop') return 'hangar'
  // The retired agency setup/tutorial screen now opens the map-first flow.
  if (pathname === '/game/intro') return 'missions'
  // Every valid /game/<screen> path is a player-selected destination. The
  // route must not silently fall back to the saved Hub screen just because
  // the selected feature is still locked; its UI can hide unavailable work.
  if (preferExplicitRoute || pathname.startsWith('/game/')) {
    const match = /^\/game\/([^/]+)\/?$/.exec(pathname)
    const explicit = match?.[1] as Screen | undefined
    if (explicit && VALID_SCREENS.has(explicit)) return explicit
  }
  return trayScreenFromPath(pathname)
}

const MISSION_SETUP_INTERNAL_SCREENS = new Set<Screen>([
  'missions',
  'targets',
  'rocket-buy',
  'fab',
])

/** Trays (Subsurface, Mission Log) are stable URLs that open over the Base. A cold
 * load of one must keep that tray instead of restoring the saved screen, which
 * would make the state -> URL sync rewrite the path to the saved screen. */
const TRAY_ROUTE_SCREENS = new Set<Screen>(['mission-history'])
