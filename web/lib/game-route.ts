import type { GameState, Screen } from '@/lib/game-types'
import { VALID_SCREENS } from '@/lib/game-screens'

type RouteState = Pick<GameState, 'screen' | 'missionId' | 'targetId'>

/** Picking a job from setup or the Workshop must work with a rocket already staged. */
export function canPickMissionFromScreen(screen: Screen, orionidsEntry = false): boolean {
  return orionidsEntry || MISSION_START_SCREENS.has(screen)
}

/** Every gameplay scene keeps its own stable, directly addressable slug. */
export function canonicalGameRoute({ screen }: RouteState): Screen {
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
  // The former Launchpad page was retired. Keep old bookmarks pointed at the
  // mission map so a cold load never mounts an empty pad scene.
  if (pathname === '/game/launchpad') return 'missions'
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

const MISSION_START_SCREENS = new Set<Screen>([
  'missions',
  'launchpad',
  'targets',
  'rocket-buy',
  'fab',
  'hangar',
])

/** Trays (Subsurface, Mission Log) are stable URLs that open over the Base. A cold
 * load of one must keep that tray instead of restoring the saved screen, which
 * would make the state -> URL sync rewrite the path to the saved screen. */
const TRAY_ROUTE_SCREENS = new Set<Screen>(['mission-history'])
