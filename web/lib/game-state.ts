import { sanitizeIdleSites, mergeIdleSites } from './systems/IdleClientMining'
import { pauseOutOfReleaseRoute, parkLegacyClientRun, isLegacyClientRun } from '@/lib/release-route-recovery'
import { RETIRED_SCREENS } from '@/lib/game-screens'
import { communityWorlds, mergeAgencyCommunity } from '@/lib/agency/community'
import { fleetLaunchTimes, mergeAgencyLaunches } from '@/lib/agency/fleet'
import { mergeAgencyLevels, mergeAgencyUnlocks, translateConstruction } from '@/lib/agency/construction-translation'
import { sanitizeMissionPlans, sanitizeDeliveryReceipts } from '@/lib/mission-planner'
import { mergePassportWeeks, mergeFirstStamps, sanitizeFirstStamps } from '@/lib/research/passport'
import { earnedRocketParts, sanitizeLivery } from '@/lib/launchpad/workshop'
import { asLoadout } from '@/lib/launchpad/rocketBuilder'
import { mergeProbeObservations } from './probes/field-probe'
import { sanitizeGroundTelescopeLevels } from './ground-telescope-upgrades'
import { mergeCraftServicedAt, mergeStormDays } from '@/lib/agency/condition'
import { mergeClientSales } from './client-sales'
import { mergeStamps, sanitizeStamps } from '@/lib/research/stamps'
import { mergeResearchRecords, sanitizeResearchRecords } from '@/lib/research/weekly'
import { applyMergedLedger } from './sync/ledger'
import { mergeRoverDispatchJobs, sanitizeRoverDispatchJobs } from './systems/RoverDispatchSystem'
import { mergeMiningSettlements, mergeOutposts, outpostsForPlayer, sanitizeMiningSettlements } from './systems/MiningSettlementSystem'
import { STARTING_FRANCS } from '@/lib/data/economy'
import { canonicalSaturnLabel } from '@/lib/saturn-label'
import { sanitizeBadges } from '@/lib/data/sky-events'
import { reconcileOrionidsFinds, sanitizeMeteoriteMastery, sanitizeOrionidsFinds } from '@/lib/orionids/finds'
import { sanitizeFireballCaughtAt, sanitizeFireballSpotter } from '@/lib/orionids/fireball'
import { mergeNightCatches, sanitizeNightCatches } from '@/lib/orionids/night-catches'
import { fragmentsFromSave, mergeFragments } from '@/lib/orionids/fragments'
import { detectOrionidsProgress } from '@/lib/orionids/progress'
import { mergeShowerLedgers } from '@/lib/orionids/shower-ledger'
import { mergeShowerChains } from '@/lib/orionids/chain'
import { mergeProbes } from '@/lib/probes/survey-probe'
import type { CompletedMissionRecord, GameState, Player, Screen } from '@/lib/game-types'
import { OWN_PROGRAM_CLIENT_ID, TARGETS } from '@/lib/data'
import { STARTER_BASE_PLACED, STARTER_BASE_PLOTS } from '@/lib/data/starter-base'
import { findTargetStructure } from '@/lib/data/target-structures'
import { resolveConstructionState } from '@/lib/systems/ConstructionSystem'
import { EARTH_BASE_SCOPE } from '@/lib/scene-scope'
import { aestDateKey, type ClientBuildCompletionEvent } from '@/lib/systems/DailyEconomySystem'
import { EMPTY_FLIGHT_PLAN } from '@/lib/systems/FlightPlanSystem'
import { dropScrubbedRuns, dropSettledMissionRuns, withoutActivePausedRuns } from '@/lib/systems/MissionRunLifecycle'
import { GAME_SCREENS, migrateScreenId } from '@/lib/game-screens'
import { migrateSimplifiedSave } from '@/lib/save-migrations'
import { sanitizeEarthBiome } from '@/lib/scene/base-world'
import { sanitizePlayerLocation } from '@/lib/data/sky-event-window'
import { mergeSkyMaps } from '@/lib/research/sky-map'
import { withFirstOutpostClientGrant } from '@/lib/progression/playerOutpost'

// Represents untrusted/partial saved state (e.g. from localStorage or remote sync)
// where player fields are optional since older saves may be missing new fields.
export type PartialSave = Omit<Partial<GameState>, 'player'> & { player?: Partial<Player> }


export const DEFAULT_STATE: GameState = {
  screen: 'missions',
  player: {
    francs: STARTING_FRANCS,
    activeMission: null,
    missionCount: 1,
    pendingLaunch: false,
    stagedRockets: [],
    selectedStagedRocketId: undefined,
    pendingRocketId: undefined,
    pendingRocketLocation: undefined,
    placed: [...STARTER_BASE_PLACED],
    placementPlots: { ...STARTER_BASE_PLOTS },
    groundTelescopeGrandfathered: false,
    controlBuilt: false,
    missionsDone: 0,
    explorationUnlocked: false,
    flightPlan: EMPTY_FLIGHT_PLAN,
    clientMissions: {},
    completedMissions: [],
    clientStreaks: {},
    clientCooldowns: {},
    researchAnnotations: 0,
    remoteStorage: {},
    earthBiome: 'mountains',
    earthBiomeMoveUsed: false,
    skyEventLocation: null,
    loanDebt: 0,
    loanOffered: false,
    seen_planets: [],
    roverDeployments: [],
    roverDispatchJobs: {},
    outposts: {},
    miningSettlements: {},
    roverTerrainClassifications: {},
    clientTerritories: {},
    tessClassifications: {},
    artifactNarrativeSeenAt: null,
    asteroidClassifications: {},
    saturnClassifications: {},
    saturnActiveFrameId: null,
    moonSurveyCharts: {},
    badges: {},
    orionidsFinds: {},
    meteoriteMastery: 0,
    orionidsFragments: { caught: 0, redeemed: 0 },
    orionidsEventStage: 0,
    orionidsLookedUpAt: null,
    orionidsNightCatches: null,
    fireball2026CaughtAt: null,
    fireballSpotter: { readAt: null, passedAt: null },
    saturnImagerLaunchedAt: null,
    instrumentDigestNotifiedOn: {},
    researchStamps: {},
    researchUniversalFragments: 0,
    researchPurchases: {},
    researchCosmetics: [],
    researchPermanentBonuses: {},
    communityBonus: undefined,
    dismissedHubPrompts: {},
    discoveredExoplanetTargets: {},
    transitSatelliteLevel: 1,
    transitSatelliteLaunchedAt: null,
    planetScanSatelliteLaunchedAt: null,
    deepSpaceTelescopeBuilt: false,
    deepSpaceTelescopeLevel: 1,
    deepSpaceTelescopeLaunchedAt: null,
    deepSpaceTelescopeMissionCompletedAt: null,
    researchXP: 0,
    unlockedBlueprints: [],
  },
  missionId: null,
  targetId: null,
  missionBoardScope: EARTH_BASE_SCOPE,
  rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
  lastCargo: null,
  deliveredCargo: null,
  tutorial: false,
  doneSteps: {},
  popup: null,
  menuOpen: false,
}

