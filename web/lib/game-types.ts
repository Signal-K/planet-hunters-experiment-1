// Landnam game — shared type definitions
// Extracted from game-context.tsx so they can be imported without pulling in React context.

import type { RocketConfig, Mission, Target, TessClassification, TessVerdict, TransitRange, AsteroidClassification, AsteroidVerdict, SaturnClassification, SaturnVerdict, MoonSurveyChart } from '@/lib/data'
import type { EarthBiomeId } from '@/lib/scene/base-world'
import type { RoverTerrainClass } from '@/lib/data/rover-scouting'
import type { SceneScope } from './scene-scope'
import type { ClientBuildCompletionEvent, DailyEconomySnapshot } from './systems/DailyEconomySystem'
import type { FlightPlanProgress } from './systems/FlightPlanSystem'
import type { FlightPlanEvent, TrainingTryId } from './systems/FlightPlanSystem'
import type { PlanetHunterSubmitResult } from '@/lib/planet-hunters'

/** SSL-751: the Homecoming split, as the debrief ledger reads it. The silo share is already settled. */
export interface HomeSettlement {
  /** Francs the client pays (0 when the client share does not fill the contract). */
  payout: number
  affinity: number
  /** Client units the debrief ledger takes out of the stash. */
  consumed: Record<string, number>
  siloed: Record<string, number>
  sold?: Record<string, number>
  marketPayout?: number
  /** Units that fit neither the contract nor the silo. They stay behind. */
  left: Record<string, number>
}

export interface DailyClientPool {
  date: string        // 'YYYY-MM-DD'
  missions: Mission[]
  acceptedId: string | null
  completedIds: string[]
}

export interface CompletedMissionRecord {
  id: string
  title: string
  targetId?: string
  clientName?: string
  targetName?: string
  completedAt: number
  runId?: string
  kind?: 'client' | 'program' | 'transit'
  failed?: true
  /** Research XP credited by this completion, including a zero reward receipt. */
  researchXpAwarded?: number
}

/**
 * A paused mission keeps its own operational context while another vehicle is
 * prepared or flown. Global economy/progression stays on `Player`; only the
 * data required to resume this specific run lives here.
 */
/**
 * The run in flight. `mission` and `target` are a copy taken at launch, so a reload or Resume can still open the
 * flight when the live catalog (PocketBase rows, the daily pool) has rotated the contract away or not loaded yet.
 */
export interface ActiveMissionRun {
  id: string
  label: string
  mission?: Mission
  target?: Target
}

export interface MissionRunSnapshot {
  key: string
  activeMission: ActiveMissionRun
  missionId: string
  targetId: string
  deliveryTargetId?: string | null
  rocket: RocketConfig
  lastCargo: Record<string, number> | null
  deliveredCargo?: Record<string, number> | null
  missionRunId?: string
  missionStartedAt?: number | null
  missionPhase?: MissionPhase
  /** Durable field return; shared with the atomic server transfer. */
  solarCargoReturn?: { runId: string; site: string; cargo: Record<string, number>; startedAt: number }
  miningCargoInProgress?: Record<string, number>
  miningLaserCharges?: number
  deliveryUnloadStartedAt?: number
  landingStartedAt?: number
  landingReturnStartedAt?: number
  arrivalAt?: number | null
  transitStartedAt?: number | null
  missionRocketSource?: 'company' | 'fabricated'
  debriefPending?: boolean
  cargoSettledOffworld?: boolean
  returningToEarth?: boolean
  headingToDelivery?: boolean
  homeDeliveryPending?: boolean
  homeSettlement?: HomeSettlement
  shipDestroyed?: boolean
  /** The assembled vehicle this paused run launched with. */
  activeVehicle?: import('@/lib/launchpad/vehicle').AssembledVehicle
}


export type Screen =
  | 'hub'
  | 'surface-silo'
  | 'missions'
  | 'targets'
  | 'fab'
  | 'flight'
  | 'landing'
  | 'mining'
  | 'delivery'
  | 'debrief'
  | 'hangar'
  | 'rocket-buy'
  | 'launchpad'
  | 'mission-history'
  | 'tess-discovery'

