'use client'

import { constructionUnlocks, mergeAgencyUnlocks } from '@/lib/agency/construction-translation'

import { hasAgencyUnlock } from '@/lib/agency/construction-translation'

import { rocketPadLevel } from '@/lib/data/rockets'
import { useEffect, useState, useCallback, useRef } from 'react'
import dynamic from 'next/dynamic'
import { useGame } from '@/game-context'
import { ROCKET_MODELS, rocketDisplayForConfig, rocketModelForConfig, } from '@/lib/data'
import { agencyRocket } from '@/lib/rockets'
import { currentTrainingTry } from '@/lib/systems/FlightPlanSystem'
import type { Screen } from '@/lib/game-types'
// IntroScreen and HubScreen are the two most likely first paints (cold start
// and post-onboarding default), so they stay in the main bundle. Every other
// screen below is code-split with next/dynamic — the switch below only ever
// renders one of them at a time, so there's no reason to ship all ~20
// screens' JS on the very first load.
import IntroScreen from '@/components/game/screens/IntroScreen'
import { FLIGHT_ASSET_URLS } from '@/lib/offline/flight-assets'
import { SurfaceSiloPanel } from '@/components/game/hub/SurfaceSiloPanel'
import BaseNextFlight from '@/components/game/hub/BaseNextFlight'
import { STARTER_BASE_PLACED, STARTER_BASE_PLOTS } from '@/lib/data/starter-base'
import HubScreen from '@/components/game/screens/HubScreen'

const ScreenLoading = () => (
  <div className="game-screen-loading" role="status" aria-label="Loading screen">
    <span>LOADING</span>
  </div>
)

const loadMissionSetupRoutes = () => import('@/components/game/MissionSetupRoutes')
const loadMissionOperationRoutes = () => import('@/components/game/MissionOperationRoutes')
const loadMissionPlannerScreen = () => import('@/components/game/screens/MissionPlannerScreen')
const loadLaunchpadScreen = () => import('@/components/game/screens/LaunchpadScreen')
const loadMissionHistoryScreen = () => import('@/components/game/screens/MissionHistoryScreen')
const loadNarrativeLedgerScreen = () => import('@/components/game/screens/NarrativeLedgerScreen')
const loadPlanetHuntersScreen = () => import('@/components/game/screens/PlanetHuntersScreen')

// Every lazy screen chunk. The hub imports all of them once while online so
// the service worker can keep them; otherwise a screen first opened offline
// has no script to load and renders blank.
const ALL_SCREEN_LOADERS = [
  loadMissionSetupRoutes, loadMissionOperationRoutes, loadMissionPlannerScreen, loadLaunchpadScreen,
  loadMissionHistoryScreen, loadNarrativeLedgerScreen, loadPlanetHuntersScreen,
]