// Renamed from "contractor" to "client" terminology (STS-535). Old saves in
// localStorage and PocketBase's game_states.state JSON still carry the old
// field names, so remap them onto the new ones here — the single choke point
// both loadState() and the PocketBase remote-sync path run saves through.
function migrateLegacyContractorFields(player: Partial<Player>): Partial<Player> {
  const legacy = player as Record<string, unknown>
  const migrated: Partial<Player> = { ...player }
  if (migrated.clientMissions === undefined && legacy.contractorMissions) migrated.clientMissions = legacy.contractorMissions as Player['clientMissions']
  if (migrated.clientStreaks === undefined && legacy.contractorStreaks) migrated.clientStreaks = legacy.contractorStreaks as Player['clientStreaks']
  if (migrated.clientCooldowns === undefined && legacy.contractorCooldowns) migrated.clientCooldowns = legacy.contractorCooldowns as Player['clientCooldowns']
  if (migrated.lastClient === undefined && legacy.lastContractor) migrated.lastClient = legacy.lastContractor as Player['lastClient']
  if (migrated.clientTerritories === undefined && legacy.contractorTerritories) migrated.clientTerritories = legacy.contractorTerritories as Player['clientTerritories']
  if (migrated.dailyClientPool === undefined && legacy.dailyContractorPool) migrated.dailyClientPool = legacy.dailyContractorPool as Player['dailyClientPool']
  if (migrated.clientStructures === undefined && legacy.contractorStructures) migrated.clientStructures = legacy.contractorStructures as Player['clientStructures']
  if (Array.isArray(migrated.clientStructures)) {
    migrated.clientStructures = migrated.clientStructures.map(s => {
      const legacyStructure = s as unknown as Record<string, unknown>
      if (s.clientId !== undefined || !legacyStructure.contractorId) return s
      return { ...s, clientId: legacyStructure.contractorId as string }
    })
  }
  if (Array.isArray(migrated.roverDeployments)) {
    migrated.roverDeployments = migrated.roverDeployments.map(d => {
      const legacyDeployment = d as unknown as Record<string, unknown>
      if (d.clientId !== undefined || !legacyDeployment.contractorId) return d
      return { ...d, clientId: legacyDeployment.contractorId as string }
    })
  }
  return migrated
}

function normalizeCompletedMissions(value: unknown): CompletedMissionRecord[] {
  if (!Array.isArray(value)) return DEFAULT_STATE.player.completedMissions ?? []
  return value.filter((entry): entry is CompletedMissionRecord => {
    if (!entry || typeof entry !== 'object') return false
    const record = entry as Partial<CompletedMissionRecord>
    return typeof record.id === 'string'
      && typeof record.title === 'string'
      && typeof record.completedAt === 'number'
      && Number.isFinite(record.completedAt)
      && (record.clientName === undefined || typeof record.clientName === 'string')
      && (record.targetName === undefined || typeof record.targetName === 'string')
      && (record.runId === undefined || typeof record.runId === 'string')
      && (record.researchXpAwarded === undefined || (typeof record.researchXpAwarded === 'number' && Number.isFinite(record.researchXpAwarded) && record.researchXpAwarded >= 0))
      && (record.kind === undefined || record.kind === 'client' || record.kind === 'program')
  }).slice(-100).map(record => ({ ...record, title: canonicalSaturnLabel(record.title) }))
}