// Screens that render a physical place in the game world (or a step in a
// mission run through one) get the full, edge-to-edge viewport on desktop —
// they are locations, not menus, and boxing them in the device-card chrome
// reads as a modal sitting over the game rather than the game itself.
// Screens NOT in this set ('build', 'missions', 'targets', 'fab',
// 'rocket-buy', 'debrief') are menus/UI concepts and keep
// the boxed card treatment. The Exchange is a cargo dock, so it is a place.
// Debrief in particular is a mission-results
// summary/paperwork screen, not a place — it was wrongly added here in
// KES-261 and got full-screen treatment it never should have (KES-265).
// See `.portrait-canvas--full-page` in globals.css.
export const LOCATION_SCREENS: ReadonlySet<Screen> = new Set<Screen>([
  'hub',
  'surface-silo',
  'launchpad',
  'flight',
  'landing',
  'mining',
  'delivery',
  'hangar',
  // Mission Log is a tray over the still-mounted Base (SSL-347), so the Base
  // must keep its full-viewport frame while the tray is open.
  'mission-history',
  'tess-discovery',
])

export type MissionPhase = 'transit' | 'landing' | 'mining' | 'delivery' | 'scanning' | 'debrief'

export interface ResourceFocus {
  label: string
  minerals: Record<string, number>
}

/** Privacy-preserving sky-event location: no longitude or precise coordinates. */
export interface PlayerLocation {
  city?: string
  latitude: number
  timeZone: string
}

export interface OutpostRecord {
  targetId: string
  zone: import('@/lib/data/mission-zone').MissionZone
  builtAt: number
}
/** A rover stationed at a built outpost that mines a steady supply of ore. */
export interface MiningSettlement {
  siteId: string
  targetId: string
  zone: import('@/lib/data/mission-zone').MissionZone
  roverId: string
  establishedAt: number
  lastCycleAt: number
  cycles: number
  /** Raw ore mined each cycle; auto-converted to building supplies until refineries arrive. */
  rawOutput: Record<string, number>
}

