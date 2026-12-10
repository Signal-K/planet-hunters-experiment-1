'use client'
import { accentColour, accentGradient } from '@/lib/launchpad/workshop'

import { rocketBuilderStats, asLoadout } from '@/lib/launchpad/rocketBuilder'

import { stampLedger } from '@/lib/sync/ledger'
import { deviceId } from '@/lib/sync/deviceId'
import { cacheSave, dropCachedSave, readCachedSave } from '@/lib/offline/stateCache'
import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react'
import type { Screen, GameState, GameActions } from '@/lib/game-types'
import { MISSIONS, TARGETS, } from '@/lib/data'
import { DEFAULT_STATE, loadState, mergeRemoteState, normalizeAndRepair } from '@/lib/game-state'
import { REMOTE_MERGED_EVENT, sameContent } from '@/lib/sync/casSave'
import { useRuntimeCatalog } from '@/lib/contexts/useRuntimeCatalog'
import { resolvePreset, DEV_GROUPS } from '@/lib/devPresets'
import { pbShared } from '@/lib/pb'
import { identifyUser } from '@/lib/posthog'
import { enqueueSurvey } from '@/lib/surveys'
import { useUIActions } from '@/lib/contexts/useUIActions'
import { useAuthSync } from '@/lib/contexts/useAuthSync'
import { useCatalogSync } from '@/lib/contexts/useCatalogSync'
import { useDailyEconomySync } from '@/lib/contexts/useDailyEconomySync'
import { useDailyClientPoolSync } from '@/lib/contexts/useDailyClientPoolSync'
import { useGameLoop } from '@/lib/contexts/useGameLoop'
import { useTutorialActions } from '@/lib/contexts/useTutorialActions'
import { useEconomyActions } from '@/lib/contexts/useEconomyActions'
import { applyResearchLanding } from '@/lib/systems/LandingSystem'
import { SURVEY_SCAN_DURATION_MS } from '@/lib/systems/SurveyScanSystem'
import { claimFriendGift as claimFriendGiftRequest, sendFriendGift as sendFriendGiftRequest } from '@/lib/friends/client'
import { giftAmount } from '@/lib/friends/giftRules'
import { addStamp } from '@/lib/research/stamps'
import { applyFriendGiftToPlayer, friendGiftToastMessage } from '@/lib/friends/applyGift'
import { deriveSceneScope, EARTH_BASE_SCOPE } from '@/lib/scene-scope'
import { GAME_STATE_STORAGE_KEY, gameStateStorageKey } from '@/lib/game-state-storage'
import { canonicalGamePath, entryScreenForPath, isMissionSetupInternalScreen } from '@/lib/game-route'
import { pushScreenPath, screenForPath } from '@/lib/offline/offlineNav'
import { isDevLauncherEnabled, isLocalStagingPlaytestRoute } from '@/lib/devAccess'
import { PROBE_FIXTURE_KEY, mergeProbeObservations } from '@/lib/probes/field-probe'
import { captureOrionidsQueryFlag } from '@/lib/data/sky-events'
import { lockBaseWorldPreview, sanitizeEarthBiome } from '@/lib/scene/base-world'

export type { Screen, Player, GameState } from '@/lib/game-types'

// ── State shape helpers ────────────────────────────────────────────────────────

const STORAGE_KEY = GAME_STATE_STORAGE_KEY
// Explicit local-only save slot for reloading the Moon scan stage fixture.
// This is reachable only from the dev stage route with ?localSave=1.
const STAGE_SCAN_LOCAL_SAVE_KEY = 'landnam-stage-ui-location-scan-local-v1'
const STAGE_SANDBOX_LOCAL_SAVE_PREFIX = 'landnam-stage-sandbox-local-v1:'
function stageSandboxSaveKey(presetName: string): string {
  let hash = 2166136261
  for (let i = 0; i < presetName.length; i++) hash = Math.imul(hash ^ presetName.charCodeAt(i), 16777619)
  return `${STAGE_SANDBOX_LOCAL_SAVE_PREFIX}${(hash >>> 0).toString(36)}`
}
// Public staging playtests never touch account or backend state. They persist
// only into this separate browser-local slot so a reviewer can leave and resume.
const STAGING_PLAYTEST_SAVE_KEY = 'landnam-staging-playtest-local-v1'
// ── Context ────────────────────────────────────────────────────────────────────

