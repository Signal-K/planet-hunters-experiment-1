import type { Screen } from '@/lib/game-types'
import { GAME_SCREENS, migrateScreenId } from '@/lib/game-screens'
const VALID_SCREENS = new Set<Screen>(GAME_SCREENS)

interface SavedStateShape {
  screen?: unknown
}

/**
 * Restore the player's last real scene. Resetting every idle return to the
 * solar system discarded their selected Hub and looked like an inactivity
 * redirect. Each gameplay scene has a stable URL, so preserve that selection.
 */
export function returningScreen(raw: string | null): Screen {
  if (!raw) return 'missions'

  try {
    const parsed = JSON.parse(raw) as SavedStateShape
    const screen = migrateScreenId(parsed.screen)
    if (typeof screen !== 'string' || !VALID_SCREENS.has(screen as Screen)) return 'missions'

    return screen as Screen
  } catch {
    return 'missions'
  }
}