export interface Player {
  /** Set only after the TakeOn habitat is confirmed in the authenticated voxel field. */
  firstOutpostPlacedAt?: number
  /** Built outposts keyed by solar field id (`solar:<body>:<zone>`). */
  outposts?: Record<string, OutpostRecord>
  /** Rovers stationed at outposts as mining settlements, keyed by the same site id. */
  miningSettlements?: Record<string, MiningSettlement>
  idleClientSites?: import('./systems/IdleClientMining').IdleSites
  /** Launch of the dedicated planetary survey satellite, independent of science telescopes. */
  planetScanSatelliteLaunchedAt?: number | null
  skyEventLocation?: PlayerLocation | null
  francs: number
  activeMission: ActiveMissionRun | null
  /** Paused operational contexts. There is intentionally no artificial cap. */
  pausedMissionRuns?: MissionRunSnapshot[]
  /** Keys of runs the player scrubbed. A server copy of the same run must not bring it back. */
  scrubbedRuns?: string[]
  // PocketBase mission_runs record for the current run. Kept in the save so a
  // refresh/resume continues updating the same server-side lifecycle record.
  missionRunId?: string
  missionPhase?: MissionPhase
  // Ore collected so far during an in-progress mining run, preserved across a
  // "Back to hub" pause so resuming the mission doesn't silently discard
  // already-collected cargo (that cargo only lived in MiningScreen's local
  // state before this, and was lost on remount). Cleared once the mission
  // completes or is abandoned.
  /** Durable field return; shared with the atomic server transfer. */
  solarCargoReturn?: { runId: string; site: string; cargo: Record<string, number>; startedAt: number }
  miningCargoInProgress?: Record<string, number>
  // Laser charges left in the paused mining run (SSL-512). Without it, leaving
  // and resuming refilled the magazine, a free recharge.
  miningLaserCharges?: number
  // Legacy KES-110 observation field retained for save migration. The live
  // rover field now exposes deposits through the TakeOn scene itself.
  roverTerrainClassifications?: Record<string, RoverTerrainClass>
  // Wall-clock start of the cargo-transfer operation at a two-leg mission's
  // delivery target. The unload scene derives progress from this epoch so
  // remounts, hidden tabs, and Back-to-hub pauses cannot restart it.
  deliveryUnloadStartedAt?: number
  // Wall-clock start of the lander detach/descend sequence on arrival, and of
  // the ascend/redock sequence after mining completes. Same "derive progress
  // from a persisted epoch" pattern as deliveryUnloadStartedAt.
  landingStartedAt?: number
  landingReturnStartedAt?: number
  // True once the player has completed at least one lander redock. Gates
  // Surface Ops alongside explorationUnlocked — see "Surface Ops gated on landing
  // research and lander module" (STS-640).
  hasLanded?: boolean
  missionCount: number
  pendingLaunch: boolean
  /** Prepared single-use vehicles. A vehicle stays assigned to its mission
   * until it is explicitly moved or consumed at launch. */
  stagedRockets?: StagedRocket[]
  /** The one assembled vehicle the active run launched with, kept across flight, landing and debrief. */
  activeVehicle?: import('@/lib/launchpad/vehicle').AssembledVehicle
  /** The prepared vehicle currently being inspected in mission setup. */
  selectedStagedRocketId?: string
  /** The ore and amount chosen for the free mining run (applied to the authored run in game-context). */
  missionPlans?: Record<string, import('@/lib/mission-planner').MissionPlan>
  deliveryReceipts?: Record<string, import('@/lib/mission-planner').DeliveryReceipt>
  freeRunGoal?: import('@/lib/freeRunGoal').FreeRunGoal
  /** A single-use vehicle exists before launch; it can be reassigned while staged. */
  pendingRocketId?: string
  /** Physical position of the staged vehicle. New vehicles begin in the Hangar. */
  pendingRocketLocation?: 'hangar' | 'launchpad'
  /** How the pending/active single-use vehicle entered the Hangar. */
  pendingRocketSource?: 'company' | 'fabricated'
  /** Lifetime company purchases per rocket model id (SSL-313 copy gate). */
  rocketPurchaseCounts?: Record<string, number>
  missionRocketSource?: 'company' | 'fabricated'
  placed: string[]
  placementPlots: Record<string, number>
  /** SSL-802: owned a ground telescope before telescopes had to be placed to observe; that one observes from the tray. */
  groundTelescopeGrandfathered?: boolean
  /** Ground telescope levels 1–3, independently upgraded with stored iron. */
  groundTelescopeLevels?: Record<string, number>
  controlBuilt: boolean
  missionsDone: number
  explorationUnlocked: boolean
  /** Durable three-try onboarding state, persisted and synced with the save. */
  flightPlan?: FlightPlanProgress
  /** Materials currently being gathered for a player-selected construction. */
  resourceFocus?: ResourceFocus
  debriefPending?: boolean
  /** Back on the Earth pad with cargo still to settle on the delivery sheet (SSL-553). */
  homeDeliveryPending?: boolean
  /**
   * SSL-751: what the delivery sheet settled, held for the debrief. Confirming the sheet used to close the run
   * at once, so the contract went to the log without its debrief. The debrief shows this and closes the run.
   */
  homeSettlement?: HomeSettlement
  /** The haul was settled into an off-world silo or sold before Earth return. */
  cargoSettledOffworld?: boolean
  /** Earth-side keep/sell choice made at the pre-mining storage gate (KES-283),
   *  before the haul exists. Debrief's store-vs-sell panel seeds its default
   *  from this so the pre-mining choice reads as a confirmation, not a second
   *  ask from scratch. */
  returningToEarth?: boolean
  shipDestroyed?: boolean
  // True while in transit toward a two-leg mission's deliveryTargetId, after
  // mining/pickup at the primary target and before the Earth-return leg.
  headingToDelivery?: boolean
  stash?: Record<string, number>
  /** Locally fabricated components, one of each required before Hangar assembly. */
  fabricatedRocketParts?: Record<string, number>
  // Units-sold-equivalent on the open market per mineral, decayed over real
  // time (see EconomySystem.decayedUnitsSold) — drives the supply/demand
  // price dip in EconomySystem's open-market sell price. Paired with
  // marketSupplyUpdatedAt so the dip recovers between sessions instead of
  // capping out permanently once enough of a mineral has ever been sold.
  marketSupply?: Record<string, number>
  marketSupplyUpdatedAt?: Record<string, number>
  /** Last published shared AEST price and client-demand snapshot. */
  dailyEconomySnapshot?: DailyEconomySnapshot
  /** Immutable evidence that a player-built client structure completed. */
  clientBuildEvents?: ClientBuildCompletionEvent[]
  clientMissions: Record<string, number>
  completedMissions?: CompletedMissionRecord[]
  /** Confirmed standalone lander touchdowns, keyed by destination body. */
  landedSites?: Record<string, { landedAt: number; zone: import('@/lib/data/mission-zone').MissionZone }>
  /** One persisted first-slice rover dispatch at a time; returns into Earth stash. */
  roverDispatchJobs?: Record<string, {
    id: string; targetId: string; zone: import('@/lib/data/mission-zone').MissionZone
    roverId: string; startedAt: number; dueAt: number; cargo: Record<string, number>
    status: 'active' | 'returned'
  }>
  clientStreaks?: Record<string, number>
  clientCooldowns: Record<string, number>
  researchAnnotations: number
  /** Raw ore stored at operational player-owned off-world silos, by target. */
  remoteStorage?: Record<string, Record<string, number>>
  /** Launches since the pad was last serviced (SSL-693). Absent means 0. */
  padLaunches?: number
  /** Earth Base landscape. Missing saves read as mountains. */
  agencyAccent?: import('@/lib/launchpad/workshop').AgencyAccent
  locationColourMissions?: Record<string, number>
  earthBiomeChosenAt?: number
  earthBiome?: EarthBiomeId
  /** Set after an existing player uses their one-time base relocation. */
  earthBiomeMoveUsed?: boolean
  lastClient?: string
  /** Mirrors treasury.loans[...].outstandingFrancs for this player; treasury is authoritative. */
  loanDebt: number
  loanOffered: boolean
  arrivalAt?: number | null
  // Wall-clock departure for the current transit leg. Keeping this alongside
  // arrivalAt lets the transit animation resume at the correct visual time
  // after a tab switch or screen remount.
  transitStartedAt?: number | null
  /** Launch time of the active run. Event badges are graded at this time as well as at completion. */
  missionStartedAt?: number | null
  /** SSL-781: receipt synced with the imported ledger credits. */
  legacyProgressImported?: boolean
  /** SSL-889: capabilities the Base earned, kept as agency unlocks. Only grows; see lib/agency/construction-translation.ts. */
  agencyUnlocks?: string[]
  /** SSL-892: upgrade level (1-3) of each level-bearing agency capability, recorded from the Base so its benefits outlive the buildings. Only grows. */
  agencyLevels?: Partial<Record<'launch' | 'ore-storage' | 'refining' | 'exchange' | 'rocket-discounts' | 'data-hub', number>>
  legacyDiscoveredBodies?: Record<string, import('./legacy-progress').LegacyBody>
  seen_planets?: string[]
  roverDeployments?: Array<{
    roverId: string
    targetId: string
    clientId: string
    timestamp: number
  }>
  clientTerritories?: Record<string, string[]>
  dailyClientPool?: DailyClientPool
  /** Extra ore capacity carried over from the retired underground vaults (see save-migrations). */
  storageBonus?: number
  /** Save migrations already applied, so each pays out once. */
  saveMigrations?: string[]
  // Purchased/earned integer levels, not XP tracks (STS-606 decision): each
  // is set/incremented directly by a build or mission event (EconomySystem,
  // useGameLoop), never accumulated as XP against a curve. Do not route these
  // through XPSystem or describe them as "progression" in UI copy — if they
  // ever need fractional progress or a real curve, that's a new decision, not
  // an assumed migration.
  transitSatelliteLevel?: number
  transitSatelliteLaunchedAt?: number | null
  // Space Telescope: a separately launched orbital instrument which
  // gates the asteroid-discovery (NEOCP) instrument feed.
  deepSpaceTelescopeBuilt?: boolean
  deepSpaceTelescopeLevel?: number
  deepSpaceTelescopeLaunchedAt?: number | null
  // Retained only to read historic survey saves; new launches use
  // deepSpaceTelescopeLaunchedAt.
  deepSpaceTelescopeMissionCompletedAt?: number | null
  tessClassifications?: Record<string, TessClassification>
  // One-shot late-game narrative beat after a high-level TESS confirmation.
  artifactNarrativeSeenAt?: number | null
  // Space Telescope's asteroid-discovery (NEOCP) classifications
  // (STS-622) — same shape/role as tessClassifications above, keyed by
  // asteroid_candidates record id, but a separate map since it's a
  // genuinely second instrument, not a variant of the transit feed.
  asteroidClassifications?: Record<string, AsteroidClassification>
  // Saturn imager (SSL-492): a third launched instrument. It has no hub
  // building or level; launching it opens the Cassini storm-cloud feed.
  saturnImagerLaunchedAt?: number | null
  /** SSL-852: when each orbiting craft was last put right by a servicing mission (lib/agency/condition.ts). */
  craftServicedAt?: Partial<Record<'space-telescope' | 'saturn-satellite', number>>
  /** SSL-852: geomagnetic storm days seen in NOAA's K-index feed, UTC day → highest Kp (5 and above only). */
  spaceStorms?: Record<string, number>
  saturnClassifications?: Record<string, SaturnClassification>
  /** SSL-714: Radio Meteor Zoo spectrograms this player boxed, keyed by Panoptes subject id. Kept on Landnam's side only. */
  radioMeteorClassifications?: Record<string, import('@/lib/radio-meteors').RadioMeteorClassification>
  /** The unanswered Cassini frame must survive a reload until all nine panes
   * are classified; it is intentionally separate from the digest cadence. */
  saturnActiveFrameId?: string | null
  moonSurveyCharts?: Record<string, MoonSurveyChart>
  // Sky event badges (SSL-491), keyed by event id. Gold/silver by date played.
  badges?: Record<string, import('@/lib/data/sky-events').PlayerBadge>
  /** Planets found or classified during Orionids. Keyed by subject id. Synced in game_states. */
  orionidsFinds?: Record<string, import('@/lib/orionids/finds').OrionidsFind>
  /** Shared meteorite mastery. Redeem stores the fragment count; deeper levels can follow. */
  meteoriteMastery?: number
  /** Fragments caught during the shower, and how many were redeemed for research. Synced in game_states. */
  orionidsFragments?: { caught: number; redeemed: number } | null
  /** Orionids event chain: 0 capture, 1 surface observation available, 2 complete. */
  /** SSL-714: 0 → shower run → 1 → rover observation → 2 → radio confirmation on ORI-1 → 3 (badge). */
  orionidsEventStage?: 0 | 1 | 2 | 3
  /** Ledger `caught` count when the shower run was accepted. The run's order counts catches past it (SSL-651). */
  orionidsRunBaseline?: number | null
  /** SSL-772: confirmed field-camera impacts, merged by observation id. */
  probeObservations?: Record<string, import('@/lib/probes/field-probe').ProbeObservation>
  /** SSL-773: survey probes left in orbit, keyed by body id, with the surface readings logged from each. */
  probes?: Record<string, import('@/lib/probes/survey-probe').ProbeRecord>
  /** SSL-831: where the player is in each later shower's mission chain (Leonids), keyed by shower id. `at` is when that stage was reached. */
  showerChains?: Record<string, { stage: number; at: number }>
  /** SSL-734: units sold straight to each client today (affinity level 3+), by UTC day. */
  clientSales?: Record<string, { day: string; units: number }>
  /** SSL-658: fragment ledgers for the other showers, keyed by shower id. Orionids keep orionidsFragments. */
  showerFragments?: Record<string, { caught: number; redeemed: number }>
  /** SSL-658: each non-Orionid shower's `caught` count when its run was accepted. */
  showerRunBaselines?: Record<string, number>
  /** Cosmetic: the Orionids shower falls in the base sky. Off unless the player turns it on, and only offered once earned. */
  orionidsSkyEffect?: boolean
  /** Unix ms when the Atlas looked-up check-in was granted. */
  orionidsLookedUpAt?: number | null
  /** Unix ms when this player caught the 22 Oct 02:00 fireball fragment. */
  fireball2026CaughtAt?: number | null
  /** Fireballs in the Sky reading plus the check. Both are required for the badge. */
  fireballSpotter?: { readAt: number | null; passedAt: number | null } | null
  /** Older per-night catch count. New progress uses orionidsFragments. */
  orionidsNightCatches?: { night: string; count: number } | null
  // Player's satellite-pointing choice for the *next* daily downlink,
  // picked from the PixiGalaxyStarMap after classifying today's candidate.
  // Consumed (cleared) once that candidate becomes today's daily pick.
  satelliteTargetId?: string | null
  // True when a global "5 players confirmed a planet" event happened that
  // this player hasn't acted on yet — lets them re-pick their satellite
  // target immediately instead of waiting for the normal daily cycle. See
  // ~/Navigation/workspace/decisions/citizen-science-consensus-cross-post-and-immediate-repick.md
  pendingRepick?: boolean
  // Last confirmed_at value (from GET /api/ss/subjects/last-confirmed) this
  // player has already been notified about, so the poller doesn't re-fire
  // the same event every check.
  lastSeenConfirmedAt?: string | null
  /**
   * Last UTC digest date notified per owned instrument. Persisting this keeps
   * the daily downlink from re-notifying after reloads or React remounts.
   */
  agencyCommunity?: import('@/lib/agency/community').AgencyCommunity
  agencyLaunches?: Record<string, import('@/lib/agency/fleet').AgencyLaunch>
  agencyDonations?: Partial<Record<import('@/lib/agency/fleet').OrbitalCraft, boolean>>
  instrumentDigestNotifiedOn?: Record<string, string>
  /** UTC day -> research tasks done that day (SSL-663). Drives the stamp calendar. */
  researchStampProjects?: Record<string, Partial<Record<import('@/lib/research/stamps').StampKind, string>>>
  researchFirstStamps?: Record<string, { kind: import('@/lib/research/stamps').StampKind; at: number }>
  researchPassportWeeks?: Record<string, import('@/lib/research/passport').PassportWeek>
  /** Community Research V1 receipts: one dated record per completion, keyed by receipt id. */
  researchRecords?: Record<string, import('@/lib/research/weekly').ResearchRecord>
  researchStamps?: Record<string, ('classification' | 'survey' | 'discovery-mission' | 'event' | 'exchange-sale' | 'contract-run' | 'price-alert' | 'gift' | 'review' | 'probe-observation' | 'launch')[]>
  /** Community research path locked for one UTC week (SSL-694). Resets when the week changes. */
  /** Where each launched telescope was pointed this week (the sky asks again every Monday). */
  telescopeAim?: Partial<Record<'transit' | 'deep-space' | 'saturn', { week: string; aim?: { ra: number; dec: number }; sector?: string }>>
  researchPath?: { week: string; path: 'explorer' | 'trader' | 'agency'; claimedSteps?: number[]; pointing?: 'transit' | 'deep-space' | 'saturn'; aim?: { ra: number; dec: number } }
  /** Sky fields the player's telescopes have mapped, by field id (SSL-788). */
  skyMap?: Record<string, { week: string; instrument: 'transit' | 'deep-space' | 'saturn' }>
  /** Permanent regular fragments earned from completed weekly research paths. */
  researchFragments?: number
  /** Universal fragments converted from regular research fragments. */
  researchUniversalFragments?: number
  /** Permanent research marketplace purchase count by item id. */
  researchPurchases?: Record<string, number>
  /** Permanent research marketplace cosmetics owned by item id. */
  researchCosmetics?: string[]
  /** Permanent research marketplace bonus count by item id. */
  researchPermanentBonuses?: Record<string, number>
  /** SSL-685: the monthly community goal reward the server reported, kept until `until` (epoch ms, end of that UTC month). */
  communityBonus?: { month: string; salePct: number; fuelPct: number; until: number }
  /** Last seen value for optional Hub prompts; a higher live value shows the card again. */
  dismissedHubPrompts?: Record<string, number>
  discoveredExoplanetTargets?: Record<string, Target>
  // SSL-316 sandbox: structures the player has paid for on each takeon field,
  // keyed by Landnam target id. The takeon save owns placement; this record
  // owns the economics (what was charged, which beacon staked which claim)
  // and feeds site refinery/factory processing.
  /** SSL-512 survey scan in progress: an owned telescope pointed at a body. */
  activeScan?: { targetId: string; startedAt: number; readings?: number; lastReadingAt?: number; /** Dish bearing in degrees, 0-360. The player aims the satellite; absent on older saves. */ aim?: number } | null
  /** Stops an expired target scan being restored by an older queued save. */
  scanCancelledAt?: number
  /** A finished scan the player is asked to confirm by hand in an instrument, for bonus research XP and a fragment (SSL-803). */
  scanFollowUp?: { targetId: string; project: 'tess' | 'asteroid' | 'saturn'; at: number } | null
  /** SSL-512 bodies charted by a survey scan, with the research XP each paid. */
  chartedBodies?: Record<string, { chartedAt: number; researchXpAwarded: number }>
  clientStructures?: import('@/lib/data').ClientStructureRecord[]
  researchXP?: number
  unlockedBlueprints?: string[]
  // Persisted ship-customiser loadout for the player's owned Explorer (sr1) —
  // part id installed per room slot. Confirmed builds deduct real francs and
  // survive across sessions instead of resetting to a fresh 3B mock budget.
  rocketLivery?: import('@/lib/launchpad/workshop').RocketLivery
  researchRocketParts?: string[]
  shipCustomizerParts?: Partial<Record<import('@/lib/data').ShipRoomKind, string>>
  // Landing research: unlocks the Lander Module ship room. Not a crew/academy
  // mechanic — kept separate from academyResearched's prerequisite chain.
  landingResearched?: boolean
}