export function normalizeState(input: PartialSave): GameState {
  // visualFixture is a dev-preset-only switch: it must never be persisted into
  // a real save (a seeded or reloaded account would bypass the live feed).
  const { visualFixture: _visualFixture, ...savedInput } = input
  const player: Partial<Player> = migrateSimplifiedSave(migrateLegacyContractorFields(input.player ?? {}) as Record<string, unknown>) as Partial<Player>
  // Read the retired flag once so existing saves keep their earned access; the
  // normalized state below stores only explorationUnlocked.
  const legacyExplorationAccess = (input.player as Record<string, unknown> | undefined)?.['freeOperations'] === true
  const { freeOperations: _retiredFlag, ...normalizedPlayer } = player as Partial<Player> & { freeOperations?: boolean }
  const savedMissionsDone = Number.isFinite(player.missionsDone)
    ? Math.max(0, Math.floor(player.missionsDone ?? 0))
    : DEFAULT_STATE.player.missionsDone
  // Old saves can still contain an untouched agency tutorial. Its first-run
  // state is now the solar-system map, with the starter launch site ready.
  // An active mission or any completed mission is real progress and is kept.
  const migrateOldFirstRun = savedMissionsDone === 0
    && !player.activeMission
    && !player.planetScanSatelliteLaunchedAt
    && (!Array.isArray(player.completedMissions) || player.completedMissions.length === 0)
    && (!Array.isArray(player.placed) || player.placed.length === 0)
  const savedScreen = migrateScreenId(input.screen)
  const screen = migrateOldFirstRun ? 'missions' : savedScreen && GAME_SCREENS.includes(savedScreen) ? savedScreen : DEFAULT_STATE.screen
  const missionId = migrateOldFirstRun ? null : typeof input.missionId === 'string' ? input.missionId : null
  const targetId = missionId && !migrateOldFirstRun && typeof input.targetId === 'string' ? input.targetId : null
  const savedScope = input.missionBoardScope
  const missionBoardScope = savedScope?.kind === 'body' && typeof savedScope.id === 'string' && savedScope.id.length > 0
    ? { kind: 'body' as const, id: savedScope.id, label: savedScope.label || savedScope.id }
    : EARTH_BASE_SCOPE
  const completedMissions = normalizeCompletedMissions(player.completedMissions)
  const orionidsProgress = detectOrionidsProgress({ ...player, completedMissions })
  // Raises only: a save that already finished the radio mission (stage 3) keeps it. Stage 1 is retired
  // (the rover observation step was removed), so anyone who ran the shower reads as stage 2.
  const orionidsEventStage = orionidsProgress.completed
    ? Math.max(player.orionidsEventStage ?? 0, 3) as 0 | 1 | 2 | 3
    : orionidsProgress.attempted
      ? Math.max(player.orionidsEventStage ?? 0, 2) as 0 | 1 | 2 | 3
      : player.orionidsEventStage ?? 0
  const researchXP = Number.isFinite(player.researchXP)
    ? Math.max(0, Math.floor(player.researchXP ?? 0))
    : DEFAULT_STATE.player.researchXP
  const unlockedBlueprints = Array.isArray(player.unlockedBlueprints)
    ? Array.from(new Set(player.unlockedBlueprints.filter((id): id is string => typeof id === 'string' && id.length > 0)))
    : DEFAULT_STATE.player.unlockedBlueprints
  const tessClassifications = player.tessClassifications && typeof player.tessClassifications === 'object'
    ? player.tessClassifications
    : DEFAULT_STATE.player.tessClassifications
  const asteroidClassifications = player.asteroidClassifications && typeof player.asteroidClassifications === 'object'
    ? player.asteroidClassifications
    : DEFAULT_STATE.player.asteroidClassifications
  const saturnClassifications = player.saturnClassifications && typeof player.saturnClassifications === 'object'
    ? player.saturnClassifications
    : DEFAULT_STATE.player.saturnClassifications
  const moonSurveyCharts = player.moonSurveyCharts && typeof player.moonSurveyCharts === 'object'
    ? player.moonSurveyCharts
    : DEFAULT_STATE.player.moonSurveyCharts
  const badges = sanitizeBadges(player.badges)
  const roverTerrainClassifications = player.roverTerrainClassifications && typeof player.roverTerrainClassifications === 'object'
    ? player.roverTerrainClassifications
    : DEFAULT_STATE.player.roverTerrainClassifications
  const discoveredExoplanetTargets = player.discoveredExoplanetTargets && typeof player.discoveredExoplanetTargets === 'object'
    ? player.discoveredExoplanetTargets
    : DEFAULT_STATE.player.discoveredExoplanetTargets
  const reconciledFinds = reconcileOrionidsFinds({
    badges,
    orionidsFinds: sanitizeOrionidsFinds(player.orionidsFinds),
    meteoriteMastery: sanitizeMeteoriteMastery(player.meteoriteMastery),
    tessClassifications,
    discoveredExoplanetTargets,
  })
  const instrumentDigestNotifiedOn = player.instrumentDigestNotifiedOn
    && typeof player.instrumentDigestNotifiedOn === 'object'
    && !Array.isArray(player.instrumentDigestNotifiedOn)
    ? Object.fromEntries(
      Object.entries(player.instrumentDigestNotifiedOn)
        .filter((entry): entry is [string, string] =>
          typeof entry[0] === 'string'
          && entry[0].length > 0
          && typeof entry[1] === 'string'
          && /^\d{4}-\d{2}-\d{2}$/.test(entry[1])
        )
    )
    : DEFAULT_STATE.player.instrumentDigestNotifiedOn
  const dismissedHubPrompts = player.dismissedHubPrompts
    && typeof player.dismissedHubPrompts === 'object'
    && !Array.isArray(player.dismissedHubPrompts)
    ? Object.fromEntries(
      Object.entries(player.dismissedHubPrompts)
        .filter((entry): entry is [string, number] =>
          typeof entry[0] === 'string'
          && entry[0].length > 0
          && Number.isFinite(entry[1])
        )
        .map(([key, value]) => [key, Math.max(0, Math.floor(value))])
    )
    : DEFAULT_STATE.player.dismissedHubPrompts
  const transitSatelliteLevel = Number.isFinite(player.transitSatelliteLevel)
    ? Math.max(1, Math.floor(player.transitSatelliteLevel ?? 1))
    : DEFAULT_STATE.player.transitSatelliteLevel
  const deepSpaceTelescopeLevel = Number.isFinite(player.deepSpaceTelescopeLevel)
    ? Math.max(1, Math.floor(player.deepSpaceTelescopeLevel ?? 1))
    : DEFAULT_STATE.player.deepSpaceTelescopeLevel
  const clientStructures = Array.isArray(player.clientStructures)
    ? player.clientStructures.map(record => {
      const blueprint = findTargetStructure(record.structureKind)
      return blueprint ? resolveConstructionState(record, blueprint.buildTimeMs) : record
    })
    : []
  // Only completed player-built client structures count toward the daily
  // company cycle. Mission count, cargo runs, and player-owned program work
  // deliberately never create these events.
  const existingBuildEvents = Array.isArray(player.clientBuildEvents)
    ? player.clientBuildEvents
    : []
  const buildEventsById = new Map(existingBuildEvents.map(event => [event.eventId, event]))
  for (const record of clientStructures) {
    if (record.state !== 'operational' || !record.completedAt || record.clientId === OWN_PROGRAM_CLIENT_ID) continue
    const eventId = `client-build:${record.clientId}:${record.targetId}:${record.structureKind}:${record.completedAt}`
    if (!buildEventsById.has(eventId)) {
      buildEventsById.set(eventId, {
        eventId,
        clientId: record.clientId,
        completedOn: aestDateKey(new Date(record.completedAt)),
        kind: 'player-built-client-work',
      } satisfies ClientBuildCompletionEvent)
    }
  }
  const clientBuildEvents = [...buildEventsById.values()].sort((left, right) => left.eventId.localeCompare(right.eventId))

  // `placed` is the record of what the player actually built; the per-structure
  // booleans are conveniences derived from it. They can disagree: a save made
  // before `applyPlaceStructure` started setting a flag has the structure in
  // `placed` and the flag false, which is why the hub kept telling players to
  // "Build a Space Telescope" they had already built. Derive the
  // flags from `placed` so the two can never drift again — and OR rather than
  // overwrite, so a flag set by any other route still counts.
  const savedPlaced = migrateOldFirstRun
    ? [...STARTER_BASE_PLACED]
    : Array.isArray(player.placed) ? player.placed : []
  // Scanning Station is retired (KES-333); strip it from any older save so it
  // can never resurface as a placed structure.
  const placedList = savedPlaced.filter(kind => kind !== 'scan-station')
  const placementPlots = migrateOldFirstRun
    ? { ...STARTER_BASE_PLOTS }
    : Object.fromEntries(
        Object.entries(player.placementPlots ?? {}).filter(([kind]) => kind !== 'scan-station')
      )
  const builtFrom = (kind: string, flag: boolean | undefined) => !!flag || placedList.includes(kind)
  // The transit and deep space telescopes are one instrument: either flag marks it launched.
  const telescopeLaunchedAt = player.transitSatelliteLaunchedAt ?? player.deepSpaceTelescopeLaunchedAt ?? null
  const deepSpaceTelescopeBuilt = builtFrom('deep-space-telescope', player.deepSpaceTelescopeBuilt) || !!telescopeLaunchedAt
  // Preserve recorded unlocks. Fresh saves stay in the Moon-first exploration
  // path until their first lunar expedition (or the legacy three-mission gate).
  const missionsDone = savedMissionsDone
  const explorationUnlocked = legacyExplorationAccess || player.explorationUnlocked === true
    || missionsDone >= 3
    || (!!player.flightPlan?.completed?.mining && !!player.flightPlan?.completed?.part)
    || completedMissions.some(record => record.targetId === 'moon' && record.id !== 'story-planet-scan-satellite-launch')
  // A save that has flown a mission but never recorded the mining try (a legacy or
  // reconciled save) must not be told to "Tap the tower" for a first run again. Only
  // repair a plan that was started: a never-started legacy save keeps its own finished rule.
  const savedPlan = migrateOldFirstRun ? EMPTY_FLIGHT_PLAN : player.flightPlan
  const planStarted = !!savedPlan && !!(savedPlan.activeSince || savedPlan.replayTry || savedPlan.completed?.mining || savedPlan.completed?.scan || savedPlan.completed?.part)
  const flightPlan = savedPlan && planStarted && missionsDone > 0 && !savedPlan.completed?.mining && !savedPlan.replayTry
    ? { ...savedPlan, completed: { ...savedPlan.completed, mining: true as const } }
    : savedPlan
  const legacyClaim = input.pendingTerritoryClaimFor as unknown as { targetId: string; clientId?: string; contractorId?: string } | undefined
  const pendingTerritoryClaimFor = legacyClaim
    ? { targetId: legacyClaim.targetId, clientId: legacyClaim.clientId ?? legacyClaim.contractorId ?? '' }
    : undefined
  const stagedRockets = player.activeMission && !isLegacyClientRun(player.activeMission) ? [] : (player.stagedRockets ?? (player.pendingLaunch && player.pendingRocketId && missionId && targetId
    ? [{
        id: `legacy-${player.pendingRocketId}-${missionId}-${targetId}`,
        rocketId: player.pendingRocketId,
        rocket: { ...DEFAULT_STATE.rocket, ...input.rocket },
        location: player.pendingRocketLocation ?? 'launchpad',
        source: player.pendingRocketSource ?? 'company',
        missionId,
        targetId,
        deliveryTargetId: input.deliveryTargetId,
      }]
    : []))
  // A save from before the loadout was pinned has staged vehicles with no fit
  // of their own. Freeze each on the bench fit it was built with, so a later
  // Workshop edit cannot change a rocket that is already waiting on the pad.
  const pinnedStagedRockets = stagedRockets.map(vehicle => vehicle.loadout
    ? vehicle
    : { ...vehicle, loadout: asLoadout(player.shipCustomizerParts) })
  const repairedPlayer: Player = { ...DEFAULT_STATE.player, ...normalizedPlayer, roverDispatchJobs: sanitizeRoverDispatchJobs(player.roverDispatchJobs), outposts: outpostsForPlayer(player.outposts, player.firstOutpostPlacedAt, player.landedSites), miningSettlements: sanitizeMiningSettlements(player.miningSettlements), idleClientSites: sanitizeIdleSites(player.idleClientSites), agencyLaunches: mergeAgencyLaunches(player.agencyLaunches, undefined), missionPlans: sanitizeMissionPlans(player.missionPlans), deliveryReceipts: sanitizeDeliveryReceipts(player.deliveryReceipts), rocketLivery: sanitizeLivery(player.rocketLivery), researchRocketParts: earnedRocketParts(player), probeObservations: mergeProbeObservations(player.probeObservations), missionsDone, explorationUnlocked, flightPlan, completedMissions, clientStructures, clientBuildEvents, placed: placedList, groundTelescopeGrandfathered: typeof player.groundTelescopeGrandfathered === 'boolean' ? player.groundTelescopeGrandfathered : placedList.includes('ground-telescope'), groundTelescopeLevels: sanitizeGroundTelescopeLevels(player.groundTelescopeLevels), padLaunches: typeof player.padLaunches === 'number' && Number.isFinite(player.padLaunches) ? Math.max(0, Math.floor(player.padLaunches)) : 0, placementPlots, researchXP, unlockedBlueprints, tessClassifications, asteroidClassifications, saturnClassifications, moonSurveyCharts, badges: reconciledFinds.badges ?? badges, orionidsFinds: reconciledFinds.orionidsFinds ?? {}, meteoriteMastery: reconciledFinds.meteoriteMastery ?? 0, fireball2026CaughtAt: sanitizeFireballCaughtAt(player.fireball2026CaughtAt), fireballSpotter: sanitizeFireballSpotter(player.fireballSpotter), orionidsFragments: fragmentsFromSave(player.orionidsFragments, sanitizeNightCatches(player.orionidsNightCatches)?.count), orionidsLookedUpAt: typeof player.orionidsLookedUpAt === 'number' && Number.isFinite(player.orionidsLookedUpAt) ? player.orionidsLookedUpAt : null, orionidsNightCatches: sanitizeNightCatches(player.orionidsNightCatches), roverTerrainClassifications, discoveredExoplanetTargets, instrumentDigestNotifiedOn, researchStamps: sanitizeStamps(player.researchStamps), researchFirstStamps: sanitizeFirstStamps(player.researchFirstStamps), researchPassportWeeks: mergePassportWeeks(player.researchPassportWeeks, undefined), researchRecords: sanitizeResearchRecords(player.researchRecords), dismissedHubPrompts, transitSatelliteLevel, deepSpaceTelescopeLevel,
      orionidsEventStage,
      // A run has crossed the launch boundary. If an older/stale save carries
      // both flags, the active run wins so the Hub cannot render "Ready" or
      // offer the assembly flow after the rocket has already left the pad.
      pendingLaunch: player.activeMission ? false : (player.pendingLaunch ?? DEFAULT_STATE.player.pendingLaunch),
      pendingRocketId: player.activeMission ? undefined : player.pendingRocketId,
      // Old saves staged a vehicle directly on the pad. Preserve that progress;
      // only newly purchased or fabricated vehicles start in the Hangar.
      pendingRocketLocation: player.activeMission ? undefined : player.pendingLaunch
        ? (player.pendingRocketLocation ?? 'launchpad')
        : undefined,
      // Convert the former single pending-vehicle save shape into the prepared
      // vehicle ledger, then pin any pre-change vehicle to the bench fit.
      stagedRockets: pinnedStagedRockets,
      selectedStagedRocketId: player.activeMission ? undefined : (player.selectedStagedRocketId ?? (player.pendingLaunch && player.pendingRocketId && missionId && targetId
        ? `legacy-${player.pendingRocketId}-${missionId}-${targetId}`
        : undefined)),
      deepSpaceTelescopeBuilt,
      transitSatelliteLaunchedAt: telescopeLaunchedAt ?? (player.deepSpaceTelescopeBuilt ? Date.now() : null),
      deepSpaceTelescopeLaunchedAt: telescopeLaunchedAt ?? (player.deepSpaceTelescopeBuilt ? Date.now() : null),
      earthBiome: sanitizeEarthBiome(player.earthBiome),
      earthBiomeMoveUsed: player.earthBiomeMoveUsed === true,
      skyEventLocation: sanitizePlayerLocation(player.skyEventLocation),
      pausedMissionRuns: withoutActivePausedRuns({
        activeMission: normalizedPlayer.activeMission ?? null,
        missionRunId: normalizedPlayer.missionRunId,
        transitStartedAt: normalizedPlayer.transitStartedAt,
        pausedMissionRuns: normalizedPlayer.pausedMissionRuns,
      }),
  }
  return {
    ...DEFAULT_STATE,
    ...savedInput,
    screen,
    missionId,
    targetId,
    missionBoardScope,
    rocket: { ...DEFAULT_STATE.rocket, ...input.rocket },
    player: repairedPlayer,
    doneSteps: migrateOldFirstRun ? {} : { ...DEFAULT_STATE.doneSteps, ...input.doneSteps },
    // The retired private emergency-loan popup must not survive an old save.
    popup: input.popup === 'loan' || input.popup === 'tutorial-complete' || input.popup === 'agency-training' || input.popup === undefined ? null : input.popup,
    // The legacy agency coach is retired from the web first-run flow.
    tutorial: false,
    ...(pendingTerritoryClaimFor ? { pendingTerritoryClaimFor } : {}),
  }
}

