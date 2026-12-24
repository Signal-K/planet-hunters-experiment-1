import { snapshotActiveMission, isLegacyClientRun } from '@/lib/release-route-recovery'
import { releaseStateRouteAllowed, releaseRouteAllowed, RELEASE_REGION_LOCK } from '@/lib/inner-system'
import { communityWorlds } from '@/lib/agency/community'
import { recordAgencyLaunch } from '@/lib/agency/fleet'
import { agencyTier } from '@/lib/agency/construction-translation'
import { loadPlannedCargo, missionForSavedPlan, planCargoManifest } from '@/lib/mission-planner'
import { supportsMissionAtTarget } from '@/lib/data/mission-locations'
import { MISSION_ORBIT_MS } from '@/lib/data/flight'
import { isDiscoveryMission, type StampKind } from '@/lib/research/stamps'
import { stampPlayer, writePlayer, writeResearchStamp } from '@/lib/game-state-write'
import { communityBonusRate } from '@/lib/research/marketplace'
import { padNeedsService } from '@/lib/data/building-levels'
import { activeStagedRocket, assembledVehicleFromStaged, launchVehicle, pinStagedLoadout, vehiclePurchaseBlock, vehicleReadiness } from '@/lib/launchpad/vehicle'
import { reassignCompatibleStagedRocket, reaimStagedRocket, stagedRocketSupportsMission } from '@/lib/launchpad/stage-reuse'
import { canPickMissionFromScreen } from '@/lib/game-route'
import { asLoadout } from '@/lib/launchpad/rocketBuilder'
import { useCallback, useRef } from 'react'
import {
  ROCKET_MODELS, rocketModelForConfig, travelDurationMs, suggestBuild,
  rocketConfigForModel,
  isOwnProgramMission,
  isFreeHaulMission,
  isOrionidsEventMission,
  artifactNarrativeEligible,
  missionTypePrimer,
} from '@/lib/data'
import { applyMiningDone, applyReturnArrived } from '@/lib/systems/MiningSystem'
import { settleRoverDispatch } from '@/lib/systems/RoverDispatchSystem'
import { dispatchRoverToOutpost, settleMiningSettlements } from '@/lib/systems/MiningSettlementSystem'
import { applyPartsStored, applyDeliveryArrived, applyDeliveryUnloadComplete } from '@/lib/systems/DeliverySystem'
import { applyLandingTouchdown, applyRedockComplete } from '@/lib/systems/LandingSystem'
import { applyAssembleFabricatedRocket, applyFabricateRocketPart, applyFreeHaulStore, applyPurchaseRocket, applyRocketStageRecovery, rocketPurchaseRefusal } from '@/lib/systems/EconomySystem'
import { agencyTargets } from '@/lib/rockets'
import { applyConstructionCompletion } from '@/lib/systems/ConstructionSystem'
import { enqueueSurvey, isRepeatSurveyEligible, getMilestoneSurveyVariant } from '@/lib/surveys'
import { captureExplorationUnlocked, captureGameEvent } from '@/lib/posthog'
import type { Catalog } from '@/lib/catalog'
import { missionResumeScreen } from '@/lib/mission-resume'
import type { GameState, Player, MissionRunSnapshot, StagedRocket } from '@/lib/game-types'
import { placeProbe } from '@/lib/probes/survey-probe'
import { completeChainRun, getShowerChain } from '@/lib/orionids/chain'
import { badgeTierFor, grantBadge, isOrionidsWindow } from '@/lib/data/sky-events'
import { grantBadgesForActivity, skyEventNow, grantWswBadge, wswMissionTypeFor, type SkyActivityKind, type WswMissionType } from '@/lib/data'
import { isDevLauncherEnabled } from '@/lib/devAccess'
import type { Mission, Target } from '@/lib/data'
import type { Toast } from '@/components/ui/ToastLayer'
import { applyStartScan, applyCaptureScan, applyAimScan, applyResolveScan, missionNeedsScan } from '@/lib/systems/SurveyScanSystem'
import { hasFlybyMission, isLocationClientMission, missionLocationGate, missionPickGate } from '@/lib/mission-order'
import { applyGainResearchXP, applyUnlockBlueprint } from '@/lib/systems/ProgressionSystem'
import { applyMissionCompletionResearchXP } from '@/lib/systems/MissionCompletionSystem'

import { grantOrionidsPlanetFind } from '@/lib/orionids/finds'
import { applyClientSale } from '@/lib/client-sales'
import type { GamePersistence } from '@/lib/contexts/useGamePersistence'
import { isAgencyLaunch } from '@/lib/agency/programme'
import { serviceCraft } from '@/lib/agency/condition'
import { applyLaunchCatch, combineFragments, redeemFragments, FRAGMENT_REDEEM_BATCH, FRAGMENTS_PER_FIREBALL } from '@/lib/orionids/fragments'
import { explorationUnlockedByProgression } from '@/lib/systems/AgencyOnboardingSystem'
import { clearActiveRunPlayer, isSettledMissionRun, missionRunIdForCompletion } from '@/lib/systems/MissionRunLifecycle'
import { applyHomeSplit, clientDemand, clientPayout, type HomeSplit } from '@/lib/systems/HomeDeliverySystem'
import { completeFlightPlanEvent, earnsTrainingReplayReward, TRAINING_REPLAY_REWARD } from '@/lib/systems/FlightPlanSystem'
import { SELF_DIRECTED_MISSION_SEQUENCE } from '@/lib/data/mission-generator'
import { ORIONIDS_NIGHT_RUN_ID, showerRunMission } from '@/lib/data/missions'
import { showerForRunMission } from '@/lib/data/showers'
import { onlineTelescopes } from '@/lib/research/paths'
import { EARTH_BASE_SCOPE } from '@/lib/scene-scope'
import { debriefExitScreen, type DebriefExitId } from '@/lib/debrief-exits'
import { settleShowerRun, showerRunFilled, startShowerRun, withoutShowerFragments } from '@/lib/orionids/shower-run'
import { requestMissionBoardTab } from '@/lib/mission-board-nav'

// 42s/orbit-unit — a ~65% cut from the original 2min/unit pace (KES-262):
// full round trips were running long enough that players felt locked out of
// the game for the whole leg.
const ORBIT_MS_PER_UNIT = MISSION_ORBIT_MS
const INTRO_TRANSIT_MS = 18_000
interface GameLoopOpts {
  stateRef: React.RefObject<GameState>
  setState: React.Dispatch<React.SetStateAction<GameState>>
  catalog: Catalog
  addToast: (message: string, kind?: Toast['kind'], options?: { sticky?: boolean }) => void
  persistence: GamePersistence
}


function selectStagedRocket(state: GameState, vehicle: StagedRocket): GameState {
  return {
    ...state,
    rocket: vehicle.rocket,
    player: {
      ...state.player,
      pendingLaunch: true,
      pendingRocketId: vehicle.rocketId,
      pendingRocketLocation: vehicle.location,
      pendingRocketSource: vehicle.source,
      selectedStagedRocketId: vehicle.id,
    },
  }
}

/** Drop a previous job's selection when the new job has no staged vehicle of its own. */
function clearStagedSelection(state: GameState): GameState {
  return {
    ...state,
    player: {
      ...state.player,
      pendingLaunch: false,
      pendingRocketId: undefined,
      pendingRocketLocation: undefined,
      pendingRocketSource: undefined,
      selectedStagedRocketId: undefined,
    },
  }
}

function missionById(s: GameState, catalog: Catalog, id: string | null): Mission | null {
  if (!id) return null
  return catalog.missions.find(m => m.id === id) ?? s.player.dailyClientPool?.missions.find(m => m.id === id) ?? null
}

/** Shared by the Map step and the one-screen setup: lock a target in and move on to the rocket. */
function pickTargetState(s: GameState, catalog: Catalog, id: string): GameState {
  const mission = missionById(s, catalog, s.missionId)
  const target = catalog.targets.find(t => t.id === id) ?? null
  if (!mission || !target) return s
  if (!agencyTargets(mission, catalog, s.player).some(item => item.id === id)) return s
  const next = suggestBuild({ mission, target, missionsDone: s.player.missionsDone, launchpadLevel: agencyTier(s.player, 'launch'), parts: catalog.parts })
  // SSL-450: Change never strands a rocket. A compatible paid rocket is reused
  // and re-aimed at the new destination; one that cannot fly there stays put.
  const reuse = reassignCompatibleStagedRocket(s, mission, target, catalog)
  const stagedVehicle = reuse?.vehicle
  const setup = {
    ...(reuse?.state ?? s),
    targetId: id,
    rocket: stagedVehicle?.rocket ?? next,
    screen: stagedVehicle ? ('fab' as const) : ('rocket-buy' as const),
    doneSteps: { ...s.doneSteps, 3: true },
  }
  return stagedVehicle ? selectStagedRocket(setup, stagedVehicle) : clearStagedSelection(setup)
}

function finishQuickSetup(s: GameState, catalog: Catalog): GameState {
  let next = s
  if (next.screen === 'targets' && next.missionId) {
    const mission = missionById(next, catalog, next.missionId)
    if (!mission) return next
    const feasible = agencyTargets(mission, catalog, next.player)
    const pick = feasible.find(target => target.recommended) ?? feasible[0]
    if (!pick) return next
    next = pickTargetState(next, catalog, pick.id)
  }
  return next
}