export interface StagedRocket {
  id: string
  rocketId: string
  rocket: RocketConfig
  location: 'hangar' | 'launchpad'
  source: 'company' | 'fabricated'
  missionId: string
  targetId: string
  deliveryTargetId?: string | null
  /** The fitted payload this hull was staged for, so the flight and landing carry it. */
  payload?: import('@/lib/data').MissionPayload | null
  /** The fitted loadout pinned when this vehicle rolled onto the pad. Later Workshop edits do not change it. */
  loadout?: import('@/lib/launchpad/rocketBuilder').BuilderLoadout
  /** Where the stack is in its flight; new vehicles start as a full stack. */
  stage?: import('@/lib/launchpad/vehicle').VehicleStage
}

export interface GameState {
  screen: Screen
  player: Player
  missionId: string | null
  targetId: string | null
  /** Explicit body context for a mission-board view; Earth Base is the default. */
  // Older saved states and test fixtures predate scene-scoped mission views;
  // normalizeAndRepair() supplies Earth Base when this is absent.
  missionBoardScope?: SceneScope
  // Set for two-leg "mine then deliver" missions — the second-leg
  // destination, distinct from targetId (the mining/pickup target).
  deliveryTargetId?: string | null
  /** Liam, 01.11: false from accepting a mission until the player picks its destination on the map. */
  destinationChosen?: boolean
  rocket: RocketConfig
  lastCargo: Record<string, number> | null
  // Receipt retained after a two-leg mission unloads the ship. `lastCargo`
  // becomes an empty hold before the Earth-return leg, while Debrief still
  // needs the delivered manifest to settle the contract.
  deliveredCargo?: Record<string, number> | null
  tutorial: boolean
  doneSteps: Record<number, boolean>
  popup: string | null
  menuOpen: boolean
  pendingTerritoryClaimFor?: { targetId: string; clientId: string }
  // Epoch ms this save was last written to localStorage on THIS device
  // (STS-635). Stamped by the localStorage persist effect in game-context.tsx.
  // Used only as a tie-breaker in mergeRemoteState when missionsDone is equal
  // on both sides — the remote side's equivalent signal is PocketBase's own
  // `updated` autodate field on the game_states record (not this field; the
  // remote record's JSON blob does not need its own copy since the load path
  // reads the record's system timestamp directly). missionsDone remains the
  // primary onboarding-stage signal; this only disambiguates true ties.
  updatedAt?: number
  /** SSL-559 conflict-free progress ledger (see lib/sync/ledger.ts). */
  syncLedger?: import('./sync/ledger').SyncLedger | null
  /** Dev-preset-only data switch. Never set by normal gameplay or persistence. */
  visualFixture?: 'tess' | 'asteroid' | 'solar-mining'
}