// SSL-332 retired the M2 Prospector bulk haul (generated "Heavy Haul" rows and
// PocketBase's m2-silicon). A save caught mid-run on one has no mission to
// resume, so drop that run and hand the player back to the Hub, where the
// Transport lesson picks up as guided mission 2.
export function isRetiredOnboardingMission(id: string | null | undefined): boolean {
  return !!id && (id.startsWith('generated-s2-') || id === 'm2-silicon')
}

function dropRetiredOnboardingRun(input: GameState): GameState {
  const activeId = input.player.activeMission?.id
  const pausedRuns = input.player.pausedMissionRuns ?? []
  const pausedRetired = pausedRuns.some(run => isRetiredOnboardingMission(run.missionId))
  if (!isRetiredOnboardingMission(input.missionId) && !isRetiredOnboardingMission(activeId) && !pausedRetired) return input
  const runIsRetired = isRetiredOnboardingMission(input.missionId) || isRetiredOnboardingMission(activeId)
  return {
    ...input,
    ...(runIsRetired ? { screen: 'hub' as Screen, missionId: null, targetId: null, deliveryTargetId: null, lastCargo: null } : {}),
    player: {
      ...input.player,
      ...(runIsRetired ? {
        activeMission: null,
        missionPhase: undefined,
        missionRunId: undefined,
        missionStartedAt: undefined,
        debriefPending: false,
        pendingLaunch: false,
        pendingRocketId: undefined,
        stagedRockets: (input.player.stagedRockets ?? []).filter(rocket => !isRetiredOnboardingMission(rocket.missionId)),
        selectedStagedRocketId: undefined,
      } : {}),
      pausedMissionRuns: pausedRuns.filter(run => !isRetiredOnboardingMission(run.missionId)),
    },
  }
}

/**
 * A save whose run is still in flight but whose mission and target ids were cleared (the load check used to do
 * that for catalog-only missions) gets them back from the run: the mission id is the run's own id, and the
 * target is the one the run label names ("Type → Target"). Without them Resume has nothing to open.
 */
function restoreInFlightRunIds(input: GameState): GameState {
  const run = input.player.activeMission
  if (!run || (input.missionId && input.targetId)) return input
  const missionId = input.missionId ?? run.id
  const targetName = run.label.split(' → ').pop()
  const targetId = input.targetId
    ?? run.target?.id
    ?? TARGETS.find(t => t.name === targetName)?.id
    ?? Object.values(input.player.discoveredExoplanetTargets ?? {}).find(t => t.name === targetName)?.id
    ?? null
  return { ...input, missionId, targetId }
}

function repairStateRoute(rawInput: GameState): GameState {
  const input = pauseOutOfReleaseRoute(parkLegacyClientRun(restoreInFlightRunIds(dropScrubbedRuns(dropSettledMissionRuns(dropRetiredOnboardingRun(rawInput))))))
  // Preserve the requested scene even if its mission, target or unlock data is
  // temporarily unavailable. The scene renders its own empty/loading state;
  // state repair must never become a navigation command.
  // Screens retired from the game (SSL-892, cycle 11): a save that rests on one lands on the Base. Saved fields stay.
  if ((RETIRED_SCREENS as readonly string[]).includes(input.screen)) return { ...input, screen: 'hub' }
  // Repair the tutorial flag: during agency training (before Exploration),
  // tutorial must always be active. It can become false if the catalog had no next-sequence
  // mission at the moment onDebriefDone ran, leaving the Transport or Storage coach permanently dark.
  // Explicit skips are still respected: skipTutorial marks every step done, so the coach
  // finds no matching step and hides itself without needing tutorial=false.
  if (!input.player.explorationUnlocked && !input.tutorial) {
    return { ...input, tutorial: true }
  }
  return input
}


