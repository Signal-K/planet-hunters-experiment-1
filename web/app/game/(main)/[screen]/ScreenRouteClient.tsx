'use client'

import { use, useEffect } from 'react'
import { notFound } from 'next/navigation'
import { useGame } from '@/game-context'
import type { Screen } from '@/lib/game-types'
import { VALID_SCREENS } from '@/lib/game-screens'
import { isMissionSetupInternalScreen } from '@/lib/game-route'
import { screenForPath } from '@/lib/offline/offlineNav'

export default function ScreenRouteClient({ params }: { params: Promise<{ screen: string }> }) {
  const { screen } = use(params)
  const game = useGame()

  // When the URL changes (browser back/forward), sync it into game state
  // without pushing another history entry. Gated on `hydrated` so this
  // can't race the initial hydration effect in GameProvider (which does a
  // plain-value setState and would otherwise silently clobber this sync.
  useEffect(() => {
    if (!game.hydrated) return
    // Next keeps the initial dynamic route params while the game uses native
    // history.pushState for screen changes. A stale `/game/hub` param must not
    // overwrite the newer `/game/missions` state (especially as auth resolves).
    const activePathScreen = screenForPath(window.location.pathname)
    if (activePathScreen && activePathScreen !== screen) return
    // A push the game issued is still in flight. Params from earlier, slower
    // navigations are stale; only the awaited path may land.
    if (game.isStaleRoute(screen)) return
    // Until authentication is resolved, a deep URL is only the route that
    // opened underneath the entry gate. Letting it write into GameState here
    // races sign-in's canonical Earth Base redirect and can reopen Contracts.
    if (game.authGateOpen || !game.authUserId) return
    // The landing-page Orionids handoff changes state immediately after auth.
    // Its old /intro segment may still be resolving; do not let that stale
    // segment overwrite the mission before GameProvider pushes /launchpad.
    if (window.sessionStorage.getItem('landnam-entry') === 'orionids') return
    // /game/missions owns the whole creation flow. Do not let the stable URL
    // reset an in-progress internal step during hydration or a rerender.
    if (screen === 'missions' && isMissionSetupInternalScreen(game.screen)) return
    if (VALID_SCREENS.has(screen as Screen) && game.screen !== screen) {
      game.setScreenFromUrl(screen as Screen)
    }
  }, [screen, game.hydrated, game.authGateOpen, game.authUserId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!VALID_SCREENS.has(screen as Screen)) return notFound()

  // Auth gate (sign in / sign up / continue with email) must be resolved
  // before any gameplay screen mounts — otherwise it's a purely cosmetic
  // overlay and the screen underneath (e.g. a saved 'missions' route) is
  // already live and interactive. See STS-624.
  if (game.authGateOpen) return null

  return null
}
