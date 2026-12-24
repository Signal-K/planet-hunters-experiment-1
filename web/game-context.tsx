'use client'
import { accentColour, accentGradient } from '@/lib/launchpad/workshop'

import { rocketBuilderStats, asLoadout } from '@/lib/launchpad/rocketBuilder'
import { activeVehicleFor } from '@/lib/launchpad/vehicle'

import { idleClientAction, settleIdleClients, idleSiteGate, applyIdleClientServer, adoptFieldRover, fieldHoldFitsIdleOrder, type IdleAction } from '@/lib/systems/IdleClientMining'
import { SolarFieldSync } from '@/lib/takeon/SolarFieldSync'
import { GuestSolarFieldSync } from '@/lib/takeon/GuestSolarFieldSync'
import { loadIdleClientSite, sendIdleClientAction } from '@/lib/systems/IdleClientMiningApi'
import { stampLedger } from '@/lib/sync/ledger'
import { deviceId } from '@/lib/sync/deviceId'
import { cacheSave, dropCachedSave, readCachedSave } from '@/lib/offline/stateCache'
import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react'
import type { Screen, GameState, GameActions } from '@/lib/game-types'
import { MISSIONS, TARGETS, } from '@/lib/data'
import { DEFAULT_STATE, loadState, mergeRemoteState, normalizeAndRepair } from '@/lib/game-state'
import { withFirstOutpostPlaced } from '@/lib/progression/playerOutpost'
import { REMOTE_MERGED_EVENT, sameContent } from '@/lib/sync/casSave'
import { useRuntimeCatalog } from '@/lib/contexts/useRuntimeCatalog'
import { pbShared } from '@/lib/pb'
import { pbLandnam } from '@/lib/pb-landnam'
import { identifyUser } from '@/lib/posthog'
import { enqueueSurvey } from '@/lib/surveys'
import { useUIActions } from '@/lib/contexts/useUIActions'
import { useAuthSync } from '@/lib/contexts/useAuthSync'
import { useCatalogSync } from '@/lib/contexts/useCatalogSync'
import { useDailyEconomySync } from '@/lib/contexts/useDailyEconomySync'
import { useGameLoop } from '@/lib/contexts/useGameLoop'
import { useGamePersistence } from '@/lib/contexts/useGamePersistence'
import { useTutorialActions } from '@/lib/contexts/useTutorialActions'
import { useEconomyActions } from '@/lib/contexts/useEconomyActions'
import { usePlanetHunterActions } from '@/lib/contexts/usePlanetHunterActions'
import { applyResearchLanding } from '@/lib/systems/LandingSystem'
import { claimFriendGift as claimFriendGiftRequest, sendFriendGift as sendFriendGiftRequest } from '@/lib/friends/client'
import { giftAmount } from '@/lib/friends/giftRules'
import { stampPlayer } from '@/lib/game-state-write'
import { applyFriendGiftToPlayer, friendGiftToastMessage } from '@/lib/friends/applyGift'
import { deriveSceneScope, EARTH_BASE_SCOPE } from '@/lib/scene-scope'
import { GAME_STATE_STORAGE_KEY, gameStateStorageKey } from '@/lib/game-state-storage'
import { canonicalGamePath, entryScreenForPath } from '@/lib/game-route'
import { pushScreenPath, screenForPath } from '@/lib/offline/offlineNav'
import { isDevLauncherEnabled } from '@/lib/devAccess'
import { captureOrionidsQueryFlag } from '@/lib/data/sky-events'
import { lockBaseWorldPreview, sanitizeEarthBiome } from '@/lib/scene/base-world'
import { isStageGuestAllowedOnCurrentHost, STAGE_GUEST_MODE_KEY, STAGE_GUEST_SAVE_KEY, stageGuestStorageKey } from '@/lib/stage-guest'
import { clearGuestFieldStorage } from '@/lib/takeon/GuestSolarFieldSync'

export type { Screen, Player, GameState } from '@/lib/game-types'

// ── State shape helpers ────────────────────────────────────────────────────────

const STORAGE_KEY = GAME_STATE_STORAGE_KEY
// ── Context ────────────────────────────────────────────────────────────────────

const GameContext = createContext<(GameState & GameActions & { stageGuestMode: boolean; canPlayAsStageGuest: boolean; startStageGuest: () => boolean }) | null>(null)