export function normalizeAndRepair(partial: PartialSave): GameState {
  return withFirstOutpostClientGrant(translateConstruction(repairStateRoute(normalizeState(partial))))
}

/**
 * Merge a remote game_states record onto the in-memory state.
 *
 * Extracted from useAuthSync's applyRecord so the precedence rules are
 * testable without standing up PocketBase, React and a Fly cold-start ladder.
 *
 * Two independent guards, both defending against a *stale remote* clobbering
 * newer local play (the remote load can resolve many seconds after mount):
 *
 *  1. Navigation (screen/missionId/targetId) — local wins once the player has
 *     moved off the default screen or picked a mission/target locally.
 *  2. Onboarding position (player/tutorial/doneSteps) — local wins unless
 *     remote is strictly further ahead by missionsDone.
 *
 * Guard 2's three fields describe ONE position and must always resolve from
 * the same side. They previously did not: player and tutorial came from the
 * monotonic guard while doneSteps fell out of the object spread, so a reset
 * player (missionsDone 0, placed []) could keep a remote half-finished
 * doneSteps map. Since the tutorial coach renders the first step for the
 * current screen that is NOT in doneSteps, {0,1,2} marked done disabled the
 * coach on build, hub and missions simultaneously — a fresh save with no
 * visible tutorial and no launchpad. See STS-576.
 */
// Per-key max of two Record<string, number> maps (union of keys, higher value
// wins per key). Used for resource-like accumulators on a missionsDone tie —
// see mergeRemoteState's RESOURCE_* lists below.
function maxMergeRecord(a: Record<string, number> | undefined, b: Record<string, number> | undefined): Record<string, number> {
  const result: Record<string, number> = { ...(a ?? {}) }
  for (const [key, value] of Object.entries(b ?? {})) {
    result[key] = Math.max(result[key] ?? 0, value)
  }
  return result
}

// Resource-like scalar fields where losing progress to a blanket "local wins"
// on a tie is a real regression (STS-635) — verified never decremented except
// by an intentional spend/consume the player themselves triggered, so taking
// the higher of local/remote is safe: neither side can be "more wrong" than
// the other, only further along, per its own explicit instruction (francs,
// stash, refinedGoods, researchXP, researchAnnotations) plus
// verified monotonic-only-increment accumulators of the same shape
// (clientMissions).
const RESOURCE_NUMBER_FIELDS = ['francs', 'researchXP', 'researchAnnotations'] as const
const RESOURCE_RECORD_FIELDS = ['stash', 'clientMissions'] as const

// Exoplanet discoveries are append-only: once a target has been confirmed it
// must survive a stale remote save just like placed structures and plots.
function mergeDiscoveredExoplanetTargets(
  local: Player['discoveredExoplanetTargets'],
  remote: Player['discoveredExoplanetTargets'],
): NonNullable<Player['discoveredExoplanetTargets']> {
  return { ...(remote ?? {}), ...(local ?? {}) }
}

// Instrument work is append-only too. A classification, a badge, or an
// instrument launch that exists on either side must survive the merge, or a
// stale save on the other device erases it from the Mission Log and drops the
// instrument off the Control Station.
function mergeKeyed<T>(local: Record<string, T> | undefined, remote: Record<string, T> | undefined): Record<string, T> {
  return { ...(remote ?? {}), ...(local ?? {}) }
}

// Cells are independent player work. Preserve both devices' markings without
// generating a completion reward during sync. Older whole-frame records are complete.
function mergeSaturnClassifications(local: Player['saturnClassifications'], remote: Player['saturnClassifications']): NonNullable<Player['saturnClassifications']> {
  const result = { ...(remote ?? {}) }
  for (const [id, record] of Object.entries(local ?? {})) {
    const other = result[id]
    if (!other) { result[id] = record; continue }
    if (!record.cells || !other.cells) { result[id] = !record.cells ? record : other; continue }
    const latest = record.submittedAt >= other.submittedAt ? record : other
    const cells = { ...other.cells }
    for (const [index, cell] of Object.entries(record.cells)) {
      const previous = cells[Number(index)]
      if (!previous || cell.submittedAt >= previous.submittedAt) cells[Number(index)] = cell
    }
    result[id] = { ...latest, cells, ...(record.completedAt || other.completedAt ? { completedAt: Math.max(record.completedAt ?? 0, other.completedAt ?? 0) } : {}) }
  }
  return result
}

function mergeBadges(local: Player['badges'], remote: Player['badges']): NonNullable<Player['badges']> {
  const out = { ...(remote ?? {}) }
  for (const [id, badge] of Object.entries(local ?? {})) {
    const other = out[id]
    if (!other || (badge.tier === 'gold' && other.tier !== 'gold')) out[id] = badge
  }
  return out
}

/** The later week wins for each telescope. */
function mergeTelescopeAim(local: Player['telescopeAim'], remote: Player['telescopeAim']): Player['telescopeAim'] {
  if (!local && !remote) return undefined
  const out = { ...(remote ?? {}) }
  for (const [id, aim] of Object.entries(local ?? {}) as [keyof NonNullable<Player['telescopeAim']>, { week: string; aim?: { ra: number; dec: number } }][]) {
    const other = out[id]
    if (!other || aim.week >= other.week) out[id] = aim
  }
  return out
}

function mergeResearchPath(local: Player['researchPath'], remote: Player['researchPath']): Player['researchPath'] {
  if (!local) return remote
  if (!remote || local.week > remote.week) return local
  if (remote.week > local.week) return remote
  if (local.path !== remote.path) return local
  return {
    ...local,
    claimedSteps: Array.from(new Set([...(remote.claimedSteps ?? []), ...(local.claimedSteps ?? [])])).sort((a, b) => a - b),
  }
}

function mergeOrionidsFinds(local: Player['orionidsFinds'], remote: Player['orionidsFinds']): NonNullable<Player['orionidsFinds']> {
  const out = { ...(remote ?? {}) }
  for (const [id, find] of Object.entries(local ?? {})) {
    const other = out[id]
    if (!other || (find.tier === 'gold' && other.tier !== 'gold')) out[id] = find
  }
  return out
}

function earliestStamp(local: number | null | undefined, remote: number | null | undefined): number | null | undefined {
  if (local && remote) return Math.min(local, remote)
  return local || remote || local
}

const INSTRUMENT_LAUNCH_FIELDS = ['transitSatelliteLaunchedAt', 'deepSpaceTelescopeLaunchedAt', 'saturnImagerLaunchedAt'] as const