/** The mission on the launch screen, including the scan target's runtime variant. */
function purchaseMission(s: GameState, catalog: Catalog): Mission | null {
  const base = missionById(s, catalog, s.missionId)
  if (!base) return null
  return base.id === 'story-planet-scan-satellite-launch' && s.targetId
    ? { ...base, targetId: s.targetId, title: `Launch scanning satellite to ${catalog.targets.find(target => target.id === s.targetId)?.name ?? 'destination'}` }
    : base
}

/**
 * Moves the selected vehicle to the launchpad; null when there is nothing to move.
 * A vehicle that rolls out takes the current Workshop fit with it, then keeps
 * that fit while it sits on the pad. `pinLoadout` is for the assembly bay: it
 * re-pins a vehicle that is already on the pad when the bay rolls it out again.
 */
function rollOutToPad(s: GameState, pinLoadout = false): GameState | null {
  const vehicle = activeStagedRocket(s.player, s.missionId, s.targetId)
  if (!vehicle) return null
  const fitted = pinLoadout || vehicle.location === 'hangar'
    ? pinStagedLoadout(vehicle, asLoadout(s.player.shipCustomizerParts))
    : vehicle
  const onPad = { ...fitted, location: 'launchpad' as const }
  return selectStagedRocket({
    ...s,
    doneSteps: { ...s.doneSteps, 8: true },
    player: { ...s.player, stagedRockets: s.player.stagedRockets?.map(candidate => candidate.id === vehicle.id ? onPad : candidate) },
  }, onPad)
}

/** Park a live sortie so another mission can be set up, or drop it when it was already collected. */
function parkOrDropActiveRun(state: GameState): GameState {
  if (!state.player.activeMission) return state
  const settled = isSettledMissionRun(state.player, {
    runId: state.player.missionRunId,
    missionId: state.player.activeMission.id,
    targetId: state.targetId,
    launchedAt: state.player.transitStartedAt,
  })
  const snapshot = settled ? null : snapshotActiveMission(state)
  const paused = (state.player.pausedMissionRuns ?? []).filter(run => !isSettledMissionRun(state.player, {
    runId: run.missionRunId,
    missionId: run.missionId,
    targetId: run.targetId,
    launchedAt: run.transitStartedAt,
  }))
  const pausedMissionRuns = snapshot
    ? [...paused.filter(run => run.key !== snapshot.key), snapshot]
    : paused
  return {
    ...state,
    lastCargo: null,
    deliveredCargo: null,
    missionId: null,
    targetId: null,
    deliveryTargetId: null,
    player: { ...clearActiveRunPlayer(state.player), pausedMissionRuns },
  }
}

function restoreMissionSnapshot(state: GameState, snapshot: MissionRunSnapshot): GameState {
  return {
    ...state,
    screen: missionResumeScreen(snapshot),
    missionId: snapshot.missionId,
    targetId: snapshot.targetId,
    deliveryTargetId: snapshot.deliveryTargetId,
    rocket: snapshot.rocket,
    lastCargo: snapshot.lastCargo,
    deliveredCargo: snapshot.deliveredCargo,
    player: {
      ...clearActiveRunPlayer(state.player),
      activeMission: snapshot.activeMission,
      missionRunId: snapshot.missionRunId,
      missionStartedAt: snapshot.missionStartedAt,
      missionPhase: snapshot.missionPhase,
      miningCargoInProgress: snapshot.miningCargoInProgress,
      miningLaserCharges: snapshot.miningLaserCharges,
      deliveryUnloadStartedAt: snapshot.deliveryUnloadStartedAt,
      landingStartedAt: snapshot.landingStartedAt,
      landingReturnStartedAt: snapshot.landingReturnStartedAt,
      arrivalAt: snapshot.arrivalAt,
      transitStartedAt: snapshot.transitStartedAt,
      missionRocketSource: snapshot.missionRocketSource,
      debriefPending: snapshot.debriefPending,
      cargoSettledOffworld: snapshot.cargoSettledOffworld,
      returningToEarth: snapshot.returningToEarth,
      headingToDelivery: snapshot.headingToDelivery,
      shipDestroyed: snapshot.shipDestroyed,
      homeDeliveryPending: snapshot.homeDeliveryPending,
      homeSettlement: snapshot.homeSettlement,
      solarCargoReturn: snapshot.solarCargoReturn,
      activeVehicle: snapshot.activeVehicle ? { ...snapshot.activeVehicle } : undefined,
    },
  }
}

// SSL-491: grant sky-event badges for an activity. Time comes from
// skyEventNow so dev/staging can override the date; production uses the clock.
const reportedBadges = new Set<string>()
function grantSkyBadges(player: Player, kind: SkyActivityKind, at: number): Player {
  const { player: next, granted } = grantBadgesForActivity(player, kind, at)
  for (const badge of granted) {
    const key = `${badge.eventId}:${badge.tier}`
    if (reportedBadges.has(key)) continue
    reportedBadges.add(key)
    captureGameEvent('badge_earned', { event_id: badge.eventId, tier: badge.tier, activity: kind })
    enqueueSurvey('lnm_badge_earned', 4000)
  }
  return next
}

// Our own World Space Week mission-type badges (wsw-badges.ts), same clock.
function grantWswBadges(player: Player, type: WswMissionType, at: number, startedAt?: number | null): Player {
  const { player: next, granted } = grantWswBadge(player, type, at, startedAt)
  if (granted) {
    const key = `${granted.eventId}:${granted.tier}`
    if (!reportedBadges.has(key)) {
      reportedBadges.add(key)
      captureGameEvent('badge_earned', { event_id: granted.eventId, tier: granted.tier, activity: type })
    }
  }
  return next
}