const GameContext = createContext<(GameState & GameActions) | null>(null)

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
      && (isLocalStagingPlaytestRoute()
        || new URLSearchParams(window.location.search).has('preview')
        || new URLSearchParams(window.location.search).has('preset')
        || window.location.pathname.endsWith('/game/ship-customizer')),
  )
  // Hydration strips ?preset= before MiningScreen mounts. Keep ?orionids=
  // in localStorage so the dev shower still turns on after that.
  if (typeof window !== 'undefined') captureOrionidsQueryFlag()
  const skipNextLocalPersist = useRef(false)
  const stageScanLocalSaveKey = useRef<string | null>(null)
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
    const localPlaytest = devPreview && isLocalStagingPlaytestRoute()
    if (localPlaytest) {
      try {
        const raw = localStorage.getItem(STAGING_PLAYTEST_SAVE_KEY)
        const saved = raw ? normalizeAndRepair(JSON.parse(raw)) : null
        setState(saved?.player ? saved : normalizeAndRepair({ ...DEFAULT_STATE, screen: 'hub' }))
      } catch {
        setState(normalizeAndRepair({ ...DEFAULT_STATE, screen: 'hub' }))
      }
      setHydrated(true)
      return
    }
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
    if (presetName) {
      const parsedSandbox = presetName.startsWith('sandbox:') ? presetName.slice('sandbox:'.length).split(':', 1)[0] : null
      const localStageSave = devPreview
        && window.location.pathname.endsWith('/game/stage')
        && parsedSandbox === 'ui-location-scan'
        && params.get('localSave') === '1'
        ? STAGE_SCAN_LOCAL_SAVE_KEY
        : null
      const sandboxSave = devPreview && window.location.pathname.endsWith('/game/stage')
        && presetName.startsWith('sandbox:') && params.get('localSave') === '1'
        ? stageSandboxSaveKey(presetName)
        : null
      stageScanLocalSaveKey.current = localStageSave ?? sandboxSave
      const resetStageSave = params.get('reset') === '1'
      // Reset is an action, not a persistent mode. Leaving it in the URL
      // makes every subsequent reload discard the save again, which breaks
      // the disposable per-preset playthrough.
      if (resetStageSave && (localStageSave || sandboxSave)) {
        params.delete('reset')
        const query = params.toString()
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`)
      }
      if (localStageSave) {
        try {
          if (resetStageSave) localStorage.removeItem(localStageSave)
          const raw = localStorage.getItem(localStageSave)
          const saved = !resetStageSave && raw ? normalizeAndRepair(JSON.parse(raw)) : null
          if (saved?.player) {
            setState(saved)
            setHydrated(true)
            return
          }
        } catch { /* corrupt isolated stage state starts from its fixture */ }
      }
      if (sandboxSave) {
        try {
          if (resetStageSave) localStorage.removeItem(sandboxSave)
          const raw = localStorage.getItem(sandboxSave)
          const saved = !resetStageSave && raw ? normalizeAndRepair(JSON.parse(raw)) : null
          if (saved?.player) { setState(saved); setHydrated(true); return }
        } catch { /* corrupt isolated sandbox save starts from its fixture */ }
      }
      const preset = resolvePreset(presetName)
      if (preset) {
        isPreview.current = true
        const art = params.get('baseArt')
        const biomeParam = params.get('biome')
        if (preset.screen === 'probe-watch' && preset.player) {
          try { preset.player = { ...preset.player, probeObservations: mergeProbeObservations(preset.player.probeObservations, JSON.parse(localStorage.getItem(PROBE_FIXTURE_KEY) ?? '{}')) } } catch { /* broken fixture save starts empty */ }
        }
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
        return
      }
    }
    // A signed-in PocketBase session is restored synchronously from
    // localStorage. Hydrate only that account's private slot; the unscoped
    // key is the guest/legacy slot and must not bleed into a new account
    // while remote sync is warming up (KES-324).
    // SSL-559: IndexedDB is the primary offline cache, localStorage the fallback (and the
    // fresher copy wins if a tab died between the two writes). PocketBase reconciles afterwards.
    const slotKey = gameStateStorageKey(STORAGE_KEY, pbShared.authStore.record?.id)
    void (async () => {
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
      const savedMissionSetup = path === '/game/missions'
        && isMissionSetupInternalScreen(loadedState.screen)
        && !!loadedState.missionId
        && !!loadedState.targetId
      const entryScreen = savedMissionSetup
        ? loadedState.screen
        : entryScreenForPath(path, loadedState.player.placed, followsEditor)
      const entryState = entryScreen ? { ...loadedState, screen: entryScreen } : loadedState
      setState(entryState)
      setHydrated(true)
      const record = pbShared.authStore.record
      if (record?.id) identifyUser(record.id, record.email ? { email: record.email } : undefined)
    })()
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
    isPreview: isPreview.current,
    addToast: ui.addToast,
    normalizeAndRepair,
    storageKey: STORAGE_KEY,
    beforeReset: () => { skipNextLocalPersist.current = true },
  })

  // Persist state only after useAuthSync has resolved the current identity.
  // Running this before the auth hook could observe a newly signed-in PocketBase
  // record while React still held the previous player's state (KES-324).
  useEffect(() => {
    if (hydrated && isPreview.current && state.screen === 'probe-watch') {
      try { localStorage.setItem(PROBE_FIXTURE_KEY, JSON.stringify(state.player.probeObservations ?? {})) } catch { /* unavailable fixture storage */ }
    }
    if (hydrated && isPreview.current && stageScanLocalSaveKey.current) {
      try { localStorage.setItem(stageScanLocalSaveKey.current, JSON.stringify(state)) } catch { /* unavailable isolated stage storage */ }
    }
    if (hydrated && isLocalStagingPlaytestRoute()) {
      try { localStorage.setItem(STAGING_PLAYTEST_SAVE_KEY, JSON.stringify({ ...state, updatedAt: Date.now() })) } catch { /* unavailable isolated staging storage */ }
      return
    }
    if (!hydrated || isPreview.current) return
    if (skipNextLocalPersist.current) {
      skipNextLocalPersist.current = false
      localStorage.removeItem(STORAGE_KEY)
      void dropCachedSave(gameStateStorageKey(STORAGE_KEY, auth.authUserId))
      return
    }
    // updatedAt (STS-635) is stamped only in the serialized write, not fed back
    // into React state, so this effect can't retrigger itself. It's read back
    // on next load via loadState()/normalizeState() and used as a tie-breaker
    // in mergeRemoteState when local and remote missionsDone are equal.
    const key = gameStateStorageKey(STORAGE_KEY, auth.authUserId)
    const json = JSON.stringify({ ...state, updatedAt: Date.now() })
    try { localStorage.setItem(key, json) } catch { /* quota: the IndexedDB copy below still lands */ }
    void cacheSave(key, json)
    if (key !== STORAGE_KEY) localStorage.removeItem(STORAGE_KEY)
  }, [state, hydrated, auth.authUserId])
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
  const { catalog } = useCatalogSync(state, setState, hydrated, isPreview.current, ui.addToast)
  useDailyEconomySync(setState, hydrated, isPreview.current)
  useDailyClientPoolSync(setState, hydrated, isPreview.current && !isLocalStagingPlaytestRoute(), !!state.player.explorationUnlocked, state.player.missionsDone, state.player.clientMissions)
  const runtimeCatalog = useRuntimeCatalog(catalog, state)
  useEffect(() => {
    document.documentElement.dataset.agencyGradient = accentGradient(state.player, runtimeCatalog.targets).join(',')
    document.documentElement.style.setProperty('--agency-accent', accentColour(state.player, runtimeCatalog.targets))
    return () => { document.documentElement.style.removeProperty('--agency-accent'); delete document.documentElement.dataset.agencyGradient }
  }, [state.player.agencyAccent, state.player.chartedBodies, state.player.locationColourMissions, runtimeCatalog.targets])

  const loop    = useGameLoop({ stateRef, setState, catalog: runtimeCatalog, addToast: ui.addToast })
  // A Moon chart runs while the player is on another screen. Re-arm from its
  // persisted start time after reload, and resolve immediately if its return
  // time passed while the app was closed.
  useEffect(() => {
    const scan = state.player.activeScan
    if (scan?.targetId !== 'moon') return
    const remaining = Math.max(0, scan.startedAt + SURVEY_SCAN_DURATION_MS - Date.now())
    const timer = window.setTimeout(() => loop.resolveSurveyScan(), remaining)
    return () => window.clearTimeout(timer)
  }, [state.player.activeScan, loop.resolveSurveyScan])
  const tutorial = useTutorialActions(setState)
  const economy = useEconomyActions(setState, useCallback(() => runtimeCatalog.missions, [runtimeCatalog.missions]))

  const researchLanding = useCallback(() => setState(state => applyResearchLanding(state)), [])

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
    setState(s => {
      const have = s.player.stash?.[mineral] ?? 0
      const stash = { ...(s.player.stash ?? {}), [mineral]: Math.max(0, have - amount) }
      return { ...s, player: addStamp({ ...s.player, stash }, 'gift', Date.now()) }
    })
  }, [state.player.stash])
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
      scenario: (name: string) => {
        const p = resolvePreset(name)
        if (!p) return false
        setState(s => ({ ...s, ...p }))
        return true
      },
      scenarios: () => DEV_GROUPS.flatMap(g => g.shots.map(sh => sh.key)),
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
      landnamSynced: auth.landnamSynced,
      mission,
      target,
      sceneScope,
      toasts: ui.toasts,
      addToast: ui.addToast,
      laserChargeCap: rocketBuilderStats(state.rocket, asLoadout(state.player.shipCustomizerParts)).laser,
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
      prepareAgencyRocket: loop.prepareAgencyRocket,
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
      onDeliveryUnloadComplete: loop.onDeliveryUnloadComplete,
      onReturnArrived: loop.onReturnArrived,
      onLandingTouchdown: loop.onLandingTouchdown,
      onRedockComplete: loop.onRedockComplete,
      onDebriefDone: loop.onDebriefDone,
      onHomeDelivery: loop.onHomeDelivery,
      onSellToClient: loop.onSellToClient,
      gainResearchXP: loop.gainResearchXP,
      startSurveyScan: loop.startSurveyScan,
      captureSurveyScan: loop.captureSurveyScan,
      cancelSurveyScan: loop.cancelSurveyScan,
      resolveSurveyScan: loop.resolveSurveyScan,
      unlockBlueprint: loop.unlockBlueprint,
      researchLanding,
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
