import type { Screen } from '@/lib/game-types'

/**
 * Landnam has three parent scene layouts. Individual routes are child modes
 * hosted inside one of these parents, not new layout types.
 */
export const SCREEN_LAYOUT_TYPES = [
  'planet-surface',
  'solar-system-map',
  'rocket-travel',
] as const
export type ScreenLayoutType = typeof SCREEN_LAYOUT_TYPES[number]

/** Dev-only tooling (launcher, redirect shortcuts, Forge preview) renders no
 * player layout at all. */
export type ScreenSurface = ScreenLayoutType | 'dev'

export interface ScreenSurfaceSpec {
  label: string
  /** `floating`: top and bottom bars sit transparently over the main area
   * (the world shows through). `docked`: bars take their own rows. */
  chrome: 'floating' | 'docked'
  summary: string
}

export const SCREEN_SURFACES: Record<Exclude<ScreenSurface, 'dev'>, ScreenSurfaceSpec> = {
  'planet-surface': { label: 'Planet surface', chrome: 'floating', summary: 'A location view with its structures, services, and in-world actions.' },
  'solar-system-map': { label: 'Solar System Map', chrome: 'docked', summary: 'Inner and outer system child views share one map scene.' },
  'rocket-travel': { label: 'Rocket travel', chrome: 'floating', summary: 'A rocket travels between its origin and destination.' },
}

export interface GameRoute {
  /** Next.js path pattern, as written under `web/app`. */
  path: string
  surface: ScreenSurface
  /** Set for `/game/[screen]` routes: the `Screen` the URL resolves to. */
  screen?: Screen
  /** Only served in development / staging. */
  dev?: boolean
  /** The route only redirects; `surface` is where the player ends up. */
  redirectTo?: string
}

/**
 * Every route under `web/app/game/**` (plus the `/` entry), mapped to exactly
 * one layout type. `lib/screen-layouts.test.ts` fails if a page file or a
 * valid `Screen` is missing from this list.
 */
export const GAME_ROUTES = [
  // Planet surface
  { path: '/', surface: 'planet-surface' },
  { path: '/game', surface: 'planet-surface', redirectTo: '/game/<saved screen>' },
  { path: '/game/intro', screen: 'intro', surface: 'planet-surface' },

  // Home
  { path: '/game/hub', screen: 'hub', surface: 'planet-surface' },
  { path: '/game/surface-silo', screen: 'surface-silo', surface: 'planet-surface' },

  // Mission setup
  { path: '/game/mission-planner', screen: 'mission-planner', surface: 'solar-system-map' },
  { path: '/game/missions', screen: 'missions', surface: 'solar-system-map' },
  { path: '/game/rocket-buy', screen: 'rocket-buy', surface: 'solar-system-map' },
  { path: '/game/fab', screen: 'fab', surface: 'solar-system-map' },

  // Map / navigation
  { path: '/game/targets', screen: 'targets', surface: 'solar-system-map' },

  // Orbit
  { path: '/game/flight', screen: 'flight', surface: 'rocket-travel' },

  // Mining / hovering
  { path: '/game/landing', screen: 'landing', surface: 'rocket-travel' },
  { path: '/game/mining', screen: 'mining', surface: 'rocket-travel' },

  // Takeon
  { path: '/game/delivery', screen: 'delivery', surface: 'rocket-travel' },

  // Post-mission summary
  { path: '/game/debrief', screen: 'debrief', surface: 'rocket-travel' },

  // Instrument
  { path: '/game/instrument-hub', screen: 'instrument-hub', surface: 'planet-surface' },
  { path: '/game/tess-discovery', screen: 'tess-discovery', surface: 'planet-surface' },
  { path: '/game/asteroid-discovery', screen: 'asteroid-discovery', surface: 'planet-surface' },
  { path: '/game/saturn-storm-search', screen: 'saturn-storm-search', surface: 'planet-surface' },
  { path: '/game/radio-meteors', screen: 'radio-meteors', surface: 'planet-surface' },
  { path: '/game/probe-scan', screen: 'probe-scan', surface: 'planet-surface' },
  { path: '/game/probe-watch', screen: 'probe-watch', surface: 'planet-surface' },
  { path: '/game/rocket-workshop', screen: 'rocket-workshop', surface: 'planet-surface' },
  { path: '/game/hangar', screen: 'hangar', surface: 'planet-surface' },
  { path: '/game/launchpad', screen: 'launchpad', surface: 'planet-surface' },
  { path: '/game/mission-history', screen: 'mission-history', surface: 'planet-surface' },
  { path: '/game/narrative-ledger', screen: 'narrative-ledger', surface: 'planet-surface' },
  { path: '/game/community-research', screen: 'community-research', surface: 'planet-surface' },
  { path: '/game/sky-pointing', screen: 'sky-pointing', surface: 'planet-surface' },

  // Dev-only
  { path: '/game/launcher', surface: 'dev', dev: true },
  { path: '/game/stage', surface: 'dev', dev: true },
  { path: '/game/stage/solar-visual', surface: 'dev', dev: true },
  { path: '/game/studio', surface: 'dev', dev: true },
  { path: '/game/demo', surface: 'dev', dev: true },
  { path: '/game/demo/[preset]', surface: 'dev', dev: true, redirectTo: '/game/<preset screen>' },
  { path: '/game/mission/[[...slug]]', surface: 'dev', dev: true, redirectTo: '/game/<preset screen>' },
  { path: '/game/ui/[[...slug]]', surface: 'dev', dev: true, redirectTo: '/game/<preset screen>' },
] as const satisfies readonly GameRoute[]

type ScreenRoute = Extract<typeof GAME_ROUTES[number], { screen: Screen }>

const SURFACE_BY_SCREEN = new Map<Screen, ScreenSurface>(
  GAME_ROUTES.filter((route): route is ScreenRoute => 'screen' in route).map(route => [route.screen, route.surface]),
)

/** Parent scene layout for a `game.screen`. */
export function surfaceForScreen(screen: Screen): Exclude<ScreenSurface, 'dev'> {
  const surface = SURFACE_BY_SCREEN.get(screen)
  return surface && surface !== 'dev' ? surface : 'planet-surface'
}