function stageGuestSelectedAtStartup(): boolean {
  if (typeof window === 'undefined' || !isStageGuestAllowedOnCurrentHost()) return false
  if (pbShared.authStore.token || pbShared.authStore.record?.id || pbLandnam.authStore.token || pbLandnam.authStore.record?.id) return false
  try { return window.localStorage.getItem(STAGE_GUEST_MODE_KEY) === 'active' } catch { return false }
}

export function GameProvider({ children, urlSync = true }: { children: React.ReactNode; /** false = never push the router (isolated dev stage keeps its own URL). */ urlSync?: boolean }) {
  const [state, setStateRaw] = useState<GameState>(DEFAULT_STATE)
  // SSL-559: every local change is stamped onto this device's ledger entry (idempotent; merges record nothing).
  const setState = useCallback<React.Dispatch<React.SetStateAction<GameState>>>(update => {
    setStateRaw(s => {
      const next = typeof update === 'function' ? (update as (prev: GameState) => GameState)(s) : update
      return next === s ? s : stampLedger(next, deviceId())
    })
  }, [])
  const stateRef = useRef(state)
  stateRef.current = state

  const [hydrated, setHydrated] = useState(false)
  // Preview mode must be known on the first render. Initialising this only in
  // the hydration effect lets the auth hook run once as a normal game route,
  // opening the sign-in sheet over the preview before the effect marks it
  // local-only.
  const isPreview = useRef(
    typeof window !== 'undefined'
      && isDevLauncherEnabled()
      && (new URLSearchParams(window.location.search).has('preview')
        || new URLSearchParams(window.location.search).has('preset')
        || window.location.pathname.endsWith('/game/ship-customizer')),
  )
  const stageGuestAtStartup = useRef(stageGuestSelectedAtStartup())
  const [stageGuestSelected, setStageGuestSelected] = useState(false)
  const stageGuestMode = stageGuestAtStartup.current || stageGuestSelected
  const localOnly = isPreview.current || stageGuestMode
  // Hydration strips ?preset= before MiningScreen mounts. Keep ?orionids=
  // in localStorage so the dev shower still turns on after that.
  if (typeof window !== 'undefined') captureOrionidsQueryFlag()
  const skipNextLocalPersist = useRef(false)
  // React StrictMode double-invokes effects in dev. This effect strips the
  // `?preset=`/`?preview=` query via history.replaceState as one of its own
  // side effects, so a second invocation reads an already-stripped URL and
  // silently falls through to the loadState() branch, discarding the preset
  // it just applied. Guard so only the first invocation's result sticks.
  const hydrationRanOnce = useRef(false)

  // ── Hydration ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (hydrationRanOnce.current) return
    hydrationRanOnce.current = true
    const params = new URLSearchParams(window.location.search)
    lockBaseWorldPreview(params)
    // Fixture query routes are local previews, never an account bypass on a
    // production host. Keep the check here as well as in the route pages:
    // ordinary game routes can also receive ?preset= or ?preview= directly.
    const devPreview = isDevLauncherEnabled()
    const previewScreen = devPreview ? params.get('preview') : null
    const routePreset = devPreview && window.location.pathname.endsWith('/game/ship-customizer') ? 'ship-customizer' : null
    const presetName = devPreview ? routePreset ?? params.get('preset') : null
    if (previewScreen) {
      isPreview.current = true
      const art = params.get('baseArt')
      const biomeParam = params.get('biome')
      const player = {
        ...DEFAULT_STATE.player,
        missionsDone: 1,
        placed: ['launchpad', 'refinery'] as string[],
        placementPlots: { launchpad: 0, refinery: 1 } as Record<string, number>,
        ...(art === 'empty' ? { placed: [] as string[], placementPlots: {} } : {}),
        ...(art === 'starter' ? {
          placed: ['hangar', 'launchpad', 'command', 'refinery'],
          placementPlots: { hangar: 0, launchpad: 1, command: 2, refinery: 3 },
        } : {}),
        ...(biomeParam ? { earthBiome: sanitizeEarthBiome(biomeParam) } : {}),
      }
      setState({
        ...DEFAULT_STATE,
        screen: previewScreen as Screen,
        tutorial: false,
        missionId: MISSIONS[0]?.id ?? null,
        targetId: TARGETS[0]?.id ?? null,
        player,
      })
      setHydrated(true)
      return
    }
    const hydrateSaved = async () => {
      // A signed-in PocketBase session is restored synchronously from
      // localStorage. Hydrate only that account's private slot; the unscoped
      // key is the guest/legacy slot and must not bleed into a new account
      // while remote sync is warming up (KES-324).
      // SSL-559: IndexedDB is the primary offline cache, localStorage the fallback (and the
      // fresher copy wins if a tab died between the two writes). PocketBase reconciles afterwards.
      const guestMode = stageGuestAtStartup.current
      const slotKey = stageGuestStorageKey(guestMode, pbShared.authStore.record?.id)
      const fallback = loadState(slotKey)
      const cachedRaw = await readCachedSave(slotKey)
      let loadedState = fallback
      if (cachedRaw) {
        try {
          const cached = normalizeAndRepair(JSON.parse(cachedRaw))
          if (!localStorage.getItem(slotKey) || (cached.updatedAt ?? 0) >= (fallback.updatedAt ?? 0)) loadedState = cached
        } catch { /* corrupt cache: localStorage copy */ }
      }
      // `/game` resolves returning players to Earth Base before this provider
      // hydrates. Keep that entry decision authoritative; otherwise hydration
      // restores the previous Contracts screen and the URL-sync effect pushes
      // the player straight back to `/game/missions` (KES-226).
      // SSL-476: /game/launchpad is a stable destination too. Without this a cold
      // load restored the saved screen (e.g. hub-subsurface) and the URL sync
      // rewrote the path to it, so the Launchpad opened the underground.
      // The editor follow URL is an explicit development instruction, not a
      // returning-player navigation preference. Honour it during hydration so
      // the saved Hub screen cannot push the browser away before the route
      // bridge has a chance to synchronize state.
      const followsEditor = process.env.NODE_ENV !== 'production' && params.get('follow') === '1'
      const path = window.location.pathname
      const entryScreen = entryScreenForPath(path, loadedState.player.placed, followsEditor)
      const entryState = entryScreen ? { ...loadedState, screen: entryScreen } : loadedState
      if (guestMode) setStageGuestSelected(true)
      setState(entryState)
      setHydrated(true)
      const record = pbShared.authStore.record
      if (record?.id) identifyUser(record.id, record.email ? { email: record.email } : undefined)
    }
    if (presetName) {
      // Presets are a dev-only path. Keep the fixture data out of the game
      // bundle unless a preset URL actually asks for it.
      void import('@/lib/devPresets').then(({ resolvePreset }) => {
        const preset = resolvePreset(presetName)
        if (!preset) {
          void hydrateSaved()
          return
        }
        isPreview.current = true
        const art = params.get('baseArt')
        const biomeParam = params.get('biome')
        const presetPlayer = preset.player
        const playerPatch = presetPlayer && (art || biomeParam) ? {
          player: {
            ...presetPlayer,
            ...(biomeParam ? { earthBiome: sanitizeEarthBiome(biomeParam) } : {}),
            ...(art === 'empty' ? { placed: [], placementPlots: {} } : {}),
            ...(art === 'starter' ? {
              placed: ['hangar', 'launchpad', 'command', 'refinery'],
              placementPlots: { hangar: 0, launchpad: 1, command: 2, refinery: 3 },
            } : {}),
            ...(art === 'built' ? {
              placed: ['command', 'refinery', 'launchpad', 'surface-silo'],
              placementPlots: { command: 0, refinery: 1, launchpad: 3 },
              agencyLevels: { launch: 3, refining: 3, 'ore-storage': 3 },
            } : {}),
          },
        } : {}
        setState({
          ...DEFAULT_STATE,
          ...preset,
          ...playerPatch,
          ...(art ? { tutorial: false, popup: null } : {}),
        })
        if (!routePreset && urlSync) window.history.replaceState({}, '', window.location.pathname)
        setHydrated(true)
      }).catch(() => { void hydrateSaved() })
      return
    }
    void hydrateSaved()
  }, [])

  // Survey on return visit
  useEffect(() => {
    if (!hydrated || isPreview.current) return
    if (state.player.missionsDone > 0) enqueueSurvey('lnm_return_visit', 3000)
  }, [hydrated]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Domain hooks ───────────────────────────────────────────────────────────
  const ui      = useUIActions(setState)
  const priorTrailScreen = useRef<Screen | null>(null)

  // Domain actions (and URL sync) change `state.screen` without `go()`.
  // Keep the logical-back host in sync with wherever the player actually is.
  useEffect(() => {
    if (!hydrated) return
    if (priorTrailScreen.current === null) {
      priorTrailScreen.current = state.screen
      ui.recordScreenTransition(state.screen, state.screen)
      return
    }
    ui.recordScreenTransition(priorTrailScreen.current, state.screen)
    priorTrailScreen.current = state.screen
  }, [hydrated, state.screen, ui.recordScreenTransition])

  const auth    = useAuthSync({
    state,
    setState,
    stateRef,
    hydrated,
    isPreview: localOnly,
    addToast: ui.addToast,
    normalizeAndRepair,
    storageKey: stageGuestStorageKey(stageGuestMode, null),
    beforeReset: () => { skipNextLocalPersist.current = true },
  })

  // Persist state only after useAuthSync has resolved the current identity.
  // Running this before the auth hook could observe a newly signed-in PocketBase
  // record while React still held the previous player's state (KES-324).
  useEffect(() => {
    if (!hydrated || isPreview.current) return
    if (skipNextLocalPersist.current) {
      skipNextLocalPersist.current = false
      const key = stageGuestStorageKey(stageGuestMode, auth.authUserId)
      localStorage.removeItem(key)
      void dropCachedSave(key)
      return
    }
    // updatedAt (STS-635) is stamped only in the serialized write, not fed back
    // into React state, so this effect can't retrigger itself. It's read back
    // on next load via loadState()/normalizeState() and used as a tie-breaker
    // in mergeRemoteState when local and remote missionsDone are equal.
    const key = stageGuestStorageKey(stageGuestMode, auth.authUserId)
    const json = JSON.stringify({ ...state, updatedAt: Date.now() })
    try { localStorage.setItem(key, json) } catch { /* quota: the IndexedDB copy below still lands */ }
    void cacheSave(key, json)
    if (!stageGuestMode && key !== STORAGE_KEY) localStorage.removeItem(STORAGE_KEY)
  }, [state, hydrated, auth.authUserId, stageGuestMode])
  // SSL-559: a save write merged in another device's progress; fold it into the live state.
  useEffect(() => {
    const onMerged = (event: Event) => {
      const merged = (event as CustomEvent<GameState>).detail
      if (!merged?.player) return
      setState(current => {
        const next = mergeRemoteState(current, merged)
        return sameContent(next, current) ? current : next
      })
    }
    window.addEventListener(REMOTE_MERGED_EVENT, onMerged)
    return () => window.removeEventListener(REMOTE_MERGED_EVENT, onMerged)
  }, [setState])
  const { catalog } = useCatalogSync(state, setState, hydrated, localOnly, ui.addToast)
  useDailyEconomySync(setState, hydrated, localOnly)
  // Keep accepted historic pool terms intact until legacy contract recovery is implemented.
  // New customer work is generated only at individual outposts.
  const runtimeCatalog = useRuntimeCatalog(catalog, state)
  useEffect(() => {
    document.documentElement.dataset.agencyGradient = accentGradient(state.player, runtimeCatalog.targets).join(',')
    document.documentElement.style.setProperty('--agency-accent', accentColour(state.player, runtimeCatalog.targets))
    return () => { document.documentElement.style.removeProperty('--agency-accent'); delete document.documentElement.dataset.agencyGradient }
  }, [state.player.agencyAccent, state.player.chartedBodies, state.player.locationColourMissions, runtimeCatalog.targets])

  const persistence = useGamePersistence(stageGuestMode)
  const loop    = useGameLoop({ stateRef, setState, catalog: runtimeCatalog, addToast: ui.addToast, persistence })
  const planetHunters = usePlanetHunterActions({ stateRef, setState, addToast: ui.addToast })
  useEffect(() => {
    if (!hydrated || isPreview.current) return
    loop.onAdvanceRoverDispatch(Date.now())
    const timer = window.setInterval(() => { if (!document.hidden) loop.onAdvanceRoverDispatch(Date.now()) }, 60_000)
    const onVisible = () => { if (!document.hidden) loop.onAdvanceRoverDispatch(Date.now()) }
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible) }
    // Remote hydration can land after `hydrated` flips true; re-check when the
    // settlement or legacy job records arrive or advance so due cycles pay at once.
  }, [hydrated, loop.onAdvanceRoverDispatch, state.player.miningSettlements, state.player.roverDispatchJobs])
  const idleBusy = useRef(new Set<string>())
  const onIdleClientAction = useCallback(async (siteId: string, action: IdleAction) => {
    if (idleBusy.current.has(siteId)) throw new Error('Your outpost is syncing; try again in a moment.')
    idleBusy.current.add(siteId)
    try {
      if (action === 'station') {
        const owner = auth.authUserId
        if (!localOnly && (!owner || pbLandnam.authStore.record?.id !== owner)) throw new Error('Reconnect to verify the rover at your outpost.')
        const field = await (localOnly ? new GuestSolarFieldSync() : new SolarFieldSync()).loadMission(siteId)
        if (!localOnly && pbLandnam.authStore.record?.id !== owner) throw new Error('Account changed before the rover was verified.')
        const checked = adoptFieldRover(stateRef.current, siteId, field, Date.now())
        if (checked === stateRef.current) throw new Error('No compatible rover save at this site. Open the outpost below and set up its local field before continuing.')
        setState(s => adoptFieldRover(s, siteId, field, Date.now()))
      } else if (localOnly) {
        if (action === 'dispatch' && stateRef.current.player.miningSettlements?.[siteId]?.roverId.startsWith('field-rover:')) {
          const field = await new GuestSolarFieldSync().loadMission(siteId)
          if (!fieldHoldFitsIdleOrder(siteId, field)) throw new Error('The site rover has insufficient free cargo space. Make room in its hold before sending it.')
        }
        setState(s => idleClientAction(s, siteId, action, Date.now()))
      } else {
        const owner = auth.authUserId
        if (!owner) throw new Error('Connect your account to schedule client mining.')
        const result = await sendIdleClientAction(stateRef.current, siteId, action, owner)
        if (pbLandnam.authStore.record?.id === owner) setState(s => applyIdleClientServer(s, siteId, result.site, result.grants))
      }
    } finally { idleBusy.current.delete(siteId) }
  }, [localOnly, auth.authUserId, setState])
  useEffect(() => {
    if (!hydrated || isPreview.current) return
    let alive = true
    const tick = async () => {
      if (document.hidden) return
      if (localOnly) { setState(s => settleIdleClients(s, Date.now())); return }
      const owner = auth.authUserId
      if (!owner) return
      for (const siteId of Object.keys(stateRef.current.player.miningSettlements ?? {})) {
        if (!alive || idleBusy.current.has(siteId) || idleSiteGate(stateRef.current.player, siteId)) continue
        idleBusy.current.add(siteId)
        try {
          const result = await loadIdleClientSite(siteId)
          if (alive && pbLandnam.authStore.record?.id === owner) setState(s => applyIdleClientServer(s, siteId, result.site, result.grants))
        } catch { /* retry on next active interval; never fabricate a receipt */ }
        finally { idleBusy.current.delete(siteId) }
      }
    }
    void tick()
    const interval = window.setInterval(() => void tick(), 30_000)
    const onVisible = () => { if (!document.hidden) void tick() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { alive = false; window.clearInterval(interval); document.removeEventListener('visibilitychange', onVisible) }
  }, [hydrated, localOnly, auth.authUserId, setState])
  const tutorial = useTutorialActions(setState)
  const economy = useEconomyActions(setState, useCallback(() => runtimeCatalog.missions, [runtimeCatalog.missions]))

  const researchLanding = useCallback(() => setState(state => applyResearchLanding(state)), [])
  const canPlayAsStageGuest = isStageGuestAllowedOnCurrentHost()
    && !pbShared.authStore.token
    && !pbShared.authStore.record?.id
    && !pbLandnam.authStore.token
    && !pbLandnam.authStore.record?.id
  const startStageGuest = useCallback((): boolean => {
    if (!isStageGuestAllowedOnCurrentHost() || pbShared.authStore.token || pbShared.authStore.record?.id || pbLandnam.authStore.token || pbLandnam.authStore.record?.id) return false
    try { window.localStorage.setItem(STAGE_GUEST_MODE_KEY, 'active') } catch { return false }
    stageGuestAtStartup.current = true
    setStageGuestSelected(true)
    // A brand-new guest journey gets a clean solar-field namespace; continuing
    // guest play keeps its scope and fields across reloads.
    try {
      if (window.localStorage.getItem(STAGE_GUEST_SAVE_KEY) === null) clearGuestFieldStorage(window.localStorage)
    } catch { /* Storage is optional; nothing to clear. */ }
    const guestState = loadState(STAGE_GUEST_SAVE_KEY)
    const entryScreen = entryScreenForPath(window.location.pathname, guestState.player.placed)
    setState(entryScreen ? { ...guestState, screen: entryScreen } : guestState)
    return true
  }, [setState])
  const markFirstOutpostPlaced = useCallback(async (outpost?: { targetId: string; zone: import('@/lib/data/mission-zone').MissionZone }): Promise<boolean> => {
    if (!stageGuestMode) return auth.markFirstOutpostPlaced(outpost)
    setState(current => withFirstOutpostPlaced(current, outpost))
    return true
  }, [auth.markFirstOutpostPlaced, setState, stageGuestMode])

  // KES-83: a claimed friend gift reaches player state through the same setState
  // path (and, for blueprints, the same unlockBlueprint action) as every other reward.
  const claimFriendGift = useCallback(async (giftId: string) => {
    const { kind, payload } = await claimFriendGiftRequest(giftId)
    if (kind === 'blueprint' && payload.slug) {
      loop.unlockBlueprint(payload.slug, 0, 0, {})
    } else {
      setState(s => applyFriendGiftToPlayer(s, kind, payload))
    }
    ui.addToast(friendGiftToastMessage(kind, payload), 'ok')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loop.unlockBlueprint])
  // SSL-794: a gift comes out of the sender's stash and earns a research stamp.
  // The server checks the rule; the stash is taken here once it accepts.
  const sendFriendGift = useCallback(async (recipientId: string, mineral: string) => {
    const amount = giftAmount(mineral)
    if (amount <= 0 || (state.player.stash?.[mineral] ?? 0) < amount) throw new Error('Not enough in your stash')
    await sendFriendGiftRequest(recipientId, mineral)
    loop.setPlayer(player => {
      const have = player.stash?.[mineral] ?? 0
      const stash = { ...(player.stash ?? {}), [mineral]: Math.max(0, have - amount) }
      return stampPlayer({ ...player, stash }, 'gift', Date.now())
    })
  }, [loop.setPlayer, state.player.stash])
  // Sync location changes to the URL. Mission creation is one location at
  // /game/missions; its target, vehicle, and preflight steps stay in React
  // state and never trigger a Next route transition.
  useEffect(() => {
    // Before hydration resolves, state.screen is still DEFAULT_STATE's map
    // regardless of route (preview/preset routes included) — pushing here races
    // the hydration effect's setState and can leave the URL on /game/intro
    // (dropping preview/isPreview routing) before the real screen lands a tick
    // later. Wait for hydration so only the real screen ever reaches the URL.
    if (!hydrated || !urlSync) return
    const followsEditor = process.env.NODE_ENV !== 'production'
      && (new URLSearchParams(window.location.search).get('follow') === '1'
        || window.localStorage.getItem('dev-follow') === '1')
    if (followsEditor) {
      const followedScreen = entryScreenForPath(window.location.pathname, state.player.placed, true)
      if (followedScreen && canonicalGamePath({ ...state, screen: followedScreen }) !== canonicalGamePath(state)) {
        ui.setScreenFromUrl(followedScreen)
        return
      }
    }
    if (ui.skipNextUrlSync.current) {
      ui.skipNextUrlSync.current = false
      return
    }
    const nextPath = canonicalGamePath(state)
    if ((ui.inflightPath.current ?? window.location.pathname) !== nextPath) {
      // SSL-729: a screen change is a URL write, not a route fetch. router.push asked the
      // server for the route and, offline or on a bad connection, fell back to a page load.
      ui.inflightPath.current = null
      pushScreenPath(nextPath)
    }
  }, [state.screen, state.missionId, state.targetId]) // eslint-disable-line react-hooks/exhaustive-deps

  // SSL-729: Back/Forward. Screen entries are pushed without a route change, so
  // Next keeps the [screen] page's param as it was at page load; the screen is
  // read from the path instead.
  useEffect(() => {
    if (!urlSync) return
    const onPop = () => {
      const screen = screenForPath(window.location.pathname)
      if (screen) ui.setScreenFromUrl(screen)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [urlSync]) // eslint-disable-line react-hooks/exhaustive-deps

  // Dev-only QA bridge (never present when isDevLauncherEnabled() is false, so
  // never in production). Lets a headless driver jump a real, signed-in
  // session to any state without replaying the loop:
  //   __landnam.get()                      current GameState
  //   __landnam.patch({ francs: 5e6 })     merge into player
  //   __landnam.goto('hangar', {missionId, targetId})
  //   __landnam.skipTutorial()
  //   __landnam.scenario('ui-mission-board')  load a DEV preset into this session
  //   __landnam.scenarios()                  list preset keys
  useEffect(() => {
    if (!isDevLauncherEnabled()) return
    const w = window as unknown as { __landnam?: unknown }
    w.__landnam = {
      get: () => stateRef.current,
      patch: (p: Partial<GameState['player']>) => setState(s => ({ ...s, player: { ...s.player, ...p } })),
      goto: (screen: GameState['screen'], ids?: { missionId?: string | null; targetId?: string | null }) =>
        setState(s => ({ ...s, screen, missionId: ids?.missionId ?? s.missionId, targetId: ids?.targetId ?? s.targetId })),
      skipTutorial: () => tutorial.skipTutorial([0, 1, 2, 3, 4, 5, 6, 8, 9, 30, 31, 32, 33, 40, 41]),
      // Load any DEV preset (m1-mining, ui-mission-board, ship-customizer, ...)
      // into the live signed-in session. Returns false for an unknown key.
      scenario: async (name: string) => {
        const { resolvePreset } = await import('@/lib/devPresets')
        const p = resolvePreset(name)
        if (!p) return false
        setState(s => ({ ...s, ...p }))
        return true
      },
      scenarios: async () => {
        const { DEV_GROUPS } = await import('@/lib/devPresets')
        return DEV_GROUPS.flatMap(g => g.shots.map(sh => sh.key))
      },
    }
    return () => { delete w.__landnam }
  })

  // ── Derived values ─────────────────────────────────────────────────────────
  const baseMission = state.missionId
    ? (runtimeCatalog.missions.find(m => m.id === state.missionId)
       ?? state.player.dailyClientPool?.missions.find(m => m.id === state.missionId)
       ?? (state.player.activeMission?.id === state.missionId ? state.player.activeMission.mission : undefined)
       ?? null)
    : null
  // Old saved free-mining goals do not impose an ore quota on a new trip.
  const mission = useMemo(
    () => {
      if (!baseMission) return null
      const planned = baseMission.id === 'freeops-self-directed-mining' || baseMission.customPlan?.work === 'mine' || baseMission.category === 'free-mining'
        ? { ...baseMission, requires: { ...baseMission.requires, minerals: {}, cargo_min: 1, drill_tier: 1 } }
        : baseMission
      if (planned.payload?.instrumentId !== 'planet-scan-satellite' || !state.targetId) return planned
      const destination = runtimeCatalog.targets.find(target => target.id === state.targetId)
      return destination ? {
        ...planned,
        targetId: destination.id,
        title: `Launch scanning satellite to ${destination.name}`,
        brief: `Deploy the scanning satellite in orbit around ${destination.name}. Complete its orbital scan to chart the location.`,
        programReward: planned.programReward ? { ...planned.programReward, outcome: `Orbital survey of ${destination.name} complete. The scanning satellite remains in orbit.` } : planned.programReward,
      } : planned
    },
    [baseMission, state.targetId, runtimeCatalog.targets],
  )
  const target = state.targetId
    ? runtimeCatalog.targets.find(t => t.id === state.targetId)
      ?? (state.player.activeMission?.target?.id === state.targetId ? state.player.activeMission.target : undefined)
      ?? null
    : null
  // Launchpad's embedded contract view (KES-343) reads missionBoardScope the
  // same way the standalone Mission Dispatch screen does — it never gets its
  // own screen value to key off, since opening it no longer changes
  // state.screen away from 'launchpad'.
  const sceneScope = (state.screen === 'missions' || state.screen === 'launchpad')
    ? state.missionBoardScope ?? EARTH_BASE_SCOPE
    : deriveSceneScope({ screen: state.screen, targetId: state.targetId, target })

  return (
    <GameContext.Provider value={{
      ...state,
      catalog: runtimeCatalog,
      hydrated,
      authUserId: auth.authUserId,
      stageGuestMode,
      canPlayAsStageGuest,
      startStageGuest,
      landnamSynced: auth.landnamSynced,
      markFirstOutpostPlaced,
      mission,
      target,
      sceneScope,
      toasts: ui.toasts,
      addToast: ui.addToast,
      // The active run's own pinned fit decides its laser charges, not later Workshop edits.
      laserChargeCap: rocketBuilderStats(state.rocket, activeVehicleFor(state.player)?.loadout ?? asLoadout(state.player.shipCustomizerParts)).laser,
      // UI
      go: ui.go,
      goBack: ui.goBack,
      returnFromHangar: ui.returnFromHangar,
      goToMissions: ui.goToMissions,
      markContractsOpened: ui.markContractsOpened,
      setScreenFromUrl: ui.setScreenFromUrl,
      isStaleRoute: ui.isStaleRoute,
      setPopup: ui.setPopup,
      setMenuOpen: ui.setMenuOpen,
      dismissToast: ui.dismissToast,
      subsurfaceView: ui.subsurfaceView,
      setSubsurfaceView: ui.setSubsurfaceView,
      // Auth
      awaitingRemoteState: auth.awaitingRemoteState,
      authGateOpen: auth.authGateOpen,
      authGateError: auth.authGateError,
      signInFromGate: auth.signInFromGate,
      requestPasswordResetFromGate: auth.requestPasswordResetFromGate,
      confirmPasswordResetFromGate: auth.confirmPasswordResetFromGate,
      createAccountFromGate: auth.createAccountFromGate,
      verifyAccountFromGate: auth.verifyAccountFromGate,
      resetGame: useCallback(() => { void auth.resetGame(DEFAULT_STATE) }, [auth.resetGame]), // eslint-disable-line react-hooks/rules-of-hooks
      signOut: auth.signOut,
      // Game loop
      setPlayer: loop.setPlayer,
      setMissionId: loop.setMissionId,
      setTargetId: loop.setTargetId,
      setRocket: loop.setRocket,
      setLastCargo: loop.setLastCargo,
      onPickMission: loop.onPickMission,
      onPickTarget: loop.onPickTarget,
      onPurchaseRocket: loop.onPurchaseRocket,
      onMoveStagedRocket: loop.onMoveStagedRocket,
      onFabricateRocketPart: loop.onFabricateRocketPart,
      onAssembleFabricatedRocket: loop.onAssembleFabricatedRocket,
      onTransferToLaunchpad: loop.onTransferToLaunchpad,
      onDismantleStagedRocket: loop.onDismantleStagedRocket,
      onLaunch: loop.onLaunch,
      onRedeemFragments: loop.onRedeemFragments,
      onCombineFragments: loop.onCombineFragments,
      resumeMissionRun: loop.resumeMissionRun,
      onMiningDone: loop.onMiningDone,
      onDeliveryArrived: loop.onDeliveryArrived,
      onPartsStored: loop.onPartsStored,
      onDeliveryUnloadComplete: loop.onDeliveryUnloadComplete,
      onReturnArrived: loop.onReturnArrived,
      onStartRoverDispatch: loop.onStartRoverDispatch,
      onIdleClientAction,
      onAdvanceRoverDispatch: loop.onAdvanceRoverDispatch,
      onLandingTouchdown: loop.onLandingTouchdown,
      onRedockComplete: loop.onRedockComplete,
      onDebriefDone: loop.onDebriefDone,
      onHomeDelivery: loop.onHomeDelivery,
      onSellToClient: loop.onSellToClient,
      gainResearchXP: loop.gainResearchXP,
      startSurveyScan: loop.startSurveyScan,
      aimSurveyScan: loop.aimSurveyScan,
      captureSurveyScan: loop.captureSurveyScan,
      cancelSurveyScan: loop.cancelSurveyScan,
      resolveSurveyScan: loop.resolveSurveyScan,
      unlockBlueprint: loop.unlockBlueprint,
      researchLanding,
      classifyPlanetHunter: planetHunters.classifyPlanetHunter,
      reconcilePlanetHunterReceipts: planetHunters.reconcilePlanetHunterReceipts,
      aimPlanetHunterTelescope: planetHunters.aimPlanetHunterTelescope,
      claimFriendGift,
      sendFriendGift,
      // Tutorial
      setTutorial: tutorial.setTutorial,
      skipTutorial: tutorial.skipTutorial,
      setDoneSteps: tutorial.setDoneSteps,
      completeStep: tutorial.completeStep,
      startFlightPlan: tutorial.startFlightPlan,
      completeFlightPlan: tutorial.completeFlightPlan,
      showFlightPlanHint: tutorial.showFlightPlanHint,
      replayTrainingTry: tutorial.replayTrainingTry,
      openTrainingTry: tutorial.openTrainingTry,
      skipFlightPlan: tutorial.skipFlightPlan,
      // Economy
      serviceLaunchpad: economy.serviceLaunchpad,
      abandonMission: economy.abandonMission,
      reviewAgencyRocket: economy.reviewAgencyRocket,
      confirmShipCustomizerBuild: economy.confirmShipCustomizerBuild,
    }}>
      {children}
    </GameContext.Provider>
  )
}

export function useGame() {
  const ctx = useContext(GameContext)
  if (!ctx) throw new Error('useGame must be used within GameProvider')
  return ctx
}