export function useGameLoop({ stateRef, setState, catalog, addToast, persistence }: GameLoopOpts) {
  const missionRunIdRef = useRef<string | null>(null)
  const setPlayer: React.Dispatch<React.SetStateAction<import('@/lib/game-types').Player>> = useCallback(
    (update) => setState(s => writePlayer(s, update)),
    [setState],
  )

  const setMissionId = useCallback((id: string | null) => {
    setState(s => ({ ...s, missionId: id }))
  }, [setState])

  const setTargetId = useCallback((id: string | null) => {
    setState(s => ({ ...s, targetId: id }))
  }, [setState])

  const setRocket = useCallback((r: import('@/lib/data').RocketConfig | ((prev: import('@/lib/data').RocketConfig) => import('@/lib/data').RocketConfig)) => {
    setState(s => ({
      ...s,
      rocket: typeof r === 'function' ? r(s.rocket) : r,
    }))
  }, [setState])

  const setLastCargo = useCallback((c: Record<string, number> | null) => {
    setState(s => ({ ...s, lastCargo: c }))
  }, [setState])

  const resumeMissionRun = useCallback((key: string) => {
    setState(s => {
      const selected = s.player.pausedMissionRuns?.find(run => run.key === key)
      if (!selected || isLegacyClientRun(selected.activeMission) || !releaseRouteAllowed(selected.targetId, selected.deliveryTargetId, selected.activeMission?.mission?.targetId, selected.activeMission?.mission?.deliveryTargetId, selected.activeMission?.mission?.customPlan?.targetId, selected.activeMission?.target?.id)) return s
      const currentRun = snapshotActiveMission(s)
      const currentSettled = !!currentRun && isSettledMissionRun(s.player, {
        runId: currentRun.missionRunId,
        missionId: currentRun.missionId,
        targetId: currentRun.targetId,
        launchedAt: currentRun.transitStartedAt,
      })
      const current = currentSettled ? null : currentRun
      const pausedMissionRuns = [
        ...(s.player.pausedMissionRuns ?? []).filter(run => run.key !== key),
        ...(current ? [current] : []),
      ]
      return restoreMissionSnapshot({
        ...s,
        player: { ...s.player, pausedMissionRuns },
      }, selected)
    })
  }, [setState])

  const onPickMission = useCallback((id: string, destinationId?: string, nextScreen?: 'workshop') => {
    // A launched run keeps its cargo and charges in pausedMissionRuns. Picking
    // another mission parks that run instead of replacing it. A collected run
    // is dropped, never parked, so it cannot be flown again.
    // Counterpart to mission_completed — without a started event, Trends/
    // Funnels can't tell "never picked a mission" apart from "picked one and
    // dropped off before finishing it".
    const entryShower = showerForRunMission(id)
    const entryMission = entryShower ? showerRunMission(entryShower.id) : null
    const pickedMission = catalog.missions.find(m => m.id === id)
      ?? stateRef.current.player.dailyClientPool?.missions.find(m => m.id === id)
      ?? missionForSavedPlan(stateRef.current.player.missionPlans?.[id], catalog)
      ?? entryMission
      ?? null
    if (pickedMission && isLocationClientMission(pickedMission)) { addToast('Client mining now runs from your outpost. Visit its Mining settlement.', 'warn'); return }
    // The planner, mission pick and launch all use the same location order. A
    // surface plan on a charted body needs the flyby before it can be
    // prepared, so name that step here instead of failing later at cargo load.
    const pickTargetId = destinationId ?? pickedMission?.targetId
      ?? (pickedMission && isLocationClientMission(pickedMission) ? agencyTargets(pickedMission, catalog, stateRef.current.player)[0]?.id : undefined)
    if (pickedMission && isLocationClientMission(pickedMission) && !pickTargetId) {
      addToast('Scan and land at a compatible client location before accepting.', 'warn')
      return
    }
    if (pickedMission?.targetId && destinationId && pickedMission.targetId !== destinationId
      && id !== 'story-planet-scan-satellite-launch' && id !== 'freeops-self-directed-mining') return
    // Workshop entry is only a shortcut into preparing this exact surface job,
    // not a generic hangar jump or an automatic rocket purchase.
    if (nextScreen === 'workshop' && (!id.startsWith('lander-') || !pickTargetId || pickTargetId !== destinationId)) return
    const pickGate = missionPickGate(stateRef.current.player, catalog, pickedMission, pickTargetId)
    if (pickGate) {
      addToast(pickGate.line, 'warn')
      return
    }
    if (pickedMission) {
      captureGameEvent('mission_started', {
        mission_id: id,
        mission_type: pickedMission.payload?.type ?? null,
        missions_done: stateRef.current.player.missionsDone,
      })
    }
    setState(s => {
      const isOrionidsEntry = !!entryShower
      if (!canPickMissionFromScreen(s.screen, isOrionidsEntry)) return s
      let mission = catalog.missions.find(m => m.id === id)
        ?? s.player.dailyClientPool?.missions.find(m => m.id === id)
        ?? missionForSavedPlan(s.player.missionPlans?.[id], catalog)
        ?? entryMission
        ?? null
      if (!mission) return s
      if (id === 'freeops-self-directed-mining' && destinationId) {
        const destination = catalog.targets.find(target => target.id === destinationId)
        if (!destination || !destination.minerals.length) return s
        mission = { ...mission, targetId: destination.id }
      }
      if (id === 'story-planet-scan-satellite-launch' && destinationId) {
        const destination = catalog.targets.find(target => target.id === destinationId)
        if (!destination) return s
        mission = { ...mission, targetId: destination.id, title: `Launch scanning satellite to ${destination.name}`, brief: `Deploy the scanning satellite in orbit around ${destination.name}. Complete its orbital scan to chart the location.`, programReward: mission.programReward ? { ...mission.programReward, outcome: `Orbital survey of ${destination.name} complete. The scanning satellite remains in orbit.` } : mission.programReward }
      }
      if (isLocationClientMission(mission) && !mission.targetId) {
        const exact = destinationId ?? agencyTargets(mission, catalog, s.player)[0]?.id
        if (!exact || !agencyTargets(mission, catalog, s.player).some(target => target.id === exact)) return s
        mission = { ...mission, targetId: exact }
      }
      if (isLocationClientMission(mission) && (!mission.targetId || !agencyTargets(mission, catalog, s.player).some(target => target.id === mission.targetId))) return s
      if (missionPickGate(s.player, catalog, mission, mission.targetId)) return s
      if (!releaseRouteAllowed(mission.targetId, mission.deliveryTargetId, destinationId)) return s
      if (mission.targetId && missionNeedsScan(s.player, mission, mission.targetId)) return s
      const exoplanet = catalog.targets.some(target => target.type === 'exoplanet' && target.id === mission.targetId)
      if (exoplanet && !(mission.customPlan?.work === 'survey' && communityWorlds(s.player.agencyCommunity).some(world => world.id === mission.targetId))) return s
      const nextDailyPool = s.player.dailyClientPool
      if (mission.jointProject && s.player.francs < mission.jointProject.playerCost) return s
      if (mission.customPlan && !s.player.explorationUnlocked) return s
      // Park only once the new mission is actually accepted. A rejected pick
      // must leave the live run where it is.
      const prepared = s.player.activeMission ? parkOrDropActiveRun(s) : s
      const dailyClientPool = (nextDailyPool && id.startsWith('dcp-'))
        ? { ...nextDailyPool, acceptedId: id }
        : nextDailyPool
      // The landing-page event route is deliberately a minimal onboarding:
      // provision only the starter pad that the canonical launch/recovery
      // loop requires. The rest of the Base and training remain untouched for
      // the player to return to after the shower run.
      const entryPlayer = isOrionidsEntry && !prepared.player.placed.includes('launchpad')
        ? {
            ...prepared.player,
            placed: [...prepared.player.placed, 'launchpad'],
            placementPlots: { ...(prepared.player.placementPlots ?? {}), launchpad: 0 },
          }
        : prepared.player
      // SSL-651: the shower run's 20 fragments count from this accept.
      const runPlayer = entryShower ? startShowerRun(entryPlayer, entryShower.id) : entryPlayer
      const base = {
        ...prepared,
        player: {
          ...runPlayer,
          dailyClientPool,
          francs: runPlayer.francs - (mission.jointProject?.playerCost ?? 0),
        },
      }
      if (mission?.targetId) {
        const target = catalog.targets.find(t => t.id === mission.targetId) ?? null
        const deliveryTarget = mission.deliveryTargetId ? catalog.targets.find(t => t.id === mission.deliveryTargetId) ?? null : null
        const next = suggestBuild({ mission, target, deliveryTarget, missionsDone: prepared.player.missionsDone, launchpadLevel: agencyTier(prepared.player, 'launch'), parts: catalog.parts })
        if (mission.payload?.type === 'rover') next.drill = 'cargo-module-t1'
        const reuse = target ? reassignCompatibleStagedRocket(base, mission, target, catalog) : null
        const stagedVehicle = reuse?.vehicle
        const setup = {
          ...(reuse?.state ?? base),
          missionId: id,
          targetId: mission.targetId,
          deliveryTargetId: mission.deliveryTargetId ?? null,
          rocket: stagedVehicle?.rocket ?? next,
          screen: stagedVehicle ? ('fab' as const) : ('rocket-buy' as const),
          doneSteps: { ...prepared.doneSteps, 2: true, 3: true },
          destinationChosen: true,
        }
        if (nextScreen === 'workshop') {
          const workshop = { ...setup, screen: 'hangar' as const }
          return stagedVehicle ? selectStagedRocket(workshop, stagedVehicle) : clearStagedSelection(workshop)
        }
        return stagedVehicle ? selectStagedRocket(setup, stagedVehicle) : clearStagedSelection(setup)
      }
      return finishQuickSetup(clearStagedSelection({
        ...base,
        missionId: id,
        targetId: null,
        deliveryTargetId: mission.deliveryTargetId ?? null,
        screen: 'targets',
        doneSteps: { ...prepared.doneSteps, 2: true },
        destinationChosen: false,
      }), catalog)
    })
  }, [addToast, catalog, setState, stateRef])

  const onPickTarget = useCallback((id: string) => {
    const current = stateRef.current
    const mission = catalog.missions.find(m => m.id === current.missionId)
      ?? current.player.dailyClientPool?.missions.find(m => m.id === current.missionId)
      ?? null
    // A destination change is a mission pick too: name the missing chart or
    // flyby before the setup screens move on.
    const pickGate = missionPickGate(current.player, catalog, mission, id)
    if (pickGate) {
      addToast(pickGate.line, 'warn')
      return
    }
    setState(s => {
      // R1 keeps target changes inline on the launch review. Treat the old
      // internal setup states as one operation so a change never reopens a
      // separate map screen or strands the player midway through setup.
      if (!['targets', 'rocket-buy', 'fab'].includes(s.screen) || !s.missionId) return s
      const next = pickTargetState({ ...s, screen: 'targets' }, catalog, id)
      // The player chose this body on the map: the launch review can go ahead.
      return next.targetId === id ? { ...next, destinationChosen: true } : next
    })
  }, [addToast, catalog, setState, stateRef])

  const onPurchaseRocket = useCallback((rocketId: string, options?: { allowUnfit?: boolean }) => {
    const rocket = ROCKET_MODELS.find(candidate => candidate.id === rocketId)
    if (!rocket) {
      addToast('That rocket blueprint is no longer available.', 'warn')
      return
    }
    const current = stateRef.current
    const missionNow = purchaseMission(current, catalog)
    if (missionNow && isLocationClientMission(missionNow)) { addToast('Legacy client flight parked. Use your outpost rover instead.', 'warn'); return }
    const currentTarget = current.targetId ? catalog.targets.find(target => target.id === current.targetId) ?? null : null
    const purchaseOptions = { allowUnfit: options?.allowUnfit, target: currentTarget }
    const refusal = rocketPurchaseRefusal(current, rocket, missionNow, purchaseOptions)
    if (refusal) {
      addToast(refusal, 'warn')
      return
    }
    if (padNeedsService(current.player)) {
      addToast('The launchpad needs service. Tap it on the Base to service it.', 'warn')
      return
    }
    const currentMission = missionNow
    if (currentMission && currentTarget) {
      const block = vehiclePurchaseBlock({ mission: currentMission, target: currentTarget, modelId: rocketId, player: current.player, catalog, allowUnfit: options?.allowUnfit })
      if (block) {
        addToast(block, 'warn')
        return
      }
    }
    setState(s => {
      const mission = purchaseMission(s, catalog)
      if (mission && isLocationClientMission(mission)) return s
      const target = s.targetId ? catalog.targets.find(candidate => candidate.id === s.targetId) ?? null : null
      const guardedRefusal = rocketPurchaseRefusal(s, rocket, mission, { allowUnfit: options?.allowUnfit, target })
      if (guardedRefusal) return s
      if (mission && target) {
        const block = vehiclePurchaseBlock({ mission, target, modelId: rocketId, player: s.player, catalog, allowUnfit: options?.allowUnfit })
        if (block) return s
      }
      const next = applyPurchaseRocket(s, rocket, mission, { allowUnfit: options?.allowUnfit, target })
      // SSL-450: no separate Hangar-to-pad tap; the built vehicle rolls out on its own.
      return rollOutToPad(next) ?? { ...next, doneSteps: { ...next.doneSteps, 8: true } }
    })
  }, [addToast, catalog, setState, stateRef])

  const onMoveStagedRocket = useCallback((stagedRocketId: string, options?: { pinLoadout?: boolean; allowUnfit?: boolean }) => {
    setState(s => {
      if (!releaseStateRouteAllowed(s) || !['rocket-buy', 'fab', 'hangar'].includes(s.screen) || !s.missionId || !s.targetId) return s
      const mission = catalog.missions.find(candidate => candidate.id === s.missionId)
        ?? s.player.dailyClientPool?.missions.find(candidate => candidate.id === s.missionId)
      const target = catalog.targets.find(candidate => candidate.id === s.targetId)
      const vehicle = s.player.stagedRockets?.find(candidate => candidate.id === stagedRocketId)
      // The assembly bay re-pins the fit before the move, so a refit that adds
      // the lander is judged on the vehicle it will fly, not the old fit.
      const fitted = vehicle && options?.pinLoadout ? pinStagedLoadout(vehicle, asLoadout(s.player.shipCustomizerParts)) : vehicle
      if (!mission || !target || !vehicle || !fitted || missionPickGate(s.player, catalog, mission, target.id)) return s
      // A custom Workshop build may roll out before it fits; launch review still blocks the flight.
      if (!options?.allowUnfit && !stagedRocketSupportsMission(fitted, s, mission, target, catalog)) return s
      const reassigned = reaimStagedRocket(fitted, mission, target, s.deliveryTargetId)
      const reassignedState = selectStagedRocket({
        ...s,
        screen: 'fab',
        player: { ...s.player, stagedRockets: (s.player.stagedRockets ?? []).map(candidate => candidate.id === vehicle.id ? reassigned : candidate) },
      }, reassigned)
      // A reassigned compatible vehicle is ready for launch immediately.
      // The previous extra Hangar-to-pad tap made the same contract diverge
      // based on which order the player explored setup controls.
      return rollOutToPad(reassignedState, options?.pinLoadout) ?? reassignedState
    })
  }, [catalog.missions, catalog.parts, catalog.targets, setState])

  const onTransferToLaunchpad = useCallback(() => {
    setState(s => {
      const vehicle = activeStagedRocket(s.player, s.missionId, s.targetId)
      if (s.screen !== 'fab' || !vehicle || vehicle.location !== 'hangar') return s
      const transferred = { ...pinStagedLoadout(vehicle, asLoadout(s.player.shipCustomizerParts)), location: 'launchpad' as const }
      return selectStagedRocket({ ...s, player: { ...s.player, stagedRockets: s.player.stagedRockets?.map(candidate => candidate.id === vehicle.id ? transferred : candidate) } }, transferred)
    })
  }, [catalog.missions, setState])

  /** Remove only an unlaunched physical vehicle. Mission selection stays in place so the player can build a replacement or change it. */
  const onDismantleStagedRocket = useCallback(() => {
    setState(s => {
      if (s.player.activeMission) return s
      const vehicle = activeStagedRocket(s.player, s.missionId, s.targetId)
        ?? (s.missionId && s.targetId ? undefined : s.player.stagedRockets?.find(candidate => candidate.id === s.player.selectedStagedRocketId))
      if (!vehicle) return s
      const stagedRockets = (s.player.stagedRockets ?? []).filter(candidate => candidate.id !== vehicle.id)
      const next = stagedRockets[0]
      return {
        ...s,
        player: {
          ...s.player,
          pendingLaunch: stagedRockets.length > 0,
          stagedRockets,
          selectedStagedRocketId: next?.id,
          pendingRocketId: next?.rocketId,
          pendingRocketLocation: next?.location,
          pendingRocketSource: next?.source,
        },
      }
    })
  }, [setState])

  const onFabricateRocketPart = useCallback((rocketId: string, componentId: string) => {
    setState(s => {
      if (s.screen !== 'rocket-buy' || !s.missionId || !s.targetId) return s
      const mission = purchaseMission(s, catalog)
      if (mission && isLocationClientMission(mission)) return s
      if (!ROCKET_MODELS.some(rocket => rocket.id === rocketId)) return s
      return applyFabricateRocketPart(s, rocketId, componentId)
    })
  }, [setState, catalog])

  const onAssembleFabricatedRocket = useCallback((rocketId: string) => {
    setState(s => {
      if (s.screen !== 'rocket-buy' || !s.missionId || !s.targetId) return s
      const rocket = ROCKET_MODELS.find(candidate => candidate.id === rocketId)
      if (!rocket) return s
      const mission = catalog.missions.find(m => m.id === s.missionId)
        ?? s.player.dailyClientPool?.missions.find(m => m.id === s.missionId)
        ?? null
      const target = s.targetId ? catalog.targets.find(candidate => candidate.id === s.targetId) ?? null : null
      if (mission && isLocationClientMission(mission)) return s
      // Building from scratch consumes only fabricated parts, so mission fit does not block assembly.
      if (mission && target && vehiclePurchaseBlock({ mission, target, modelId: rocketId, player: s.player, catalog, allowUnfit: true })) return s
      if (s.player.stagedRockets?.some(vehicle => vehicle.rocketId === rocket.id && vehicle.missionId === s.missionId && vehicle.targetId === s.targetId)) {
        return { ...s, screen: 'fab', doneSteps: { ...s.doneSteps, 8: true } }
      }
      const next = applyAssembleFabricatedRocket(s, rocket)
      return { ...next, doneSteps: { ...next.doneSteps, 8: true } }
    })
  }, [catalog, setState])

  const onLaunch = useCallback(() => {
    const current = stateRef.current
    const selectedVehicle = activeStagedRocket(current.player, current.missionId, current.targetId)
    if (!releaseStateRouteAllowed(current)) { addToast(RELEASE_REGION_LOCK, 'warn'); return }
    if ((current.screen !== 'fab' && current.screen !== 'launchpad' && current.screen !== 'rocket-buy') || !current.missionId || !current.targetId || current.player.activeMission || !selectedVehicle || selectedVehicle.location === 'hangar') return
    const currentMission = catalog.missions.find(m => m.id === current.missionId)
      ?? current.player.dailyClientPool?.missions.find(m => m.id === current.missionId)
      ?? null
    if (!currentMission) return
    if (isLocationClientMission(currentMission)) { addToast('This legacy client flight is parked. Use local outpost mining instead; no launch fee was charged.', 'warn'); return }
    const currentTarget = catalog.targets.find(t => t.id === current.targetId)
    // The location order comes first: an unmet chart or flyby is the reason
    // this launch is blocked, and it has its own line. Cargo load must not
    // report that missing step as a cargo problem.
    const orderGate = currentTarget ? missionLocationGate(current.player, currentMission, currentTarget.id, hasFlybyMission(catalog, currentTarget.id), currentTarget.name) : null
    if (orderGate) {
      addToast(orderGate.line, 'warn')
      return
    }
    if (!loadPlannedCargo(current, currentMission, hasFlybyMission(catalog, currentTarget?.id))) { addToast('This plan cannot be loaded. Check the marketplace fee and cargo, then return to the planner.', 'warn'); return }
    // SSL-750: never fly a vehicle that cannot do this job (one left on the pad from another contract, say).
    if (currentTarget && !supportsMissionAtTarget(currentMission, currentTarget)) {
      addToast('This destination only supports orbital missions. Choose another destination for surface work.', 'warn')
      return
    }
    if (currentTarget && !stagedRocketSupportsMission(selectedVehicle, current, currentMission, currentTarget, catalog)) {
      addToast('This flight exceeds your rocket’s capabilities. Review the mission requirements.', 'warn')
      return
    }
    const isFirstEver = current.player.missionsDone === 0
    // Keep the launch timestamp outside the state updater: React Strict Mode
    // invokes updaters twice in development, and a value captured inside the
    // updater made the follow-up run-id write miss its own launch.
    const launchedTransitStartedAt = Date.now()
    let ascentFragments = 0
    setState(s => {
      const vehicle = activeStagedRocket(s.player, s.missionId, s.targetId)
      if (!releaseStateRouteAllowed(s)) return s
      if ((s.screen !== 'fab' && s.screen !== 'launchpad' && s.screen !== 'rocket-buy') || !s.missionId || !s.targetId || s.player.activeMission || !vehicle || vehicle.location !== 'launchpad') return s
      const missionBase = s.missionId
        ? (catalog.missions.find(m => m.id === s.missionId)
           ?? s.player.dailyClientPool?.missions.find(m => m.id === s.missionId)
           ?? null)
        : null
      const target = s.targetId ? catalog.targets.find(t => t.id === s.targetId) : null
      const mission = missionBase?.id === 'story-planet-scan-satellite-launch' && target
        ? { ...missionBase, targetId: target.id, title: `Launch scanning satellite to ${target.name}`, brief: `Deploy the scanning satellite in orbit around ${target.name}. Complete its orbital scan to chart the location.`, programReward: missionBase.programReward ? { ...missionBase.programReward, outcome: `Orbital survey of ${target.name} complete. The scanning satellite remains in orbit.` } : missionBase.programReward }
        : missionBase
      if (!mission || !target) return s
      const orderGate = missionLocationGate(s.player, mission, target.id, hasFlybyMission(catalog, target.id), target.name)
      if (!supportsMissionAtTarget(mission, target) || orderGate) return s
      if (!stagedRocketSupportsMission(vehicle, s, mission, target, catalog)) return s
      if (padNeedsService(s.player)) return s
      const loaded = loadPlannedCargo(s, mission, hasFlybyMission(catalog, target.id))
      if (!loaded) return s
      const timedTransit = s.player.explorationUnlocked
      const transitStartedAt = launchedTransitStartedAt
      const remainingStagedRockets = (s.player.stagedRockets ?? []).filter(candidate => candidate.id !== vehicle.id)
      const nextStagedRocket = remainingStagedRockets[0]
      const arrivalAt = target
        ? transitStartedAt + (timedTransit ? travelDurationMs(target, ORBIT_MS_PER_UNIT) : INTRO_TRANSIT_MS)
        : null
      // SSL-491: the Rocket Revolution tier follows the launch, not the later
      // debrief, so a flight inside the window stays gold.
      const at = skyEventNow(isDevLauncherEnabled())
      const badged = grantSkyBadges(loaded.player, 'launch', at)
      const ascended = applyLaunchCatch(badged, at)
      ascentFragments = (ascended.orionidsFragments?.caught ?? 0) - (badged.orionidsFragments?.caught ?? 0)
      return {
        ...loaded,
        player: {
          ...ascended,
          activeVehicle: launchVehicle(vehicle, s.player, mission, target, s.deliveryTargetId),
          padLaunches: (s.player.padLaunches ?? 0) + 1,
          pendingLaunch: remainingStagedRockets.length > 0,
          pendingRocketId: nextStagedRocket?.rocketId,
          pendingRocketLocation: nextStagedRocket?.location,
          missionRocketSource: vehicle.source,
          pendingRocketSource: nextStagedRocket?.source,
          stagedRockets: remainingStagedRockets,
          selectedStagedRocketId: nextStagedRocket?.id,
          arrivalAt,
          // Keep the launch timestamp for tutorial legs too. Tutorial transit
          // is fast, but it must resume from its real position after a remount
          // instead of restarting at the first frame.
          transitStartedAt,
          missionStartedAt: at,
          missionPhase: 'transit',
          activeMission: mission && target
            ? { id: mission.id, label: missionTypePrimer(mission).label + ' → ' + target.name, mission, target }
            : null,
        },
        screen: 'flight',
        doneSteps: { ...s.doneSteps, 5: true },
      }
    })
    const userId = persistence.landnamUserId()
    if (userId) {
      // The id is minted here so the run can be updated straight away, even
      // while offline; the outbox replays the create, then its updates, in
      // order once a connection returns (SSL-321). transitStartedAt is unique
      // per launch, so the state write below only ever lands on its own run.
      const runId = persistence.startMissionRun({
        userId,
        missionId: currentMission.id,
        targetId: current.targetId,
        cargo: planCargoManifest(currentMission.customPlan),
      })
      missionRunIdRef.current = runId
      setState(s => (s.player.activeMission?.id === currentMission.id && s.player.transitStartedAt === launchedTransitStartedAt)
        ? { ...s, player: { ...s.player, missionRunId: runId } }
        : s)
    }
    captureGameEvent('rocket_launched', { mission_id: currentMission.id, target_id: current.targetId, is_first_ever: isFirstEver })
    if (ascentFragments > 0) addToast(`${ascentFragments} Orionid fragments caught on the way up`, 'info', { sticky: true })
    if (isFirstEver) enqueueSurvey('lnm_first_launch', 4000)
  }, [addToast, catalog, persistence, setState, stateRef])

  const onMiningDone = useCallback((cargo: Record<string, number>) => {
    if (!releaseStateRouteAllowed(stateRef.current)) return
    let hasDelivery = false
    const transitStartedAt = Date.now()
    setState(s => {
      hasDelivery = !!s.deliveryTargetId
      const nextLegTarget = hasDelivery
        ? catalog.targets.find(t => t.id === s.deliveryTargetId)
        : (s.targetId ? catalog.targets.find(t => t.id === s.targetId) : null)
      // Tutorial return legs stay short; later delivery legs keep their normal orbital ETA.
      const timedTransit = s.player.explorationUnlocked && hasDelivery
      const arrivalAt = nextLegTarget
        ? transitStartedAt + (timedTransit ? travelDurationMs(nextLegTarget, ORBIT_MS_PER_UNIT) : INTRO_TRANSIT_MS)
        : null
      return applyMiningDone(s, cargo, arrivalAt, transitStartedAt)
    })
    const runId = stateRef.current.player.missionRunId ?? missionRunIdRef.current
    if (runId && stateRef.current.visualFixture !== 'solar-mining') {
      persistence.setMissionRunPhase(runId, hasDelivery ? 'transit' : 'debrief', cargo)
    }
    // The transit/debrief screen supplies this status in its own persistent
    // readout. A global toast survives the route change and obscures the next
    // operation on compact screens, so do not duplicate it here.
  }, [catalog.targets, persistence, setState, stateRef])

  const onDeliveryArrived = useCallback(() => {
    if (!releaseStateRouteAllowed(stateRef.current)) return
    const startedAt = Date.now()
    setState(s => applyDeliveryArrived(s, startedAt))
    const runId = stateRef.current.player.missionRunId ?? missionRunIdRef.current
    if (runId) persistence.setMissionRunPhase(runId, 'delivery')
    // The dedicated delivery view has the berth and transfer state in its
    // persistent HUD. Keeping another global notification across this route
    // change makes the compact layout look like a stack of modal surfaces.
  }, [persistence, setState, stateRef])

  const onPartsStored = useCallback((id: string, cargo: Record<string, number>) => {
    setState(s => applyPartsStored(s, id, cargo))
  }, [setState])

  const onDeliveryUnloadComplete = useCallback(() => {
    if (!releaseStateRouteAllowed(stateRef.current)) return
    const transitStartedAt = Date.now()
    setState(s => {
      const deliveryTarget = s.deliveryTargetId ? catalog.targets.find(t => t.id === s.deliveryTargetId) : null
      const timedTransit = s.player.explorationUnlocked
      const arrivalAt = deliveryTarget
        ? transitStartedAt + (timedTransit ? travelDurationMs(deliveryTarget, ORBIT_MS_PER_UNIT) : INTRO_TRANSIT_MS)
        : null
      return applyDeliveryUnloadComplete(s, arrivalAt, transitStartedAt)
    })
    const runId = stateRef.current.player.missionRunId ?? missionRunIdRef.current
    if (runId) persistence.setMissionRunPhase(runId, 'transit', {})
    // Transit owns the inbound status. Do not leave a transient toast over
    // the next operation once the transfer screen disappears.
  }, [catalog.targets, persistence, setState, stateRef])

  const onReturnArrived = useCallback(() => {
    if (!releaseStateRouteAllowed(stateRef.current)) return
    setState(s => applyReturnArrived(s))
    // Debrief owns the recovery outcome and cargo receipt; a transient global
    // notification would cover the next task if the player advances quickly.
  }, [setState])

  const onStartRoverDispatch = useCallback((vehicleId: string, siteId?: string) => {
    setState(s => {
      const player = dispatchRoverToOutpost(s.player, vehicleId, Date.now(), siteId)
      return player ? { ...s, player } : s
    })
  }, [setState])

  const onAdvanceRoverDispatch = useCallback((now: number = Date.now()) => {
    setState(s => settleMiningSettlements(settleRoverDispatch(s, now), now))
  }, [setState])

  const onLandingTouchdown = useCallback(() => {
    if (!releaseStateRouteAllowed(stateRef.current)) return
    setState(s => {
      if (s.screen !== 'landing') return s
      return applyLandingTouchdown({
        ...s,
        player: {
          ...s.player,
          missionPhase: 'landing',
          // A resumed descent whose clock was never saved is already due.
          landingStartedAt: Number.isFinite(s.player.landingStartedAt) ? s.player.landingStartedAt : Date.now(),
        },
      })
    })
    // Debrief owns the landing outcome. Do not add a detached global toast here.
  }, [setState])

  const onRedockComplete = useCallback((cargo: Record<string, number>) => {
    if (!releaseStateRouteAllowed(stateRef.current)) return
    const current = stateRef.current
    if (current.screen !== 'landing' || current.player.landingReturnStartedAt == null || !current.missionId || !current.targetId) return
    const hasDelivery = !!current.deliveryTargetId
    const transitStartedAt = Date.now()
    setState(s => {
      const nextLegTarget = hasDelivery
        ? catalog.targets.find(t => t.id === s.deliveryTargetId)
        : (s.targetId ? catalog.targets.find(t => t.id === s.targetId) : null)
      // Match the mining completion path: delivery keeps its ETA, intro return stays short.
      const timedTransit = s.player.explorationUnlocked && hasDelivery
      const arrivalAt = nextLegTarget
        ? transitStartedAt + (timedTransit ? travelDurationMs(nextLegTarget, ORBIT_MS_PER_UNIT) : INTRO_TRANSIT_MS)
        : null
      return applyRedockComplete(s, cargo, arrivalAt, transitStartedAt)
    })
    const runId = current.player.missionRunId ?? missionRunIdRef.current
    if (runId && current.visualFixture !== 'solar-mining') {
      persistence.setMissionRunPhase(runId, 'transit', cargo)
    }
    addToast(hasDelivery ? 'Redock complete — course set for delivery' : 'Redock complete — return to Earth for recovery', 'ok')
  }, [addToast, catalog.targets, persistence, setState, stateRef])

  const onRedeemFragments = useCallback(() => {
    let did = false
    setState(s => {
      const next = redeemFragments(s.player)
      if (next === s.player) return s
      did = true
      return { ...s, player: next }
    })
    if (did) addToast(`Redeemed ${FRAGMENT_REDEEM_BATCH} fragments for research`, 'ok')
  }, [addToast, setState])

  const onCombineFragments = useCallback(() => {
    let did = false
    setState(s => {
      const next = combineFragments(s.player)
      if (next === s.player) return s
      did = true
      return { ...s, player: next }
    })
    if (did) addToast(`Combined ${FRAGMENTS_PER_FIREBALL} fragments into a fireball`, 'ok')
  }, [addToast, setState])

  const gainResearchXP = useCallback((amount: number) => {
    setState(s => applyGainResearchXP(s, amount))
  }, [setState])

  const startSurveyScan = useCallback((targetId: string) => {
    setState(s => applyStartScan(s, targetId, Date.now()))
    captureGameEvent('survey_scan_started', { target_id: targetId })
  }, [setState])

  const cancelSurveyScan = useCallback(() => {
    setState(s => ({ ...s, player: { ...s.player, activeScan: null, scanCancelledAt: Date.now() } }))
  }, [setState])

  const aimSurveyScan = useCallback((targetId: string, aim: number) => {
    setState(s => applyAimScan(s, targetId, aim))
  }, [setState])

  const captureSurveyScan = useCallback((targetId: string, aim?: number) => {
    const at = Date.now()
    const current = stateRef.current
    const aimed = aim == null ? current : applyAimScan(current, targetId, aim)
    const captured = applyCaptureScan(aimed, targetId, at)
    if (captured === current) return
    setState(s => applyCaptureScan(aim == null ? s : applyAimScan(s, targetId, aim), targetId, at))
    // A changed bearing alone is not a reading; only a new reading emits the event.
    if ((captured.player.activeScan?.readings ?? 0) > (current.player.activeScan?.readings ?? 0)) {
      captureGameEvent('survey_scan_reading', { target_id: targetId, reading: captured.player.activeScan?.readings ?? 0 })
    }
  }, [setState, stateRef])

  // SSL-663: one stamp per research task kind per UTC day, for the calendar in the Control Station.
  const stampResearch = useCallback((kind: StampKind, project?: string) => {
    setState(s => writeResearchStamp(s, kind, Date.now(), project))
  }, [setState])

  const resolveSurveyScan = useCallback(() => {
    const current = stateRef.current
    const scan = current.player.activeScan
    const at = Date.now()
    if (!scan) return
    const preview = applyResolveScan(current, at, catalog.targets)
    if (preview === current) return
    const awardedXP = Math.max(0, (preview.player.researchXP ?? 0) - (current.player.researchXP ?? 0))
    if (awardedXP > 0) stampResearch('survey')
    const target = catalog.targets.find(item => item.id === scan.targetId)
    let marked = false
    setState(s => {
      const resolved = applyResolveScan(s, at, catalog.targets)
      if (resolved === s || target?.type !== 'planet') return resolved
      const found = grantOrionidsPlanetFind(resolved.player, {
        subjectId: target.id,
        targetId: target.id,
        name: target.name,
        at,
      })
      if (found.granted) {
        marked = true
        persistence.queueOrionidsFind(found.granted)
        if (found.masteryGranted) persistence.queueMeteoriteMastery(found.granted.earnedAt)
      }
      return found.player === resolved.player ? resolved : { ...resolved, player: found.player }
    })
    captureGameEvent('survey_scan_completed', { target_id: scan.targetId })
    addToast(
      marked
        ? 'Scan complete. Planet charted. Orionids-found voucher owned: it opens a special mission on the Events board.'
        : awardedXP > 0 ? `Scan complete. Body charted · +${awardedXP} XP.` : 'This body is already charted.',
      'ok',
    )
  }, [addToast, catalog.targets, persistence, setState, stateRef])

  const unlockBlueprint = useCallback((
    blueprintId: string,
    costFrancs = 0,
    costXP = 0,
    costMaterials: Record<string, number> = {},
  ) => {
    setState(s => applyUnlockBlueprint(s, blueprintId, costFrancs, costXP, costMaterials))
  }, [setState])

  // SSL-734: sell surplus straight to a client once affinity is level 3.
  const onSellToClient = useCallback((clientId: string, level: number, mineral: string, amount: number) => {
    setState(s => applyClientSale(s, clientId, level, mineral, amount, Date.now()))
    captureGameEvent('client_direct_sale', { client_id: clientId, mineral, amount })
  }, [setState])

  const onDebriefDone = useCallback((rawTotal: number, affinity = 0, consumed: Record<string, number> = {}, exitId?: DebriefExitId) => {
    const current = stateRef.current
    if (!releaseStateRouteAllowed(current)) { addToast(RELEASE_REGION_LOCK, 'warn'); return }
    if (current.screen !== 'debrief' || !current.missionId || !current.targetId || !current.lastCargo) return
    const settlementMission = current.player.activeMission?.mission ?? missionById(current, catalog, current.missionId)
    if (settlementMission && isLocationClientMission(settlementMission)) { addToast('Legacy client flight preserved, not settled. Use near-outpost mining for new client jobs.', 'warn'); return }
    const currentRunId = missionRunIdForCompletion(current.player, current.missionId)
    if (isSettledMissionRun(current.player, {
      runId: currentRunId,
      missionId: current.missionId,
      targetId: current.targetId,
      launchedAt: current.player.transitStartedAt,
    })) return
    // SSL-714: each Orionids mission hands over to the next one on the Events board.
    const runShower = showerForRunMission(current.missionId)
    if (runShower) requestMissionBoardTab('events')
    if (runShower) stampResearch('event')
    // A self-directed ("free") haul lands in the stash on return and stays on
    // Earth; whatever does not fit the silo is left behind. Client contracts
    // and no-mineral runs are untouched.
    //
    // SSL-651: a filled Orionids shower run pays its francs and keeps the
    // fragments as fragments. Read once up front, because settling resets the
    // count the haul step below would otherwise ask.
    const showerFilled = !!runShower && showerRunFilled(current.player, runShower.id)
    if (showerFilled) {
      setState(s => s.screen !== 'debrief' || s.missionId !== current.missionId
        ? s
        : { ...s, player: settleShowerRun(s.player, s.player.missionsDone, runShower.id) })
    }
    setState(s => {
      if (s.screen !== 'debrief' || !s.missionId || !s.lastCargo) return s
      const runId = missionRunIdForCompletion(s.player, s.missionId)
      if (isSettledMissionRun(s.player, {
        runId,
        missionId: s.missionId,
        targetId: s.targetId ?? undefined,
        launchedAt: s.player.transitStartedAt,
      })) return s
      const m = catalog.missions.find(item => item.id === s.missionId)
        ?? s.player.dailyClientPool?.missions.find(item => item.id === s.missionId)
        ?? null
      if (!m || s.player.cargoSettledOffworld || !isFreeHaulMission(m, s.lastCargo)) return s
      const haul = showerFilled ? withoutShowerFragments(s.lastCargo, runShower?.id) : s.lastCargo
      const settled = applyFreeHaulStore(s, haul)
      return settled
    })
    const newMissionsDone = current.player.missionsDone + 1
    const completedMission = current.player.activeMission?.id === current.missionId
      ? current.player.activeMission.mission
      : catalog.missions.find(m => m.id === current.missionId)
      ?? current.player.dailyClientPool?.missions.find(m => m.id === current.missionId)
    const completedIsStoryMission = completedMission?.tag === 'STORY' && !completedMission.deliveryTargetId
    const completedIsProgramOperation = !!completedMission && isOwnProgramMission(completedMission)
    // Already through the onboarding payout floor — DebriefScreen calibrates
    // the figure it shows and hands that exact number to `onDone`, so
    // re-applying `calibrateOnboardingPayout` here only risked the screen and
    // the ledger drifting apart. Credit what the player was shown.
    //
    // A free haul is the exception: its francs and ore are fully settled by the
    // free-haul step above (kept in the silo),
    // so the main ledger update must neither credit a contract payout nor
    // consume the ore again. The screen passes 0/{} for these, but neutralize
    // here too so no code path can double-count the haul.
    const completedIsFreeHaul = !!completedMission && !current.player.cargoSettledOffworld && isFreeHaulMission(completedMission, current.lastCargo)
    const completedIsOrionidsEvent = !!completedMission && isOrionidsEventMission(completedMission)
    const total = completedIsFreeHaul ? 0 : rawTotal
    const effectiveConsumed = completedIsFreeHaul || completedIsOrionidsEvent ? {} : consumed
    setState(s => {
      if (!releaseStateRouteAllowed(s) || s.screen !== 'debrief' || !s.missionId || !s.targetId || !s.lastCargo) return s
      const missionsDone = s.player.missionsDone + 1
      const mission = s.missionId
        ? ((s.player.activeMission?.id === s.missionId ? s.player.activeMission.mission : catalog.missions.find(m => m.id === s.missionId))
           ?? s.player.dailyClientPool?.missions.find(m => m.id === s.missionId)
           ?? null)
        : null
      const client = mission?.client
      const isStoryMission = mission?.tag === 'STORY' && !mission?.deliveryTargetId
      const isProgramOperation = !!mission && isOwnProgramMission(mission)
      const clientMissions = { ...s.player.clientMissions }
      if (client && !isStoryMission) {
        clientMissions[client] = (clientMissions[client] ?? 0) + Math.max(1, affinity)
      }
      const stash = { ...(s.player.stash ?? {}) }
      const replayReward = earnsTrainingReplayReward(s.player.flightPlan, 'mining')
      if (replayReward) {
        stash.iron = (stash.iron ?? 0) + TRAINING_REPLAY_REWARD.stash.iron
      }
      // A delivery-target contract already moved the minerals out of the ship
      // at the unload berth, so they never entered Earth Base storage.
      if (!mission?.deliveryTargetId) {
        for (const [id, amount] of Object.entries(effectiveConsumed)) {
          stash[id] = Math.max(0, (stash[id] ?? 0) - amount)
        }
      }
      let francs = s.player.francs + total + (replayReward ? TRAINING_REPLAY_REWARD.francs : 0)
      const seen_planets = [...(s.player.seen_planets ?? [])]
      if (s.targetId && !seen_planets.includes(s.targetId)) seen_planets.push(s.targetId)
      const effectiveTargetId = mission?.targetId ?? s.targetId ?? ''
      const constructionPlayer = mission && effectiveTargetId
        ? applyConstructionCompletion(s.player, mission, effectiveTargetId)
        : s.player
      let roverDeployments = [...(s.player.roverDeployments ?? [])]
      if (mission?.payload?.type === 'rover' && client && effectiveTargetId) {
        roverDeployments = [...roverDeployments, {
          roverId: `${mission.id}-rover-${Date.now()}`,
          targetId: effectiveTargetId,
          clientId: client,
          timestamp: Date.now(),
        }]
      }
      const completedDailyPool = (s.missionId?.startsWith('dcp-') && s.player.dailyClientPool)
        ? {
          ...s.player.dailyClientPool,
          acceptedId: null,
          completedIds: [...s.player.dailyClientPool.completedIds, s.missionId],
        }
        : s.player.dailyClientPool
      // Reuse the same stable fallback used for the settled-run guard above.
      // The persisted PocketBase run ID can be null on offline/local missions.
      const historyRunId = currentRunId
      const completedTarget = mission?.targetId
        ? catalog.targets.find(target => target.id === mission.targetId)
        : catalog.targets.find(target => target.id === s.targetId)
      const completedMissions = [
        ...(s.player.completedMissions ?? []).filter(record => record.runId !== historyRunId),
        {
          id: mission?.id ?? s.missionId,
          title: mission?.title ?? s.player.activeMission?.label ?? s.missionId,
          targetId: completedTarget?.id,
          clientName: mission?.client,
          targetName: completedTarget?.name,
          completedAt: Date.now(),
          runId: historyRunId,
          ...(s.player.shipDestroyed ? { failed: true as const } : {}),
          kind: isProgramOperation ? 'program' as const : 'client' as const,
        },
      ].slice(-100)
      // SSL-332: Exploration needs the guided missions AND a storage silo, so
      // finishing the Transport lesson normally leaves the player in training
      // (Storage stage). Only a save that already qualifies — e.g. a legacy
      // three-mission run completing M3 — crosses into Exploration here.
      const flightPlan = completeFlightPlanEvent(s.player.flightPlan, 'mining-debriefed')
      const nextSelfDirected = s.player.explorationUnlocked || explorationUnlockedByProgression({ ...s.player, missionsDone, flightPlan, completedMissions })
      // Crossing into Exploration on a mission tick lands on hub rather than
      // auto-opening the market straight out of debrief.
      const justFinishedOnboardingNow = !s.player.explorationUnlocked && nextSelfDirected
      const recovered = applyRocketStageRecovery(
        { ...s, player: { ...s.player, stash } },
        rocketModelForConfig(s.rocket),
      )
      // SSL-475: our own World Space Week badge for this mission type, graded at
      // completion. The Rocket Revolution launch badge is granted at launch.
      const wswGraded = grantWswBadges(
        constructionPlayer,
        wswMissionTypeFor(mission, s.player.explorationUnlocked),
        skyEventNow(isDevLauncherEnabled()),
        s.player.missionStartedAt,
      )
      // SSL-674: a survey flight to a world the player discovered is community research.
      const completedShower = showerForRunMission(mission?.id)
      const eventStampedPlayer = completedShower
        ? stampPlayer(wswGraded, 'event', Date.now())
        : wswGraded
      const stampedPlayer = isProgramOperation ? eventStampedPlayer : stampPlayer(eventStampedPlayer, 'contract-run', Date.now())
      // SSL-852: putting an agency craft up is research.
      const fleetPlayer = mission?.payload?.instrumentId === 'transit-telescope' ? recordAgencyLaunch(stampedPlayer, 'space-telescope', historyRunId, Date.now())
        : mission?.payload?.instrumentId === 'saturn-imager' ? recordAgencyLaunch(stampedPlayer, 'saturn-satellite', historyRunId, Date.now()) : stampedPlayer
      const launchStampedPlayer = isAgencyLaunch(mission) ? stampPlayer(fleetPlayer, 'launch', Date.now(), mission?.payload?.instrumentId === 'saturn-imager' || mission?.payload?.service === 'saturn-satellite' ? 'saturn-storms' : mission?.payload?.instrumentId === 'survey-probe' ? 'deposit-survey' : 'exoplanet-hunters') : fleetPlayer
      const wswBadgedPlayer = isDiscoveryMission(mission?.id ?? s.missionId) ? stampPlayer(launchStampedPlayer, 'discovery-mission', Date.now()) : launchStampedPlayer
      // The shower run is the whole event: finishing it records the fragments and grades the badge.
      // SSL-831: a shower with a mission chain (Leonids) finishes mission 1 here; the badge waits for its receiver step.
      const completedChain = getShowerChain(completedShower?.id)
      const chainedPlayer = completedChain ? completeChainRun(wswBadgedPlayer, completedChain, Date.now())
        : completedShower ? grantBadge(wswBadgedPlayer, completedShower.id, Date.now()) : wswBadgedPlayer
      // SSL-773: a survey probe stays in orbit at its body (set on arrival; kept here for a run that skipped it).
      const orionidsBadged = mission?.payload?.instrumentId === 'survey-probe' && mission.targetId
        ? placeProbe(chainedPlayer, mission.targetId, Date.now()) : chainedPlayer
      const orionidsEventStage = mission?.id === ORIONIDS_NIGHT_RUN_ID
        ? Math.max(orionidsBadged.orionidsEventStage ?? 0, 3) as 0 | 1 | 2 | 3
        : orionidsBadged.orionidsEventStage ?? 0
      const next: GameState = {
        ...s,
        player: {
          ...orionidsBadged,
          francs,
          researchXP: (orionidsBadged.researchXP ?? 0) + (replayReward ? TRAINING_REPLAY_REWARD.researchXP : 0),
          activeMission: null,
          missionRunId: undefined,
          missionStartedAt: undefined,
          missionPhase: undefined,
          miningCargoInProgress: undefined,
          miningLaserCharges: undefined,
          pausedMissionRuns: (s.player.pausedMissionRuns ?? []).filter(run => {
            if (run.key === historyRunId || (run.missionRunId && run.missionRunId === historyRunId)) return false
            return !isSettledMissionRun({ completedMissions }, {
              runId: run.missionRunId,
              missionId: run.missionId,
              targetId: run.targetId,
              launchedAt: run.transitStartedAt,
            })
          }),
          debriefPending: false,
          homeSettlement: undefined,
          cargoSettledOffworld: false,
          returningToEarth: false,
          deliveryUnloadStartedAt: undefined,
          shipDestroyed: false,
          missionsDone,
          flightPlan,
          missionCount: catalog.missions.filter(m => m.sequence === missionsDone + 1).length,
          explorationUnlocked: nextSelfDirected,
          clientMissions,
          completedMissions,
          chartedBodies: orionidsBadged.chartedBodies,
          locationColourMissions: completedTarget ? { ...s.player.locationColourMissions, [completedTarget.id]: Math.max(s.player.locationColourMissions?.[completedTarget.id] ?? 0, (s.player.completedMissions ?? []).filter(r => r.targetId === completedTarget.id).length) + 1 } : s.player.locationColourMissions,
          stash: recovered.player.stash,
          missionRocketSource: undefined,
          lastClient: (isStoryMission || isProgramOperation) ? s.player.lastClient : client,
          seen_planets,
          roverDeployments,
          orionidsEventStage,
          dailyClientPool: completedDailyPool,
          transitSatelliteLaunchedAt: mission?.payload?.instrumentId === 'transit-telescope'
            ? (s.player.transitSatelliteLaunchedAt ?? Date.now())
            : s.player.transitSatelliteLaunchedAt,
          transitSatelliteLevel: mission?.payload?.instrumentId === 'transit-telescope'
            ? Math.max(1, s.player.transitSatelliteLevel ?? 1)
            : s.player.transitSatelliteLevel,
          // One telescope: launching it brings the transit and asteroid feeds online together.
          deepSpaceTelescopeBuilt: mission?.payload?.instrumentId === 'transit-telescope' || s.player.deepSpaceTelescopeBuilt,
          deepSpaceTelescopeLaunchedAt: mission?.payload?.instrumentId === 'transit-telescope'
            ? (s.player.deepSpaceTelescopeLaunchedAt ?? Date.now())
            : s.player.deepSpaceTelescopeLaunchedAt,
          saturnImagerLaunchedAt: mission?.payload?.instrumentId === 'saturn-imager'
            ? (s.player.saturnImagerLaunchedAt ?? Date.now())
            : s.player.saturnImagerLaunchedAt,
          planetScanSatelliteLaunchedAt: mission?.payload?.instrumentId === 'planet-scan-satellite'
            ? (s.player.planetScanSatelliteLaunchedAt ?? Date.now())
            : s.player.planetScanSatelliteLaunchedAt,
          // SSL-852: a servicing mission puts its craft back to full condition.
          craftServicedAt: mission?.payload?.service
            ? serviceCraft(s.player, mission.payload.service, Date.now()).craftServicedAt
            : s.player.craftServicedAt,
        },
        lastCargo: null,
        deliveredCargo: null,
        missionId: null,
        targetId: null,
        deliveryTargetId: null,
        tutorial: false,
        missionBoardScope: EARTH_BASE_SCOPE,
        popup: s.popup === 'tutorial-complete' || s.popup === 'agency-training' ? null : s.popup,
        doneSteps: { ...s.doneSteps, 9: true },
          screen: mission?.payload?.instrumentId === 'planet-scan-satellite'
            ? 'missions'
            : debriefExitScreen(exitId, { probeDeployment: mission?.payload?.instrumentId === 'survey-probe', showerRun: !!completedShower, programOperation: isProgramOperation, hasInstrument: onlineTelescopes(s.player).length > 0 })
            ?? (mission?.payload?.type === 'satellite'
              ? 'hub'
              : completedShower
                ? 'missions'
                : isProgramOperation
                ? 'launchpad'
                : 'hub'),
      }
      return applyMissionCompletionResearchXP(next, mission, historyRunId)
    })
    // The destination HUD/debrief presents the collected reward. Keeping a
    // second global confirmation leaks it over the following mission setup.
    // The solar stage is an isolated playtest, even in a signed-in browser.
    if (current.visualFixture === 'solar-mining') return
    const userId = persistence.sharedUserId()
    if (userId) {
      persistence.recordMissionLog({
        userId,
        missionId: current.missionId,
        targetId: current.targetId,
        payoutFrancs: total,
        mineralsDelivered: effectiveConsumed,
        missionsDoneAfter: newMissionsDone,
      })
    }
    const runId = current.player.missionRunId ?? missionRunIdRef.current
    // SSL-553: a run whose id was lost (reload, merge) used to stay in_progress
    // forever while the save said activeMission = null. Close it by contract.
    persistence.completeMissionRun({
      userId,
      runId,
      missionId: current.missionId,
      cargo: current.deliveredCargo ?? current.lastCargo,
      payoutFrancs: total,
    })
    missionRunIdRef.current = null
    // Unconditional analytics event — separate from the (now sampled)
    // survey queue below, so mission-completion volume and drop-off stay
    // fully visible in PostHog Trends/Funnels for every player, not just
    // the ones who also get a survey this time.
    captureGameEvent('mission_completed', {
      mission_id: current.missionId,
      missions_done: newMissionsDone,
      mission_type: completedMission?.payload?.type ?? null,
      is_story_mission: completedIsStoryMission,
      payout_francs: total,
    })
    // SSL-342: fires exactly once, on the tick the explorationUnlocked flip above
    // happens (the silo-placement route fires it from GameScreenRouter). Read
    // from `current`, not the setState updater, which may run twice.
    if (!current.player.explorationUnlocked && explorationUnlockedByProgression({
      missionsDone: newMissionsDone,
      placed: current.player.placed,
      completedMissions: [...(current.player.completedMissions ?? []), { id: current.missionId ?? '', targetId: current.targetId ?? undefined }],
    })) {
      captureExplorationUnlocked(newMissionsDone, 'mission')
    }
    // Mission feedback belongs to the post-mission checkpoint. Queue it only
    // after debrief collection so it cannot surface over the next mission
    // board while the player is choosing a new contract.
    //
    // A player's first-ever mission always gets the full post-mission
    // survey set — it's their first encounter with the mechanic. Every
    // mission after that only surveys the PostHog-gated repeat cohort, so
    // most players aren't stopped by a popup after every single mission.
    const isFirstMissionEver = newMissionsDone === 1
    if (isFirstMissionEver || isRepeatSurveyEligible()) {
      enqueueSurvey('lnm_mission_friction', 0)
      enqueueSurvey('lnm_mining_feel', 60_000)
      if (completedMission?.payload?.type === 'rover') enqueueSurvey('lnm_rover_clarity', 60_000)
      if (current.player.missionsDone >= 1 && !completedIsStoryMission && !completedIsProgramOperation) {
        enqueueSurvey('lnm_client_pick', 60_000)
      }
    }
    if (current.player.explorationUnlocked) enqueueSurvey('lnm_free_ops_first', 5000)
    if (isFirstMissionEver) {
      enqueueSurvey('lnm_m1_complete', 3000)
      enqueueSurvey('lnm_progression_feel', 8000)
    }
    // Guided-mission-2 feedback is split between players rather than both
    // landing on everyone — which survey a player sees is decided by the
    // `landnam-milestone-survey-variant` PostHog flag. Since SSL-332 mission 2
    // is the Transport lesson (after the Prospector purchase), so the 'm2'
    // cohort gets the mission-choice / rocket surveys and the 'm3' cohort the
    // transport surveys at the same milestone. `milestone_reached` fires
    // regardless of variant.
    if (newMissionsDone === 2) {
      captureGameEvent('milestone_reached', { milestone: 'm2' })
    }
    const milestoneVariant = getMilestoneSurveyVariant()
    // Split 2026-08-27 (KES-262) — was one 4-question survey paged in a
    // single modal; now 4 single-question surveys enqueued together and let
    // the existing 60s-gap FIFO dispatcher (lib/surveys.ts) space them out.
    if (newMissionsDone === 2 && milestoneVariant === 'm2') {
      enqueueSurvey('lnm_m2_mission_choice', 3000)
      enqueueSurvey('lnm_m2_rocket_clarity', 3000)
      enqueueSurvey('lnm_m2_rating', 3000)
      enqueueSurvey('lnm_m2_freetext', 3000)
    }
    if (newMissionsDone === 2 && milestoneVariant === 'm3') {
      enqueueSurvey('lnm_m3_transport_clarity', 5000)
      enqueueSurvey('lnm_m3_client_choice', 5000)
      enqueueSurvey('lnm_m3_rating', 5000)
      enqueueSurvey('lnm_m3_freetext', 5000)
    }
    // Guided missions are followed by the silo build, not a mission at the next
    // sequence, so only count "ran out of missions" from the first Exploration
    // tier onward (the same point it could first fire before SSL-332).
    if (newMissionsDone >= SELF_DIRECTED_MISSION_SEQUENCE && !catalog.missions.some(m => m.sequence === newMissionsDone + 1)) enqueueSurvey('lnm_end_of_content', 5000)
  }, [addToast, catalog.missions, persistence, setState, stampResearch, stateRef])

  /** SSL-553: settle the delivery sheet. The silo share settles here; the client share runs through the debrief ledger. */
  const onHomeDelivery = useCallback((split: HomeSplit) => {
    const current = stateRef.current
    if (!releaseStateRouteAllowed(current) || current.screen !== 'debrief' || !current.player.homeDeliveryPending || !current.lastCargo) return
    const mission = current.missionId
      ? catalog.missions.find(m => m.id === current.missionId) ?? current.player.dailyClientPool?.missions.find(m => m.id === current.missionId)
      : undefined
    if (mission && missionPickGate(current.player, catalog, mission, current.targetId ?? undefined)) return
    const demand = clientDemand(mission, current.lastCargo)
    const payout = clientPayout(mission, split, demand, current.player.missionsDone)
    const affinity = payout > 0 && mission?.client ? Math.max(0, mission.payout.affinity) : 0
    // SSL-751: settle the silo share, then show the debrief. Closing the run here sent the
    // contract to the log without its debrief; the debrief's Complete button now closes it.
    setState(s => (s.screen !== 'debrief' || !s.player.homeDeliveryPending || !s.lastCargo)
      ? s
      : applyHomeSplit(s, split, s.lastCargo, { payout, affinity }).state)
  }, [catalog, setState, stateRef])

  return {
    setPlayer, setMissionId, setTargetId, setRocket, setLastCargo,
    onPickMission, onPickTarget, onPurchaseRocket, onMoveStagedRocket, onFabricateRocketPart, onAssembleFabricatedRocket, onTransferToLaunchpad, onDismantleStagedRocket, onLaunch, onRedeemFragments, onCombineFragments, resumeMissionRun,
    onMiningDone, onDeliveryArrived, onPartsStored, onDeliveryUnloadComplete, onReturnArrived, onDebriefDone, onHomeDelivery, onSellToClient,
    onLandingTouchdown, onRedockComplete, onStartRoverDispatch, onAdvanceRoverDispatch,
    gainResearchXP, startSurveyScan, aimSurveyScan, captureSurveyScan, cancelSurveyScan, resolveSurveyScan, unlockBlueprint,
  }
}