export function mergeRemoteState(current: GameState, remoteState: PartialSave): GameState {
  const merged: GameState = { ...current, ...remoteState } as GameState

  const remoteMissionsDone = remoteState.player?.missionsDone ?? -1
  // A screen choice made in the live session is navigation state, even when
  // it is the default map. A stale save from another tab/device must not pull
  // a player back to the Hub/Launchpad immediately after they choose the map.
  const localRouteChanged = typeof remoteState.screen === 'string' && current.screen !== remoteState.screen
  const localHasProgressed = localRouteChanged
    || current.screen !== DEFAULT_STATE.screen
    || current.missionId !== null
    || current.targetId !== null
    // A newly completed run may leave the player on the default map with no
    // mission context. A stale remote debrief must not pull them back into the
    // run they just closed.
    || current.player.missionsDone > remoteMissionsDone
  if (localHasProgressed) {
    merged.screen = current.screen
    merged.missionId = current.missionId
    merged.targetId = current.targetId
  }

  // SSL-559: once both sides carry the progress ledger, no side "wins" wholesale. Every
  // field goes through the per-field merge below and additive progress comes from the ledger.
  const bothLedgered = !!current.syncLedger && !!(remoteState as Partial<GameState>).syncLedger
  const isTie = bothLedgered || current.player.missionsDone === remoteMissionsDone
  if (!bothLedgered && current.player.missionsDone > remoteMissionsDone) {
    // Local strictly ahead — unchanged from prior behavior: local player
    // wholesale, only placed/placementPlots unioned (construction is
    // monotonic within an onboarding stage; see the comment below).
    const remotePlaced = Array.isArray(remoteState.player?.placed) ? remoteState.player.placed : []
    const remotePlots = remoteState.player?.placementPlots ?? {}
    merged.player = {
      ...current.player,
      placed: Array.from(new Set([...current.player.placed, ...remotePlaced])),
      placementPlots: { ...remotePlots, ...current.player.placementPlots },
    }
    merged.tutorial = current.tutorial
    merged.doneSteps = current.doneSteps
  } else if (isTie && !(remoteMissionsDone > current.player.missionsDone && !bothLedgered)) {
    // A genuine tie (same missionsDone on both sides, e.g. an offline session
    // on one device while another device also played at the same mission
    // count) previously discarded every remote field but placed/placementPlots
    // wholesale. That silently dropped real remote progress on francs, stash,
    // refinedGoods, research, etc. (STS-635).
    //
    // Resolution, in order:
    //  1. Start from local (safe default for anything not explicitly handled
    //     below) unless remote's updatedAt is strictly newer than local's, in
    //     which case start from remote for the fields not covered by 2/3 —
    //     this is the "fields that aren't naturally can-only-grow" fallback
    //     (e.g. a boolean flag or anything else not in the resource lists).
    //  2. Resource-like scalars/records (RESOURCE_NUMBER_FIELDS /
    //     RESOURCE_RECORD_FIELDS) always take the max per field/key,
    //     regardless of which side "wins" the timestamp comparison above.
    //  3. placed/placementPlots keep their existing union logic unchanged.
    const remoteIsNewer = typeof remoteState.updatedAt === 'number'
      && typeof current.updatedAt === 'number'
      && remoteState.updatedAt > current.updatedAt
    const base = remoteIsNewer ? { ...current.player, ...remoteState.player } : { ...current.player }

    const remotePlaced = Array.isArray(remoteState.player?.placed) ? remoteState.player.placed : []
    const remotePlots = remoteState.player?.placementPlots ?? {}

    merged.player = {
      ...base,
      placed: Array.from(new Set([...current.player.placed, ...remotePlaced])),
      placementPlots: { ...remotePlots, ...current.player.placementPlots },
    }
    for (const field of RESOURCE_NUMBER_FIELDS) {
      const localValue = current.player[field] ?? 0
      const remoteValue = remoteState.player?.[field] ?? 0
      merged.player[field] = Math.max(localValue, remoteValue)
    }
    for (const field of RESOURCE_RECORD_FIELDS) {
      merged.player[field] = maxMergeRecord(current.player[field], remoteState.player?.[field])
    }
    // Onboarding-position fields deliberately keep pre-existing tie behavior
    // (local wins) — out of scope per STS-635, see the run-resumability
    // comment further down for why doneSteps/tutorial are handled separately
    // from ordinary player state.
    merged.tutorial = current.tutorial
    merged.doneSteps = current.doneSteps
  } else {
    merged.player = { ...current.player, ...remoteState.player }
    merged.tutorial = remoteState.tutorial ?? current.tutorial
    merged.doneSteps = remoteState.doneSteps ?? {}
  }

  // Site landings are durable milestones; an older remote save must not
  // erase a confirmed touchdown on this device (or vice versa).
  merged.player.landedSites = { ...(remoteState.player?.landedSites ?? {}), ...(current.player.landedSites ?? {}) }
  for (const [targetId, remoteSite] of Object.entries(remoteState.player?.landedSites ?? {})) {
    const localSite = current.player.landedSites?.[targetId]
    if (localSite && remoteSite.landedAt > localSite.landedAt) merged.player.landedSites[targetId] = remoteSite
  }
  merged.player.outposts = mergeOutposts(current.player.outposts, remoteState.player?.outposts)
  merged.player.miningSettlements = mergeMiningSettlements(current.player.miningSettlements, remoteState.player?.miningSettlements)

  merged.player.agencyUnlocks = mergeAgencyUnlocks(current.player.agencyUnlocks, remoteState.player?.agencyUnlocks)
  merged.player.agencyLevels = mergeAgencyLevels(current.player.agencyLevels, remoteState.player?.agencyLevels)
  merged.player.legacyProgressImported = !!(current.player.legacyProgressImported || remoteState.player?.legacyProgressImported)
  const legacyBodies = { ...current.player.legacyDiscoveredBodies }
  for (const [id, body] of Object.entries(remoteState.player?.legacyDiscoveredBodies ?? {})) {
    legacyBodies[id] = { ...body, rover: body.rover || !!legacyBodies[id]?.rover }
  }
  merged.player.legacyDiscoveredBodies = legacyBodies
  merged.player.seen_planets = [...new Set([...(current.player.seen_planets ?? []), ...(remoteState.player?.seen_planets ?? [])])]
  merged.player.roverDeployments = [...new Map([
    ...(remoteState.player?.roverDeployments ?? []), ...(current.player.roverDeployments ?? []),
  ].map(rover => [JSON.stringify([rover.roverId, rover.targetId, rover.clientId, rover.timestamp]), rover])).values()]

  // This map is monotonic and is written by the local classification flow.
  // Apply the union after the missionsDone branch so a stale remote player
  // cannot erase a target before runtimeCatalog builds its survey mission.
  merged.player.discoveredExoplanetTargets = mergeDiscoveredExoplanetTargets(
    current.player.discoveredExoplanetTargets,
    remoteState.player?.discoveredExoplanetTargets,
  )
  merged.player.tessClassifications = mergeKeyed(current.player.tessClassifications, remoteState.player?.tessClassifications)
  merged.player.asteroidClassifications = mergeKeyed(current.player.asteroidClassifications, remoteState.player?.asteroidClassifications)
  merged.player.saturnClassifications = mergeSaturnClassifications(current.player.saturnClassifications, remoteState.player?.saturnClassifications)
  merged.player.radioMeteorClassifications = mergeKeyed(current.player.radioMeteorClassifications, remoteState.player?.radioMeteorClassifications)
  merged.player.moonSurveyCharts = mergeKeyed(current.player.moonSurveyCharts, remoteState.player?.moonSurveyCharts)
  // Preserve a pending frame when an older save has no cursor. Never replace
  // an existing selection with the other device's selection.
  merged.player.saturnActiveFrameId = current.player.saturnActiveFrameId ?? remoteState.player?.saturnActiveFrameId ?? null
  merged.player.transitSatelliteLevel = Math.max(current.player.transitSatelliteLevel ?? 1, remoteState.player?.transitSatelliteLevel ?? 1)
  merged.player.deepSpaceTelescopeLevel = Math.max(current.player.deepSpaceTelescopeLevel ?? 1, remoteState.player?.deepSpaceTelescopeLevel ?? 1)
  merged.player.researchStampProjects = { ...remoteState.player?.researchStampProjects, ...current.player.researchStampProjects }
  for (const day of new Set([...Object.keys(remoteState.player?.researchStampProjects ?? {}), ...Object.keys(current.player.researchStampProjects ?? {})])) merged.player.researchStampProjects[day] = { ...remoteState.player?.researchStampProjects?.[day], ...current.player.researchStampProjects?.[day] }
  merged.player.researchFirstStamps = mergeFirstStamps(current.player.researchFirstStamps, remoteState.player?.researchFirstStamps)
  merged.player.researchPassportWeeks = mergePassportWeeks(current.player.researchPassportWeeks, remoteState.player?.researchPassportWeeks)
  merged.player.researchRecords = mergeResearchRecords(current.player.researchRecords, remoteState.player?.researchRecords)
  merged.player.missionPlans = sanitizeMissionPlans({ ...remoteState.player?.missionPlans, ...current.player.missionPlans })
  merged.player.deliveryReceipts = sanitizeDeliveryReceipts({ ...remoteState.player?.deliveryReceipts, ...current.player.deliveryReceipts })
  merged.player.idleClientSites = mergeIdleSites(current.player.idleClientSites, remoteState.player?.idleClientSites)
  merged.player.roverDispatchJobs = mergeRoverDispatchJobs(current.player.roverDispatchJobs, remoteState.player?.roverDispatchJobs)
  merged.player.researchStamps = mergeStamps(current.player.researchStamps, remoteState.player?.researchStamps)
  merged.player.researchRocketParts = [...new Set([...earnedRocketParts(current.player), ...earnedRocketParts(remoteState.player ?? {})])]
  const localAccent = current.player.agencyAccent
  const remoteAccent = remoteState.player?.agencyAccent
  merged.player.agencyAccent = (remoteAccent?.updatedAt ?? 0) > (localAccent?.updatedAt ?? 0) ? remoteAccent : localAccent
  merged.player.locationColourMissions = maxMergeRecord(current.player.locationColourMissions, remoteState.player?.locationColourMissions)
  merged.player.earthBiomeChosenAt = Math.max(current.player.earthBiomeChosenAt ?? 0, remoteState.player?.earthBiomeChosenAt ?? 0)
  const localLivery = sanitizeLivery(current.player.rocketLivery)
  const remoteLivery = sanitizeLivery(remoteState.player?.rocketLivery)
  merged.player.rocketLivery = remoteLivery.updatedAt > localLivery.updatedAt ? remoteLivery : localLivery
  merged.player.researchPath = mergeResearchPath(current.player.researchPath, remoteState.player?.researchPath)
  merged.player.telescopeAim = mergeTelescopeAim(current.player.telescopeAim, remoteState.player?.telescopeAim)
  merged.player.groundTelescopeLevels = sanitizeGroundTelescopeLevels(maxMergeRecord(current.player.groundTelescopeLevels, remoteState.player?.groundTelescopeLevels))
  merged.player.dismissedHubPrompts = maxMergeRecord(current.player.dismissedHubPrompts, remoteState.player?.dismissedHubPrompts)
  merged.player.skyMap = mergeSkyMaps(current.player.skyMap, remoteState.player?.skyMap)
  merged.player.researchFragments = Math.max(current.player.researchFragments ?? 0, remoteState.player?.researchFragments ?? 0)
  merged.player.researchUniversalFragments = Math.max(current.player.researchUniversalFragments ?? 0, remoteState.player?.researchUniversalFragments ?? 0)
  merged.player.researchPurchases = maxMergeRecord(current.player.researchPurchases, remoteState.player?.researchPurchases)
  merged.player.researchPermanentBonuses = maxMergeRecord(current.player.researchPermanentBonuses, remoteState.player?.researchPermanentBonuses)
  merged.player.communityBonus = [current.player.communityBonus, remoteState.player?.communityBonus]
    .filter((b): b is NonNullable<typeof b> => !!b).sort((a, b) => b.until - a.until)[0]
  merged.player.researchCosmetics = [...new Set([...(current.player.researchCosmetics ?? []), ...(remoteState.player?.researchCosmetics ?? [])])]
  merged.player.badges = mergeBadges(current.player.badges, remoteState.player?.badges)
  merged.player.orionidsFinds = mergeOrionidsFinds(current.player.orionidsFinds, remoteState.player?.orionidsFinds)
  merged.player.meteoriteMastery = Math.max(current.player.meteoriteMastery ?? 0, remoteState.player?.meteoriteMastery ?? 0)
  merged.player.orionidsFragments = mergeFragments(current.player.orionidsFragments, remoteState.player?.orionidsFragments)
  merged.player.showerFragments = mergeShowerLedgers(current.player.showerFragments, remoteState.player?.showerFragments)
  merged.player.orionidsSkyEffect = current.player.orionidsSkyEffect ?? remoteState.player?.orionidsSkyEffect
  merged.player.probeObservations = mergeProbeObservations(current.player.probeObservations, remoteState.player?.probeObservations)
  // A completed personal scan must not be re-locked by an older cloud save.
  merged.player.chartedBodies = { ...remoteState.player?.chartedBodies, ...current.player.chartedBodies }
  merged.player.scanCancelledAt = Math.max(current.player.scanCancelledAt ?? 0, remoteState.player?.scanCancelledAt ?? 0)
  const localScan = current.player.activeScan
  const remoteScan = remoteState.player?.activeScan
  const scans = [localScan, remoteScan].filter((scan): scan is NonNullable<Player['activeScan']> => !!scan && scan.startedAt > (merged.player.scanCancelledAt ?? 0) && !merged.player.chartedBodies?.[scan.targetId])
  scans.sort((a, b) => b.startedAt - a.startedAt || (b.readings ?? 0) - (a.readings ?? 0))
  merged.player.activeScan = scans[0] ?? null
  merged.player.probes = mergeProbes(current.player.probes, remoteState.player?.probes)
  merged.player.clientSales = mergeClientSales(current.player.clientSales, remoteState.player?.clientSales)
  merged.player.agencyCommunity = mergeAgencyCommunity(current.player.agencyCommunity, remoteState.player?.agencyCommunity)
  merged.player.agencyLaunches = mergeAgencyLaunches(current.player.agencyLaunches, remoteState.player?.agencyLaunches)
  merged.player.transitSatelliteLaunchedAt ??= fleetLaunchTimes(merged.player, 'space-telescope')[0]
  merged.player.saturnImagerLaunchedAt ??= fleetLaunchTimes(merged.player, 'saturn-satellite')[0]
  if (merged.player.transitSatelliteLaunchedAt) merged.player.deepSpaceTelescopeBuilt = true
  merged.player.craftServicedAt = mergeCraftServicedAt(current.player.craftServicedAt, remoteState.player?.craftServicedAt)
  merged.player.spaceStorms = mergeStormDays(current.player.spaceStorms, remoteState.player?.spaceStorms)
  merged.player.showerChains = mergeShowerChains(current.player.showerChains, remoteState.player?.showerChains)
  merged.player.orionidsEventStage = Math.max(current.player.orionidsEventStage ?? 0, remoteState.player?.orionidsEventStage ?? 0) as 0 | 1 | 2 | 3
  merged.player.orionidsLookedUpAt = earliestStamp(current.player.orionidsLookedUpAt, remoteState.player?.orionidsLookedUpAt) ?? null
  merged.player.orionidsNightCatches = mergeNightCatches(current.player.orionidsNightCatches, remoteState.player?.orionidsNightCatches)
  merged.player.fireball2026CaughtAt = earliestStamp(current.player.fireball2026CaughtAt, remoteState.player?.fireball2026CaughtAt) ?? null
  merged.player.fireballSpotter = {
    readAt: earliestStamp(current.player.fireballSpotter?.readAt, remoteState.player?.fireballSpotter?.readAt) ?? null,
    passedAt: earliestStamp(current.player.fireballSpotter?.passedAt, remoteState.player?.fireballSpotter?.passedAt) ?? null,
  }
  // A finished training try never un-finishes: the flight plan comes from whichever
  // side won above, so union the completed flags or a stale save re-offers "Tap the tower".
  const localPlan = current.player.flightPlan
  const remotePlan = remoteState.player?.flightPlan
  if (localPlan || remotePlan) {
    merged.player.flightPlan = {
      ...(merged.player.flightPlan ?? EMPTY_FLIGHT_PLAN),
      completed: { ...(remotePlan?.completed ?? {}), ...(localPlan?.completed ?? {}), ...(merged.player.flightPlan?.completed ?? {}) },
    }
  }
  for (const field of INSTRUMENT_LAUNCH_FIELDS) {
    merged.player[field] = earliestStamp(current.player[field], remoteState.player?.[field])
  }
  merged.player.deepSpaceTelescopeBuilt = !!(current.player.deepSpaceTelescopeBuilt || remoteState.player?.deepSpaceTelescopeBuilt)
  // Wear is this device's running count; a service resets it, so a stale remote value must not bring it back.
  merged.player.padLaunches = current.player.padLaunches ?? 0
  // Paused missions are independent runs, not a last-write-wins preference.
  // Keep the union so a device that launched another vehicle cannot erase a
  // run parked on the other device between syncs.
  const pausedMissionRuns = [
    ...(current.player.pausedMissionRuns ?? []),
    ...(remoteState.player?.pausedMissionRuns ?? []),
  ]
  merged.player.pausedMissionRuns = Array.from(
    new Map(pausedMissionRuns.map(run => [run.key, run])).values(),
  )
  // Scrubbed runs are a union too: a scrub on either device is final. normalizeAndRepair below
  // drops any run on the list, including the one a stale remote save still carries.
  merged.player.scrubbedRuns = Array.from(new Set([
    ...(current.player.scrubbedRuns ?? []),
    ...(remoteState.player?.scrubbedRuns ?? []),
  ])).slice(-50)

  // A run is resumable state, not onboarding progress. If the current device
  // has no active run but PocketBase does, keep the remote run and its route
  // context even when both saves are at the same mission count. This prevents
  // a stale local hub save from erasing the player's in-flight mission on
  // reload/login. The remote run's phase is data, not a navigation command:
  // an explicit local /game/hub or Back navigation must remain usable while
  // that run continues in the background.
  const remoteActiveMission = remoteState.player?.activeMission
  const remoteStageIsOlder = typeof remoteState.player?.missionsDone === 'number'
    && remoteState.player.missionsDone < current.player.missionsDone
  const remoteStageIsAhead = typeof remoteState.player?.missionsDone === 'number'
    && remoteState.player.missionsDone > current.player.missionsDone
  const remoteRunIsParked = !!remoteState.player?.missionRunId && (current.player.pausedMissionRuns ?? []).some(run => run.missionRunId === remoteState.player?.missionRunId)
  if (!current.player.activeMission && remoteActiveMission && !remoteStageIsOlder && !remoteRunIsParked) {
    merged.player.activeMission = remoteActiveMission
    merged.player.missionRunId = remoteState.player?.missionRunId
    merged.player.missionStartedAt = remoteState.player?.missionStartedAt
    merged.player.missionPhase = remoteState.player?.missionPhase
    merged.player.arrivalAt = remoteState.player?.arrivalAt
    merged.player.transitStartedAt = remoteState.player?.transitStartedAt
    merged.player.deliveryUnloadStartedAt = remoteState.player?.deliveryUnloadStartedAt
    merged.player.headingToDelivery = remoteState.player?.headingToDelivery
    merged.player.returningToEarth = remoteState.player?.returningToEarth
    merged.player.debriefPending = remoteState.player?.debriefPending
    if (remoteState.missionId) merged.missionId = remoteState.missionId
    if (remoteState.targetId) merged.targetId = remoteState.targetId
    merged.deliveryTargetId = remoteState.deliveryTargetId
    merged.lastCargo = remoteState.lastCargo ?? null
    merged.deliveredCargo = remoteState.deliveredCargo ?? null
  }
  // Active-run fields are resumability state, so an equal-stage or stale
  // remote row must not erase a run that was just launched locally. A newer
  // remote onboarding stage is the one safe signal that the run completed on
  // another device; let that completion win instead.
  if (current.player.activeMission && !remoteStageIsAhead) {
    merged.player = {
      ...merged.player,
      activeMission: current.player.activeMission,
      missionRunId: current.player.missionRunId,
      missionStartedAt: current.player.missionStartedAt,
      missionPhase: current.player.missionPhase,
      arrivalAt: current.player.arrivalAt,
      transitStartedAt: current.player.transitStartedAt,
      deliveryUnloadStartedAt: current.player.deliveryUnloadStartedAt,
      headingToDelivery: current.player.headingToDelivery,
      returningToEarth: current.player.returningToEarth,
      debriefPending: current.player.debriefPending,
      miningCargoInProgress: current.player.miningCargoInProgress,
      miningLaserCharges: current.player.miningLaserCharges,
      landingStartedAt: current.player.landingStartedAt,
      landingReturnStartedAt: current.player.landingReturnStartedAt,
      pendingLaunch: false,
      pendingRocketId: undefined,
    }
    merged.missionId = current.missionId
    merged.targetId = current.targetId
    merged.deliveryTargetId = current.deliveryTargetId
    merged.lastCargo = current.lastCargo
    merged.deliveredCargo = current.deliveredCargo
  }

  if ((current.player.completedMissions?.length ?? 0) > 0 || (remoteState.player?.completedMissions?.length ?? 0) > 0) {
    merged.player.completedMissions = mergeCompletedMissions(
      current.player.completedMissions,
      remoteState.player?.completedMissions,
    )
  }

  // An acknowledged field return wins over a queued save from before transfer.
  // Preserve explicit Base navigation while keeping the run resumable at ascent.
  const returned = remoteState.player?.solarCargoReturn
  if (returned && returned.runId === current.player.missionRunId && returned.runId === remoteState.player?.missionRunId) {
    merged.player.solarCargoReturn = returned
    if (current.player.missionPhase === 'mining' || (current.player.missionPhase === 'landing' && current.player.landingReturnStartedAt == null)) {
      merged.player.miningCargoInProgress = returned.cargo
      merged.player.missionPhase = 'landing'
      merged.player.landingReturnStartedAt = returned.startedAt
      merged.player.landingStartedAt = undefined
      if (current.screen === 'mining' || current.screen === 'landing') merged.screen = 'landing'
    }
  }

  // SSL-559: additive progress (francs, XP, missions done, stash, refined goods) from the CRDT ledger,
  // so two devices that played offline at the same time both count and nothing is double counted.
  const withLedger = applyMergedLedger(merged, current, { player: (remoteState.player ?? {}) as Record<string, unknown>, syncLedger: (remoteState as Partial<GameState>).syncLedger }, new Set(Object.keys(merged.player.roverDispatchJobs ?? {})))
  return normalizeAndRepair(withLedger)
}

/** Completions are append-only. A stale remote save must not forget a collected run. */
function mergeCompletedMissions(
  local: CompletedMissionRecord[] | undefined,
  remote: CompletedMissionRecord[] | undefined,
): CompletedMissionRecord[] {
  const byKey = new Map<string, CompletedMissionRecord>()
  for (const record of [...(local ?? []), ...(remote ?? [])]) {
    const key = record.runId ?? `${record.id}:${record.completedAt}`
    const prev = byKey.get(key)
    if (!prev || record.completedAt >= prev.completedAt) byKey.set(key, record)
  }
  return Array.from(byKey.values()).sort((a, b) => a.completedAt - b.completedAt).slice(-100)
}

export function loadState(storageKey: string): GameState {
  if (typeof window === 'undefined') return DEFAULT_STATE
  try {
    const raw = localStorage.getItem(storageKey)
    // A brand-new player still goes through migrations so the starting
    // astronaut, drone, and rover exist before the first playable screen.
    if (!raw) return normalizeAndRepair(DEFAULT_STATE)
    return normalizeAndRepair(JSON.parse(raw) as PartialSave)
  } catch {
    return DEFAULT_STATE
  }
}