const MissionSetupRoutes = dynamic(loadMissionSetupRoutes, { loading: ScreenLoading })
const MissionOperationRoutes = dynamic(loadMissionOperationRoutes, { loading: ScreenLoading })
const MissionPlannerScreen = dynamic(loadMissionPlannerScreen, { loading: ScreenLoading })
const LaunchpadScreen = dynamic(loadLaunchpadScreen, { loading: ScreenLoading })
const MissionHistoryScreen = dynamic(loadMissionHistoryScreen, { loading: ScreenLoading })
const NarrativeLedgerScreen = dynamic(loadNarrativeLedgerScreen, { loading: ScreenLoading })
const PlanetHuntersScreen = dynamic(loadPlanetHuntersScreen, { loading: ScreenLoading })
import { enqueueSurvey } from '@/lib/surveys'
import { requestMissionBoardEvent, requestMissionBoardSite, requestMissionBoardTab } from '@/lib/mission-board-nav'
import { captureGameEvent } from '@/lib/posthog'
import { dismissHubPrompt } from '@/lib/hub-prompts'
import { missionResumeScreen } from '@/lib/mission-resume'
import { resolveRun } from '@/lib/systems/RunRecovery'
import { isSettledMissionRun } from '@/lib/systems/MissionRunLifecycle'
import { sceneParametersForScreen } from '@/lib/game-scenes'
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
  // Retired screens can still occur in old links or saves; keep their data intact.
  if (['instrument-hub', 'asteroid-discovery', 'saturn-storm-search', 'radio-meteors', 'probe-scan', 'probe-watch', 'sky-pointing', 'community-research'].includes(props.screen)) props = { ...props, screen: 'hub' }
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
  return (
    <SceneTransition sceneKey={scene.kind}>
      {/* SSL-35 / SSL-452: every screen renders inside the shared frame,
          labelled with the layout type its route maps to in GAME_ROUTES. */}
      <SurfaceLayout scene={parentScene}>
        {missionInstance
          ? <MissionBody definition={missionInstance.frontmatter} sceneKind={parentScene.kind} parameters={missionInstance.parameters}><ScreenBody {...props} onMapSceneChange={updateMapScene} /></MissionBody>
          : <ScreenBody {...props} onMapSceneChange={updateMapScene} />}
      </SurfaceLayout>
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
  useEffect(() => {
    if (screen !== 'hub') return
    const warmCommonDestinations = () => {
      const seen = new Set(performance.getEntriesByType('resource').map(entry => entry.name))
      void Promise.allSettled(ALL_SCREEN_LOADERS.map(load => load())).then(() => {
        const controller = navigator.serviceWorker?.controller
        if (!controller) return
        const urls = performance.getEntriesByType('resource')
          .map(entry => entry.name)
          .filter(url => !seen.has(url))
          .filter(url => { try { return new URL(url).pathname.startsWith('/_next/static/') } catch { return false } })
        controller.postMessage({ type: 'CACHE_URLS', urls: [...FLIGHT_ASSET_URLS, ...urls] })
      })
    }
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (idleWindow.requestIdleCallback) {
      const idleId = idleWindow.requestIdleCallback(warmCommonDestinations, { timeout: 1500 })
      return () => idleWindow.cancelIdleCallback?.(idleId)
    }
    const timer = globalThis.setTimeout(warmCommonDestinations, 600)
    return () => globalThis.clearTimeout(timer)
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
  }, [game.onLaunch])
  const rocketDisplay = rocketDisplayForConfig(game.rocket)
  const transitTarget = game.player.headingToDelivery && game.deliveryTargetId
    ? game.catalog.targets.find(t => t.id === game.deliveryTargetId) ?? game.target
    : game.target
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

  // Flight Plan supersedes the retired coach sequence. Keep the contextual
  // mining seam tied to the active try rather than the legacy coach state.
  const trainingMiningTry = currentTrainingTry(game.player.flightPlan) === 'mining'

  useEffect(() => {
    // The Build tab is a Free Ops entry point. Keep the onboarding assembly
    // flow reachable only when it has a real mission context; a bare/deep
    // linked fab route must never show a prefilled rocket.
    if (screen === 'fab' && !game.player.freeOperations && (!game.mission || !game.target)) game.go('hub')
    // A brand-new account has no base yet: send it to the intro (choose a site, then place the launchpad) instead of an empty field
    // whose coach says "Tap the tower". Wait for the remote save first so a returning player on a new device is not sent back.
    if (screen === 'hub' && game.hydrated && game.player.placed.length === 0 && game.player.missionsDone === 0 && !game.player.freeOperations) game.go('intro')
    // Build placement is a valid destination from Hub, Academy, instrument
    // screens, and the Launchpad availability panel. It has its own back
    // action, so a returning player must be allowed to open it and place a
    // newly unlocked structure.
  }, [screen, game.hydrated, game.player.placed.length, game.player.missionsDone, game.player.freeOperations, game.player.hasLanded, game.mission, game.target, game.go])


  switch (screen) {
    case 'intro':
      return (
        <IntroScreen
          onBegin={(biome, accent) => {
            // A game with no base yet (an old empty save) gets the starter Base now. Nobody places buildings.
            game.setPlayer(current => ({
              ...current,
              ...(biome ? { earthBiome: biome, earthBiomeChosenAt: Date.now() } : {}),
              ...(accent ? { agencyAccent: { id: accent, updatedAt: Date.now() } } : {}),
              ...(current.placed.length === 0 ? { freeOperations: true, agencyUnlocks: mergeAgencyUnlocks(current.agencyUnlocks, constructionUnlocks({ ...current, placed: [...STARTER_BASE_PLACED] })), placed: [...STARTER_BASE_PLACED], placementPlots: { ...STARTER_BASE_PLOTS } } : {}),
            }))
            // The solar system is the agency's home; Earth opens the Base.
            game.go('missions')
          }}
          returning={game.player.missionsDone > 0 || game.player.placed.length > 0}
          missionsDone={game.player.missionsDone}
          totalEarned={game.player.francs}
          awaitingRemoteState={!game.hydrated || game.awaitingRemoteState}
          savedBiome={game.player.earthBiome}
        />
      )

    case 'hub': {
      const hub = (
        <HubScreen
          nextFlight={onService => <BaseNextFlight game={game} onService={onService} />}
          player={game.player}
          onUpdatePlayer={game.setPlayer}
          targets={game.catalog.targets}
          rocketVariant={rocketModelForConfig(game.rocket).tier >= 2 ? 'prospector' : 'explorer'}
          onboardingActive={onboardingActive}
          coachVisible={coachVisible}
          onOpenScene={s => {
            if (s === 'missions') { game.goToMissions(); return }
            if (s === 'launchpad') { game.openLaunchpad(); return }
            game.go(s)
          }}
          onDismissHubPrompt={key => game.setPlayer(current => dismissHubPrompt(current, key))}
          onFocusBuilding={building => {
            if (building === 'control-station') return game.go('mission-history')
            // Mission first: the hangar opens on its rocket choice only once a mission and
            // destination are set up. Otherwise it starts at the contract board.
            if (building === 'hangar') return game.mission && game.target ? game.go('hangar') : game.goToMissions()
            if (building === 'deep-space-telescope') return game.go('hub')
            if (building === 'missions') {
              // Unlike Launchpad below, a run in flight does NOT bounce the
              // player away from the Mission Board — they may reasonably want
              // to browse/plan the next contract while a leg is in flight.
              // The Hub resume banner and MissionTicker already cover getting
              // back into the active mission, so the Board doesn't need to
              // also gate on it (KES-262).
              if (game.player.pendingLaunch) return game.go('fab')
              return game.goToMissions()
            }
            if (building === 'launchpad') {
              // The physical building opens the Launchpad scene even while a
              // mission is active. Resuming flight is an explicit footer
              // action on that scene, not an accidental consequence of
              // clicking the building.
              if (game.player.pendingLaunch) return game.go('fab')
              // The Launchpad building opens the pad scene. Contracts, the
              // program chain and events live on the Mission Board.
              return game.openLaunchpad()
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

    case 'missions':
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
              <button type="button" onClick={() => game.go('missions')} style={{ minHeight: 44, padding: '0 16px', color: 'var(--ln-blueprint-paper)', background: 'var(--ln-blueprint-blue)', border: '2px solid var(--ln-blueprint-ink)', font: '800 14px var(--ln-font-display)', letterSpacing: '.08em', textTransform: 'uppercase' }}>Back to missions</button>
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

    case 'mission-planner':
      return <MissionPlannerScreen
          onScan={id => { requestMissionBoardSite('free', id); game.go('missions') }} player={game.player} catalog={game.catalog} initialPlan={game.mission?.customPlan}
        onBack={() => game.go('missions')}
        onSave={plan => game.setPlayer(player => ({ ...player, missionPlans: { ...player.missionPlans, [plan.id]: plan } }))}
        onReview={id => game.onPickMission(id)} />
    case 'rocket-workshop':
    case 'hangar': {
      const rocket = agencyRocket(game.player)
      const next = ROCKET_MODELS.find(model => !model.locked && model.tier > rocket.tier)
      return <section className="game-screen theme-blueprint agency-hangar">
        <div>
          <h1>Agency rocket</h1>
          <img src={rocket.img} alt="" />
          <h2>{rocket.name}</h2>
          <p>Capacity {rocket.stats.cargo} · Range {rocket.stats.maxOrbit}</p>
          {next && <p>{next.name} unlocks after {next.missionsRequired} completed missions with launchpad level {rocketPadLevel(next)}. Completed: {game.player.missionsDone}.</p>}
          <button onClick={() => { game.reviewAgencyRocket(); return game.mission && game.target && !game.player.activeMission ? game.go('fab') : game.goToMissions() }}> {game.mission && game.target && !game.player.activeMission ? 'Review mission' : 'Mission Board'}</button>
          <button onClick={onBackFromHangar ?? game.returnFromHangar}>Back</button>
        </div>
      </section>
    }

    case 'tess-discovery':
      return <PlanetHuntersScreen player={game.player} onBack={() => game.go('hub')} onLaunch={() => { requestMissionBoardTab('program'); game.goToMissions() }} onClassify={game.classifyPlanetHunter} />

    case 'narrative-ledger':
      return <NarrativeLedgerScreen onBack={() => game.goBack()} />

    case 'launchpad':
      {
        const currentRunKey = game.player.activeMission
          ? (game.player.missionRunId ?? `${game.player.activeMission.id}:${game.player.transitStartedAt ?? 'current'}`)
          : null
        const activeSettled = !!game.player.activeMission && isSettledMissionRun(game.player, {
          runId: game.player.missionRunId,
          missionId: game.player.activeMission.id,
          targetId: game.targetId,
          launchedAt: game.player.transitStartedAt,
        })
        const missionRuns = [
          ...(game.player.activeMission && currentRunKey && !activeSettled ? [{
            key: currentRunKey,
            label: game.player.activeMission.label,
            phase: game.player.missionPhase ?? 'transit',
          }] : []),
          ...(game.player.pausedMissionRuns ?? [])
            .filter(run => !isSettledMissionRun(game.player, {
              runId: run.missionRunId,
              missionId: run.missionId,
              targetId: run.targetId,
              launchedAt: run.transitStartedAt,
            }))
            .map(run => ({
              key: run.key,
              label: run.activeMission.label,
              phase: run.missionPhase ?? 'transit',
            })),
        ]
      return (
        <LaunchpadScreen
          onBack={() => game.goBack()}
          onPick={id => { game.onPickMission(id) }}
          onViewContracts={() => game.goToMissions()}
          onLaunchpadAction={() => {
            if (game.player.pendingLaunch) return game.go('fab')
            game.goToMissions()
          }}
          missionMenuOpen={game.launchpadMissionMenuOpen}
          onMissionMenuOpenChange={game.setLaunchpadMissionMenuOpen}
          onResumeMission={game.player.activeMission && !activeSettled ? () => {
            captureGameEvent('mission_resumed', { mission_phase: game.player.missionPhase ?? 'transit' })
            enqueueSurvey('lnm_resume_mission', 1200)
            game.go(missionResumeScreen(game.player))
          } : undefined}
          missionRuns={missionRuns}
          onResumeMissionRun={key => {
            if (key === currentRunKey) {
              game.go(missionResumeScreen(game.player))
              return
            }
            game.resumeMissionRun(key)
          }}
          onOpenSiloBuild={() => game.go('hub')}
          onAbandonMission={game.player.activeMission && !activeSettled ? () => game.abandonMission({ confirmed: true }) : undefined}
          missionsDone={game.player.missionsDone}
          freeOperations={game.player.freeOperations}
          hydrated={game.hydrated}
          catalog={game.catalog}
          player={game.player}
          rocketImageSrc={rocketDisplay.img}
          selectedRocketName={rocketDisplay.name}
          mission={game.mission ? { title: game.mission.title } : null}
          target={game.target}
          rocket={game.rocket}
          hasStagedRocket={game.player.stagedRockets?.some(vehicle => vehicle.id === game.player.selectedStagedRocketId && vehicle.location === 'launchpad') ?? false}
          onRequestLaunch={() => {
            const vehicle = game.player.stagedRockets?.find(candidate => candidate.id === game.player.selectedStagedRocketId)
            if (!vehicle || vehicle.location !== 'launchpad') {
              // A default config is only a design preview. Never turn the
              // launch CTA into an implicit rocket purchase.
              game.go('hangar')
              return
            }
            handleLaunch()
          }}
          launching={launchPending}
          onLaunchComplete={handleLaunchComplete}
        />
      )
      }

    default:
      return null
  }
}
