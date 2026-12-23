'use client'

import { constructionUnlocks, mergeAgencyUnlocks } from '@/lib/agency/construction-translation'

import { hasAgencyUnlock } from '@/lib/agency/construction-translation'

import { useEffect, useState, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import { useGame } from '@/game-context'
import { rocketDisplayForConfig, rocketModelForConfig } from '@/lib/data'
import type { Screen } from '@/lib/game-types'
// HubScreen stays in the main bundle. Every other
// screen below is code-split with next/dynamic — the switch below only ever
// renders one of them at a time, so there's no reason to ship all ~20
// screens' JS on the very first load.
import { FLIGHT_ASSET_URLS } from '@/lib/offline/flight-assets'
import { SurfaceSiloPanel } from '@/components/game/hub/SurfaceSiloPanel'
import { STARTER_BASE_PLACED, STARTER_BASE_PLOTS } from '@/lib/data/starter-base'
import HubScreen from '@/components/game/screens/HubScreen'
import AgencyWorkshopScreen from '@/components/game/screens/AgencyWorkshopScreen'
import { transitDestination } from '@/lib/launchpad/vehicle'
import { VISUAL_TESS_CANDIDATE } from '@/lib/visual-fixtures'

const ScreenLoading = () => (
  <div className="game-screen-loading" role="status" aria-label="Loading screen">
    <span>LOADING</span>
  </div>
)

const loadMissionSetupRoutes = () => import('@/components/game/MissionSetupRoutes')
const loadMissionOperationRoutes = () => import('@/components/game/MissionOperationRoutes')
const loadMissionHistoryScreen = () => import('@/components/game/screens/MissionHistoryScreen')
const loadPlanetHuntersScreen = () => import('@/components/game/screens/PlanetHuntersScreen')

// Every lazy screen chunk. The hub imports all of them once while online so
// the service worker can keep them; otherwise a screen first opened offline
// has no script to load and renders blank.
const ALL_SCREEN_LOADERS = [
  loadMissionSetupRoutes, loadMissionOperationRoutes, loadMissionHistoryScreen, loadPlanetHuntersScreen,
]

const MissionSetupRoutes = dynamic(loadMissionSetupRoutes, { loading: ScreenLoading })
const MissionOperationRoutes = dynamic(loadMissionOperationRoutes, { loading: ScreenLoading })
const MissionHistoryScreen = dynamic(loadMissionHistoryScreen, { loading: ScreenLoading })
const PlanetHuntersScreen = dynamic(loadPlanetHuntersScreen, { loading: ScreenLoading })
import { requestMissionBoardEvent, requestMissionBoardTab } from '@/lib/mission-board-nav'
import { captureGameEvent } from '@/lib/posthog'
import { dismissHubPrompt } from '@/lib/hub-prompts'
import { missionResumeScreen } from '@/lib/mission-resume'
import { resolveRun } from '@/lib/systems/RunRecovery'
import { sceneParametersForScreen } from '@/lib/game-scenes'
import { GAME_SCREENS } from '@/lib/game-screens'
import { SurfaceLayout } from '@/components/layout/frame/ScreenLayouts'
import { MissionBody } from '@/components/game/missions/MissionDefinition'
import { missionInstanceDefinition } from '@/components/game/missions/mission-instance'
import SceneTransition from '@/components/game/SceneTransition'
import { liveShowerChain } from '@/lib/orionids/chain'
export { VALID_SCREENS } from '@/lib/game-screens'

// Shared per-screen render map — the single source of truth for "which
// component renders for game.screen". Used by both the URL-synced
// (main)/[screen] route and the standalone ship-customizer dev route, which
// otherwise diverged silently (each bugfix had to be ported twice).
type ScreenContentProps = {
  screen: Screen
  game: ReturnType<typeof useGame>
  onboardingActive: boolean
  /** The coach strip is on screen; hub callouts wait so two guides never compete. */
  coachVisible?: boolean
  /** Overrides HangarScreen's onBack; falls back to the remembered entry scene. */
  onBackFromHangar?: () => void
}

// SSL-441: every scene change fades through a void veil instead of hard-cutting.
export function ScreenContent(props: ScreenContentProps) {
  // The screen a link or preset asked for. Kept so a check can tell a real render
  // from the retired-screen fallback below, which otherwise passes as success.
  const requestedScreen = props.screen
  // Retired screens can still occur in old links or saves; keep their data intact.
  if (['instrument-hub', 'asteroid-discovery', 'saturn-storm-search', 'radio-meteors', 'probe-scan', 'probe-watch', 'sky-pointing', 'community-research'].includes(props.screen)) props = { ...props, screen: 'hub' }
  const screenRendered = requestedScreen === props.screen && GAME_SCREENS.includes(props.screen)
  const [mapScene, setMapScene] = useState<{ view: 'inner' | 'outer'; selectedLocationId: string | null }>({ view: 'inner', selectedLocationId: null })
  useEffect(() => {
    if (sceneParametersForScreen(props.screen, props.game).kind === 'solar-system-map') {
      setMapScene({ view: 'inner', selectedLocationId: null })
    }
  }, [props.screen])
  const scene = sceneParametersForScreen(props.screen, props.game)
  const parentScene = scene.kind === 'solar-system-map' ? { ...scene, ...mapScene } : scene
  const updateMapScene = useCallback((next: { view: 'inner' | 'outer'; selectedLocationId: string | null }) => setMapScene(next), [])
  const missionInstance = props.game.mission
    ? missionInstanceDefinition(props.game.mission, { targetId: props.game.targetId, deliveryTargetId: props.game.deliveryTargetId, rocket: props.game.rocket })
    : null
  // A mission only mounts in the scenes its definition allows. While a run is
  // parked or in the background, Base and menu screens do not host it.
  const hostsMission = !!missionInstance && missionInstance.frontmatter.scenes.includes(parentScene.kind)
  return (
    <SceneTransition sceneKey={scene.kind}>
      {/* `data-scene-rendered` is set only when the requested screen is the one the
          router can draw. `scripts/scene.mjs --check` waits for it, so a preset that
          names a retired screen fails instead of passing on the stage wrapper. */}
      <div
        style={{ display: 'contents' }}
        data-scene-requested={requestedScreen}
        data-scene-rendered={screenRendered ? props.screen : undefined}
      >
        {/* SSL-35 / SSL-452: every screen renders inside the shared frame,
            labelled with the layout type its route maps to in GAME_ROUTES. */}
        <SurfaceLayout scene={parentScene}>
          {missionInstance && hostsMission
            ? <MissionBody definition={missionInstance.frontmatter} sceneKind={parentScene.kind} parameters={missionInstance.parameters}><ScreenBody {...props} onMapSceneChange={updateMapScene} /></MissionBody>
            : <ScreenBody {...props} onMapSceneChange={updateMapScene} />}
        </SurfaceLayout>
      </div>
    </SceneTransition>
  )
}

function ScreenBody({
  screen,
  game,
  onboardingActive,
  coachVisible,
  onBackFromHangar,
  onMapSceneChange,
}: ScreenContentProps & { onMapSceneChange: (scene: { view: 'inner' | 'outer'; selectedLocationId: string | null }) => void }) {
  // Launch sequence state lives here so it's scoped to the fab screen
  // Dev-only: `?launchscene=1` mounts the launch sequence so it can be rendered headless.
  const [launchPending, setLaunchPending] = useState(() =>
    process.env.NODE_ENV !== 'production' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('launchscene'))
  const launchAutoReturnTimer = useRef<number | null>(null)
  useEffect(() => {
    if (screen !== 'hub') return
    let cancelled = false
    let idleId: number | undefined
    let timer: number | undefined
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number
      cancelIdleCallback?: (id: number) => void
    }
    const seen = new Set(performance.getEntriesByType('resource').map(entry => entry.name))
    navigator.serviceWorker?.controller?.postMessage({ type: 'CACHE_URLS', urls: FLIGHT_ASSET_URLS })
    const schedule = (index: number) => {
      if (cancelled || index >= ALL_SCREEN_LOADERS.length) return
      // Spread optional downloads and module evaluation across idle periods.
      timer = window.setTimeout(() => {
        const warm = () => {
          if (cancelled) return
          void ALL_SCREEN_LOADERS[index]().catch(() => {}).then(() => {
            if (cancelled) return
            const urls = performance.getEntriesByType('resource').map(entry => entry.name)
              .filter(url => !seen.has(url))
              .filter(url => { try { return new URL(url).pathname.startsWith('/_next/static/') } catch { return false } })
            urls.forEach(url => seen.add(url))
            navigator.serviceWorker?.controller?.postMessage({ type: 'CACHE_URLS', urls })
            schedule(index + 1)
          })
        }
        if (idleWindow.requestIdleCallback) idleId = idleWindow.requestIdleCallback(warm, { timeout: 5000 })
        else warm()
      }, index === 0 ? 1500 : 300)
    }
    schedule(0)
    return () => { cancelled = true; window.clearTimeout(timer); if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId) }
  }, [screen])
  // A saved run whose mission or target is gone shows as a craft in the sky that can never be
  // resumed. Give the live catalog time to arrive, then clear it (no penalty). A run that can be
  // resolved but lost its ids gets them back.
  const gameRef = useRef(game)
  gameRef.current = game
  useEffect(() => {
    if (screen !== 'hub' || !game.hydrated || !game.player.activeMission) return
    const timer = window.setTimeout(() => {
      const now = gameRef.current
      if (!now.player.activeMission || !navigator.onLine) return
      const found = resolveRun(now.player, { missionId: now.missionId, targetId: now.targetId }, now.catalog)
      if (found?.mission && found.target) {
        if (!now.missionId) now.setMissionId(found.missionId)
        if (!now.targetId && found.targetId) now.setTargetId(found.targetId)
        return
      }
      const details = {
        source: 'hub',
        missionId: now.missionId ?? null,
        targetId: now.targetId ?? null,
        runMissionId: now.player.activeMission.id,
        runLabel: now.player.activeMission.label,
        missionPhase: now.player.missionPhase ?? null,
        missionFound: !!found?.mission,
        targetFound: !!found?.target,
        cargoKinds: Object.keys(now.player.miningCargoInProgress ?? {}).length,
      }
      console.warn('mission run unrecoverable, clearing', JSON.stringify(details))
      captureGameEvent('mission_run_discarded', details)
      now.abandonMission({ confirmed: true, waivePenalty: true })
      now.addToast('A mission run that lost its data was cleared.', 'warn')
    }, 12000)
    return () => window.clearTimeout(timer)
  }, [screen, game.hydrated, game.player.activeMission?.id, game.player.missionRunId])
  const handleLaunch = useCallback(() => setLaunchPending(true), [])
  const handleLaunchComplete = useCallback(() => {
    setLaunchPending(false)
    game.onLaunch()
    // Let ignition and the opening flight play, then return to Base where the
    // flight ticker and manual jump-in remain available.
    if (launchAutoReturnTimer.current != null) window.clearTimeout(launchAutoReturnTimer.current)
    launchAutoReturnTimer.current = window.setTimeout(() => {
      launchAutoReturnTimer.current = null
      const current = gameRef.current
      if (current.screen === 'flight' && current.player.missionPhase === 'transit') current.go('hub')
    }, 7000)
  }, [game.onLaunch])
  const rocketDisplay = rocketDisplayForConfig(game.rocket)
  // One destination rule for the whole flight: a delivery leg shows its berth, a
  // return leg always shows Earth (never the body the player just left).
  const transitTarget = transitDestination(game.catalog.targets, {
    targetId: game.targetId,
    deliveryTargetId: game.deliveryTargetId,
    headingToDelivery: !!game.player.headingToDelivery,
    returningToEarth: !!game.player.returningToEarth,
  }) ?? game.target
  // Debrief should attribute the Earth-return leg to the ship's last waypoint —
  // for two-leg "mine then deliver" missions that's the delivery target, not
  // the original mining site, otherwise the delivery stop reads as if it never happened.
  const debriefOriginTarget = game.mission?.deliveryTargetId
    ? game.catalog.targets.find(t => t.id === game.mission!.deliveryTargetId) ?? game.target
    : game.target
  const deliveryTargetName = game.mission?.deliveryTargetId
    ? game.catalog.targets.find(t => t.id === game.mission!.deliveryTargetId)?.name
    : undefined
  // For the debrief Route chip specifically: debriefOriginTarget above is
  // deliberately the delivery target (last waypoint), so the Route display
  // needs the actual mining site's name separately, resolved from
  // mission.targetId rather than reusing debriefOriginTarget (KES-352 —
  // this rendered as "deliveryTarget -> deliveryTarget" before this fix).
  const originTargetName = game.mission?.deliveryTargetId
    ? game.catalog.targets.find(t => t.id === game.mission!.targetId)?.name
    : undefined

  // The retired agency tutorial no longer changes mining costs or adds
  // tutorial-only targeting cues to the new exploration flow.
  const trainingMiningTry = false

  useEffect(() => {
    // First run starts on the map with the Moon as the only unlocked body.
    // Older fresh accounts may have persisted the previous eager unlock, so
    // repair that state until they have actually flown or charted something.
    const untouchedStart = game.player.missionsDone === 0
      && (game.player.completedMissions?.length ?? 0) === 0
      && !game.player.hasLanded
      && !game.player.planetScanSatelliteLaunchedAt
      && !game.player.activeMission
      && !game.player.activeScan
      && Object.keys(game.player.chartedBodies ?? {}).length === 0
      && Object.keys(game.player.probes ?? {}).length === 0
    if (game.hydrated && untouchedStart && (game.player.explorationUnlocked || game.player.placed.length === 0)) {
      game.setPlayer(current => ({
        ...current,
        explorationUnlocked: false,
        agencyUnlocks: mergeAgencyUnlocks(current.agencyUnlocks, constructionUnlocks({ ...current, placed: [...STARTER_BASE_PLACED] })),
        placed: current.placed.length ? current.placed : [...STARTER_BASE_PLACED],
        placementPlots: Object.keys(current.placementPlots ?? {}).length ? current.placementPlots : { ...STARTER_BASE_PLOTS },
      }))
    }
    // Build placement is a valid destination from Hub and instrument
    // screens. It has its own back
    // action, so a returning player must be allowed to open it and place a
    // newly unlocked structure.
  }, [screen, game.hydrated, game.player.placed.length, game.player.missionsDone, game.player.explorationUnlocked, game.player.hasLanded, game.player.planetScanSatelliteLaunchedAt, game.player.activeMission, game.player.activeScan, game.player.completedMissions?.length, game.player.chartedBodies, game.player.probes, game.mission, game.target, game.go, game.setPlayer])


  switch (screen) {
    case 'missions':
      return (
        <MissionSetupRoutes
          screen="missions"
          game={game}
          onMapSceneChange={onMapSceneChange}
          rocketDisplay={rocketDisplay}
          launchPending={launchPending}
          onTransferToLaunchpad={game.onTransferToLaunchpad}
          onLaunch={handleLaunch}
          onLaunchComplete={handleLaunchComplete}
        />
      )
    case 'hub': {
      const hub = (
        <HubScreen
          player={game.player}
          clients={game.catalog.clients}
          rocket={game.rocket}
          onUpdatePlayer={game.setPlayer}
          onResumeFlight={() => game.go(missionResumeScreen(game.player))}
          onResumeRun={game.resumeMissionRun}
          onAbandonMission={game.abandonMission}
          targets={game.catalog.targets}
          rocketVariant={rocketModelForConfig(game.rocket).tier >= 2 ? 'prospector' : 'explorer'}
          onboardingActive={onboardingActive}
          coachVisible={coachVisible}
          onOpenScene={s => {
            if (s === 'missions') { game.goToMissions(); return }
            game.go(s)
          }}
          onDismissHubPrompt={key => game.setPlayer(current => dismissHubPrompt(current, key))}
          onFocusBuilding={building => {
            if (building === 'control-station') return game.go('mission-history')
            // The workshop is a building screen in its own right. Mission setup
            // can be started from there when the player is ready.
            if (building === 'hangar') return game.go('hangar')
            if (building === 'deep-space-telescope') return game.go('hub')
            if (building === 'missions') {
              // A run in flight does NOT bounce the player away from the
              // Mission Board — they may reasonably want
              // to browse/plan the next contract while a leg is in flight.
              // The Hub resume banner and MissionTicker already cover getting
              // back into the active mission, so the Board doesn't need to
              // also gate on it (KES-262).
              return game.goToMissions()
            }
          }}
          onServiceLaunchpad={game.serviceLaunchpad}
          onOpenEvents={eventId => {
            // Open the named event directly; its primary action starts or continues the mission.
            requestMissionBoardEvent(eventId ?? liveShowerChain(Date.now())?.eventId ?? 'orionids-2026')
            game.goToMissions()
          }}
        />
      )
      return hub
    }

    case 'surface-silo':
      return <SurfaceSiloPanel
        stash={game.player.stash}
        agencyLevels={game.player.agencyLevels}
        onClose={() => game.go('hub')}
      />

    case 'mission-history':
      // Mission Log is its own page with its own panel, not a tray over the Base.
      return (
          <MissionHistoryScreen
            records={game.player.completedMissions ?? []}
            clients={game.catalog.clients}
            targets={game.catalog.targets}
            missions={game.catalog.missions}
            player={game.player}
            onNewMission={() => { requestMissionBoardTab('contracts'); game.goToMissions() }}
            onResumeMission={game.player.activeMission ? () => game.go(missionResumeScreen(game.player)) : undefined}
            onBack={() => game.goBack('hub')}
          />
      )

    case 'targets':
    case 'rocket-buy':
    case 'fab':
      return (
        <MissionSetupRoutes
          screen={screen}
          game={game}
          onMapSceneChange={onMapSceneChange}
          rocketDisplay={rocketDisplay}
          launchPending={launchPending}
          onTransferToLaunchpad={game.onTransferToLaunchpad}
          onLaunch={handleLaunch}
          onLaunchComplete={handleLaunchComplete}
        />
      )

    case 'flight':
    case 'landing':
    case 'mining':
    case 'delivery':
    case 'debrief':
      if (!transitTarget || !debriefOriginTarget) {
        return (
          <div className="game-screen theme-blueprint" data-testid="mission-operation-recovery" role="status" style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
            <div style={{ maxWidth: 520, padding: 24, color: 'var(--ln-blueprint-ink)', background: 'var(--ln-blueprint-paper)', border: '2px solid var(--ln-blueprint-ink)', textAlign: 'center' }}>
              <p style={{ margin: '0 0 16px' }}>The flight details are still loading.</p>
              <button type="button" className="ln-btn ln-btn--primary" onClick={() => game.go('missions')}>Back to missions</button>
            </div>
          </div>
        )
      }
      return (
        <MissionOperationRoutes
          screen={screen}
          game={game}
          trainingMiningTry={trainingMiningTry}
          transitTarget={transitTarget}
          debriefOriginTarget={debriefOriginTarget}
          deliveryTargetName={deliveryTargetName}
          originTargetName={originTargetName}
          rocketDisplay={rocketDisplay}
        />
      )

    case 'hangar': {
      return <AgencyWorkshopScreen game={game} onBack={onBackFromHangar} />
    }

    case 'tess-discovery':
      return (
        <PlanetHuntersScreen
          player={game.player}
          visualCandidate={game.visualFixture === 'tess' ? VISUAL_TESS_CANDIDATE : undefined}
          onBack={() => game.goBack('hub')}
          onOpenProgram={() => { requestMissionBoardTab('program'); game.goToMissions() }}
          onClassify={game.classifyPlanetHunter}
          onReconcile={game.reconcilePlanetHunterReceipts}
          onAim={game.aimPlanetHunterTelescope}
        />
      )


    default:
      return null
  }
}