import type React from 'react'
import type { Toast } from '@/components/ui/ToastLayer'
import type { Catalog } from '@/lib/catalog'

export interface GameActions {
  catalog: Catalog
  hydrated: boolean
  authUserId: string | null
  landnamSynced: boolean
  authGateOpen: boolean
  authGateError: string | null
  markFirstOutpostPlaced: (outpost?: { targetId: string; zone: import('@/lib/data/mission-zone').MissionZone }) => Promise<boolean>
  signInFromGate: (email: string, password: string) => Promise<void>
  /** Resolves 'code' when the reset continues with an emailed code (Clerk). */
  requestPasswordResetFromGate: (email: string) => Promise<'code' | void>
  /** A PocketBase reset-link token, or the emailed Clerk code. */
  confirmPasswordResetFromGate: (tokenOrCode: string, password: string) => Promise<void>
  /** Resolves 'verify' when an emailed code must finish sign-up (Clerk). */
  createAccountFromGate: (email: string, password: string) => Promise<'verify' | void>
  verifyAccountFromGate: (code: string) => Promise<void>
  go: (screen: Screen) => void
  goBack: (fallback?: Screen) => void
  returnFromHangar: () => void
  goToMissions: (scope?: SceneScope) => void
  markContractsOpened: (scope?: SceneScope) => void
  setScreenFromUrl: (screen: Screen) => void
  isStaleRoute: (screen: string) => boolean
  setPlayer: React.Dispatch<React.SetStateAction<Player>>
  setMissionId: (id: string | null) => void
  setTargetId: (id: string | null) => void
  setRocket: (r: RocketConfig | ((prev: RocketConfig) => RocketConfig)) => void
  setLastCargo: (c: Record<string, number> | null) => void
  setTutorial: (v: boolean) => void
  setDoneSteps: React.Dispatch<React.SetStateAction<Record<number, boolean>>>
  skipTutorial: (stepIds: number[]) => void
  setPopup: (v: string | null) => void
  setMenuOpen: (v: boolean) => void
  subsurfaceView: boolean
  setSubsurfaceView: (v: boolean) => void
  onPickMission: (id: string, destinationId?: string, next?: 'workshop') => void
  onPickTarget: (id: string) => void
  /** `allowUnfit` lets a custom Workshop build roll out before it fits the selected job. */
  onPurchaseRocket: (rocketId: string, options?: { allowUnfit?: boolean }) => void
  /** `pinLoadout` re-pins the current Workshop fit when the bay rolls this vehicle out again. */
  onMoveStagedRocket: (stagedRocketId: string, options?: { pinLoadout?: boolean; allowUnfit?: boolean }) => void
  onFabricateRocketPart: (rocketId: string, componentId: string) => void
  onAssembleFabricatedRocket: (rocketId: string) => void
  onTransferToLaunchpad: () => void
  onDismantleStagedRocket: () => void
  onLaunch: () => void
  onRedeemFragments: () => void
  onCombineFragments: () => void
  resumeMissionRun: (key: string) => void
  onMiningDone: (cargo: Record<string, number>) => void
  onDeliveryArrived: () => void
  onPartsStored: (id: string, cargo: Record<string, number>) => void
  onDeliveryUnloadComplete: () => void
  onReturnArrived: () => void
  onStartRoverDispatch: (vehicleId: string, siteId?: string) => void
  onIdleClientAction: (siteId: string, action: import('./systems/IdleClientMining').IdleAction) => Promise<void>
  onAdvanceRoverDispatch: (now?: number) => void
  /** Spend hauled ore on the next Laser Capacitor level; no-ops unless the player is still at `expectedLevel` and has the ore spare beyond `reservedUnits`. */
  onSellToClient: (clientId: string, level: number, mineral: string, amount: number) => void
  onDebriefDone: (total: number, affinity: number, consumed?: Record<string, number>, next?: import('@/lib/debrief-exits').DebriefExitId) => void
  /** SSL-553: settle the return delivery sheet (client / silo / sell per mineral). */
  onHomeDelivery: (split: Record<string, Record<'client' | 'silo', number>>) => void
  startFlightPlan: () => void
  completeFlightPlan: (event: FlightPlanEvent) => void
  showFlightPlanHint: () => void
  replayTrainingTry: (tryId: TrainingTryId) => void
  openTrainingTry: (tryId: TrainingTryId) => void
  skipFlightPlan: () => void
  completeStep: (id: number) => void
  resetGame: () => void
  signOut: () => void
  serviceLaunchpad: () => void
  /** SSL-843: stands an owned annex structure on a free annex slot; false when the slot is taken or the kind is not owned. */
  abandonMission: (opts?: { confirmed?: boolean; waivePenalty?: boolean }) => void
  onLandingTouchdown: () => void
  onRedockComplete: (cargo: Record<string, number>) => void
  reviewAgencyRocket: () => void
  confirmShipCustomizerBuild: (installed: Partial<Record<import('@/lib/data').ShipRoomKind, string>>, prevInstalled: Partial<Record<import('@/lib/data').ShipRoomKind, string>>) => boolean
  gainResearchXP: (amount: number) => void
  /** SSL-512: point an owned telescope at a body. */
  startSurveyScan: (targetId: string) => void
  /** Point the survey satellite's dish, in degrees. */
  aimSurveyScan: (targetId: string, aim: number) => void
  captureSurveyScan: (targetId: string, aim?: number) => void
  cancelSurveyScan: () => void
  /** Finish the scan after three manually captured orbital readings. */
  resolveSurveyScan: () => void
  claimFriendGift: (giftId: string) => Promise<void>
  /** SSL-794: gives a friend this ore out of the stash (3 common, 1 rare) and stamps research. */
  sendFriendGift: (recipientId: string, mineral: string) => Promise<void>
  unlockBlueprint: (blueprintId: string, costFrancs?: number, costXP?: number, costMaterials?: Record<string, number>) => void
  researchLanding: () => void
  /** SSL-934: save one Planet Hunters verdict, queue it for the shared pipeline and return its receipt status. */
  classifyPlanetHunter: (subjectId: string, verdict: TessVerdict, ranges?: TransitRange[]) => Promise<PlanetHunterSubmitResult>
  /** SSL-934: match pending Planet Hunters receipts against the shared pipeline and the outbox. */
  reconcilePlanetHunterReceipts: () => Promise<void>
  /** Point the Planet Hunters telescope at one sky patch for this UTC week. */
  aimPlanetHunterTelescope: (aim: { ra: number; dec: number }) => void
  toasts: Toast[]
  addToast: (message: string, kind?: Toast['kind'], options?: { sticky?: boolean }) => void
  dismissToast: (id: string) => void
  mission: Mission | null
  target: Target | null
  sceneScope: SceneScope
  awaitingRemoteState: boolean
  laserChargeCap: number
}
