'use client'
import { isLocationClientMission } from '@/lib/mission-order'
import { idleOrder, type IdleAction } from '@/lib/systems/IdleClientMining'
import { initialMapSelection, missionMapSelectionKey, readMapSelection, rememberMapSelection } from '@/lib/mission-map-selection'
import { isInnerSystemBody } from '@/lib/inner-system'


import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { outpostMissionPlan, plannerTargets, plannerMinerals, planQuote, constructionShipments, constructionPartsDelivered, CONSTRUCTION_PARTS_REQUIREMENTS, type MissionPlan } from '@/lib/mission-planner'
import { BUILDER_SLOTS, asLoadout } from '@/lib/launchpad/rocketBuilder'
import { workshopParts, workshopPartPrice } from '@/lib/launchpad/workshop'
import { supportsSolarField } from '@/lib/takeon/solarField'
import { accentColour } from '@/lib/launchpad/workshop'
import AnomalyFlight from '@/components/game/screens/AnomalyFlight'
import TakeOnPocket from '@/components/takeon/TakeOnPocket'
import { stableSeed } from '@/lib/data/biomes'
import { pbLandnam } from '@/lib/pb-landnam'
import { agencyTargets, canAgencyReachTarget } from '@/lib/rockets'
import { formatCurrency } from '@/lib/format'
import type { Catalog } from '@/lib/catalog'
import type { Player } from '@/lib/game-types'
import type { MissionRelayCardModel } from '@/lib/hooks/useMissionRelayModels'
import { isDevLauncherEnabled } from '@/lib/devAccess'
import {
  ATLAS_ORIONIDS_CHECKIN,
  orionidsDevForced,
  orionidsForcedInstant,
  orionidsTeaserDevForced,
  orionidsTeaserForcedInstant,
  skyEventNow,
  isOrionidsWindow,
} from '@/lib/data/sky-events'
import { ORIONIDS_NIGHT_RUN_ID } from '@/lib/data/missions'
import { getShower, } from '@/lib/data/showers'
import { masteryBonus, showerSpecials, type SpecialView } from '@/lib/orionids/special-missions'
import { chainNextScreen, getShowerChain } from '@/lib/orionids/chain'
import { FRAGMENT_REDEEM_BATCH, FRAGMENTS_PER_FIREBALL, heldFragments } from '@/lib/orionids/fragments'
import {
  blockedBoardOffers,
  contractWswMark,
  eventsBoard,
  programChain,
  visibleStorylineSteps,
  type ProgramStep,
  type SkyBoardCard,
} from '@/lib/mission-board-view'
import { WSW_EVENT_IDS, wswEventIdsForMission } from '@/lib/wsw'
import { resolveConstructionState } from '@/lib/systems/ConstructionSystem'
import { clientContractsUnlocked } from '@/lib/progression/playerOutpost'
import { findTargetStructure } from '@/lib/data'
import { clearMissionBoardTab, rememberMissionBoardTab, pendingMissionBoardEvent, pendingMissionBoardMineral, pendingMissionBoardScan, pendingMissionBoardSite, pendingMissionBoardTab, requestMissionBoardSite, requestWorkshopStation, type MissionBoardTab } from '@/lib/mission-board-nav'
import { contractGroup, type ContractGroup } from '@/lib/contract-groups'
import { orionidsArchiveUnlocked, orionidsRunAvailable } from '@/lib/orionids/access'
import ScreenFrame from '@/components/layout/frame/ScreenFrame'
import { OutpostConstructionPanel } from './OutpostConstructionPanel'
import { OutpostOperationsPanel } from './OutpostOperationsPanel'
import { MiningSettlementPanel } from './MiningSettlementPanel'
import { hasOutpostAtTarget, outpostsForPlayer } from '@/lib/systems/MiningSettlementSystem'
import { planetHuntersTelescopeInFlight, planetHuntersTelescopeOwned } from '@/lib/planet-hunters'
import { TRANSIT_TELESCOPE_MISSION_ID } from '@/lib/runtimeCatalog'
import { solarFieldId } from '@/lib/takeon/SolarFieldSync'
import styles from './MissionBoard.module.css'
import discoveryStyles from './control-station/ControlStationConsole.module.css'
import { formatViewingWindow, localSkyEventWindow, ORIONIDS_EPHEMERIS } from '@/lib/data/sky-event-window'
import LocationScan from './screens/LocationScan'
import { terrainLookForTarget } from '@/lib/takeon/terrainColour'
import { agencyStepLocation, locationCompletedRuns, orbitalProbeAt } from '@/lib/location-missions'
import type { Mission } from '@/lib/data/types'
import { flybyComplete, locationScanned, surveyScanned, scanInstrumentLaunched } from '@/lib/systems/SurveyScanSystem'
import { hasFlybyMission, locationStage, missionLocationGate, orbiterComplete, surfaceLandingComplete } from '@/lib/mission-order'
import { moonParent } from '@/lib/solar-moons'
import { nextStep } from '@/lib/next-step'
import { LocationPanel } from './missions/LocationPanel'
import { LocationPlanner } from './missions/LocationPlanner'
import ActionConfirmBar from './ActionConfirmBar'
import { MissionGlyph, ProgramStepFallback, STEP_STATE_LABEL, StepGlyph, MapGlobe, shortName, remaining } from './missions/mission-board-bits'
import { GalaxyMap } from './map/SolarMapScene'
export { GalaxyMap, ANOMALY_SLOTS } from './map/SolarMapScene'


// The board stands on the live base: the same plots and kit the Hub draws.

interface MissionBoardProps {
  catalog: Catalog
  player: Player
  ownerId?: string | null
  localOnly?: boolean
  initialPlan?: MissionPlan
  cards: MissionRelayCardModel[]
  selectedIndex: number
  onSelectRelative: (offset: number) => void
  onSelectMission: (id: string) => void
  onAccept: (id: string, destinationId?: string) => void
  onStartScan?: (id: string) => void
  onAimScan?: (id: string, aim: number) => void
  onCaptureScan?: (id: string, aim?: number) => void
  onCancelScan?: () => void
  onResolveScan?: () => void
  onSurveyMissionComplete?: () => void
  onResumeCurrentMission?: () => void
  onAbandonCurrentMission?: () => void
  onClose: () => void
  onOpenWorkshop?: (missionId: string, targetId: string) => void
  onSavePlan?: (plan: MissionPlan) => void
  onStartRoverDispatch?: (vehicleId: string, siteId?: string) => void
  onIdleClientAction?: (siteId: string, action: IdleAction) => Promise<void>
  onOpenEvent: (eventId: string) => void
  onPickTarget?: (id: string) => void
  onRedeemFragments?: () => void
  onCombineFragments?: () => void
  /** Credits the francs the server already paid for a collected mining trip. */
  onCreditFrancs?: (francs: number) => void
  /** The rocket now stands on the pad in the scene behind the board. */
  rocketImg?: string
  tutorialBlocked: boolean
  onboardingComplete: boolean
  onSceneChange?: (scene: { view: 'inner' | 'outer'; selectedLocationId: string | null }) => void
}

function ArrowIcon({ direction }: { direction: 'left' | 'right' }) {
  return direction === 'left'
    ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6 9 12l6 6" /></svg>
    : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
}

function collapseIdenticalDailyOffers(cards: MissionRelayCardModel[]) {
  const grouped = new Map<string, { item: MissionRelayCardModel; count: number }>()
  for (const item of cards) {
    const mission = item.mission
    const cargo = Object.entries(mission.requires.minerals).sort(([a], [b]) => a.localeCompare(b))
    const identity = mission.id.startsWith('dcp-') ? JSON.stringify([
      mission.title, mission.client, mission.tag, mission.difficulty, cargo,
      mission.requires.cargo_min, mission.requires.drill_tier, mission.requires.max_orbit,
      mission.payout.francs, mission.deliveryTargetId, mission.construction?.structureKind,
    ]) : mission.id
    const prior = grouped.get(identity)
    if (prior) prior.count += 1
    else grouped.set(identity, { item, count: 1 })
  }
  return [...grouped.values()]
}

type Target = Catalog['targets'][number]
type MapView = 'system' | 'inner' | 'belt' | 'outer' | 'moons'

/** Real solar-system destinations shown on the Mission Board map. Service lanes and event fields stay off it. */
function isMapBody(target: Target): boolean {
  return target.type !== 'exoplanet' && target.id !== 'earth'
    && !target.id.startsWith('earth-orbit-') && !target.id.endsWith('-shower-field')
    && !target.id.startsWith('discovered-') && target.id !== 'earth-orbit'
}

function mapViewForTarget(targets: Target[], targetId: string | null): MapView {
  if (!targetId) return 'inner'
  const target = targets.find(item => item.id === targetId)
  if (target?.type === 'asteroid') return 'belt'
  const parent = moonParent(targetId)
  if (parent && targetId !== 'moon') return 'moons'
  if (target && target.orbit > 4) return 'outer'
  return 'inner'
}
type MapMode = 'route' | 'pick' | 'ambient'

interface Anomaly { id: string; type: 'asteroid' | 'comet'; slot: number; expires: number; left: number }
/** Samples picked up on the flight; each adds francs to the payout. The server applies the same cap. */
const SAMPLE_BONUS = 10
const SAMPLE_MAX = 5
const SAMPLES_KEY = 'landnam:anomaly-samples'
const readSamples = (): Record<string, number> => { try { return JSON.parse(window.localStorage.getItem(SAMPLES_KEY) ?? '{}') } catch { return {} } }
interface AnomalyClaim { id: string; anomaly: string; collected: boolean; finish: number; sent?: number; amount: number; kind: string; hits?: number; challenge_start?: number }

const EVENT_BANNERS = {
  orionids: '/game/assets/events/banners/orionids.png',
  comet: '/game/assets/events/banners/draconids.png',
  saturn: '/game/assets/events/banners/saturn.png',
  rocket: '/game/assets/events/banners/rocket.png',
  moon: '/game/assets/events/banners/moon.png',
} as const

function SkyBanner({ kind }: { kind: keyof typeof EVENT_BANNERS }) {
  return <img className={styles.banner} src={EVENT_BANNERS[kind]} alt="" />
}

function bannerKind(id: string): keyof typeof EVENT_BANNERS {
  if (id.startsWith('orionids')) return 'orionids'
  if (id.startsWith('saturn')) return 'saturn'
  if (id.startsWith('rocket')) return 'rocket'
  if (id.startsWith('new-moon')) return 'moon'
  return 'comet'
}

function EventStatus({ card }: { card: SkyBoardCard }) {
  if (card.status === 'upcoming' && card.countdownLabel) return <span className={styles.countdown}>{card.countdownLabel}</span>
  const label = card.status === 'live' ? 'LIVE' : card.status === 'upcoming' ? 'UPCOMING' : 'ENDED'
  return <span className={styles.ended}>{label}</span>
}

function boardClock(): { now: number; orionidsNow: number } {
  const dev = isDevLauncherEnabled()
  const now = skyEventNow(dev)
  if (!dev) return { now, orionidsNow: now }
  if (orionidsDevForced()) return { now, orionidsNow: orionidsForcedInstant() }
  if (orionidsTeaserDevForced()) return { now, orionidsNow: orionidsTeaserForcedInstant() }
  return { now, orionidsNow: now }
}

/**
 * SSL-657: the special missions a finished shower unlocks. Gold opens more than silver; the Orionids voucher and
 * Meteorite Mastery each open one more, and Mastery raises what all of them pay. Shown once the player holds a key.
 */
function EventSpecials({ eventId, player, onStart }: { eventId: string; player: Player; onStart: (special: SpecialView) => void }) {
  const flown = new Set((player.completedMissions ?? []).map(record => record.id))
  const specials = showerSpecials(eventId, player, flown)
  if (!specials.length || specials.every(special => special.state === 'locked')) return null
  const open = specials.filter(special => special.state !== 'locked').length
  const bonus = Math.round(masteryBonus(player) * 100)
  return (
    <details className={styles.specials} data-testid={`event-specials-${eventId}`}>
      <summary>Special missions · {open} unlocked{bonus ? ` · Mastery +${bonus}%` : ''}</summary>
      <ul>
        {specials.map(special => <li key={special.id} data-state={special.state} data-testid={`special-${special.id}`}>
          <span><b>{special.title}</b><small>{special.state === 'locked' ? special.needs : special.state === 'flown' ? 'Flown' : special.key === 'gold' ? 'Gold unlock' : special.key === 'badge' ? 'Badge unlock' : special.key === 'mastery' ? 'Mastery unlock' : 'Voucher unlock'}</small></span>
          {special.state === 'open' && <button type="button" className="ln-btn ln-btn--primary" data-testid={`special-start-${special.id}`} onClick={() => onStart(special)}>Start</button>}
        </li>)}
      </ul>
    </details>
  )
}

export default function MissionBoard({
  catalog, player, localOnly = false, ownerId, initialPlan, cards, onAccept, onClose, onOpenWorkshop, onOpenEvent, onPickTarget, onStartScan, onAimScan, onCaptureScan, onResolveScan, onSurveyMissionComplete, onCancelScan, onSavePlan,
  onResumeCurrentMission, onAbandonCurrentMission, onRedeemFragments, onCombineFragments, onCreditFrancs, onStartRoverDispatch, onIdleClientAction, tutorialBlocked, onboardingComplete, onSceneChange,
}: MissionBoardProps) {
  const [confirmingAbort, setConfirmingAbort] = useState(false)
  const [scanTarget, setScanTarget] = useState<string | null>(() => {
    const query = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
    if (query?.get('scan') === '1' || query?.get('preset')?.replace(/^sandbox:/, '') === 'ui-location-scan') return 'mars'
    const requestedScan = pendingMissionBoardScan()
    if (requestedScan && catalog.targets.some(target => target.id === requestedScan)) return requestedScan
    return player.activeMission?.id === 'story-planet-scan-satellite-launch' ? player.activeMission.target?.id ?? player.activeScan?.targetId ?? null : null
  })
  const [anomalies,setAnomalies] = useState<Anomaly[]>([])
  const [claims,setClaims] = useState<AnomalyClaim[]>([])
  const [anomalyId,setAnomalyId] = useState<string|null>(null)
  const [anomalyNow,setAnomalyNow] = useState(Date.now())
  const [anomalyError,setAnomalyError] = useState('')
  const [anomalyBusy,setAnomalyBusy] = useState(false)
  const [strikeFeedback,setStrikeFeedback] = useState('')
  const [pocketReady,setPocketReady] = useState(false)
  const pocketInput = useRef<HTMLButtonElement>(null)
  const [sampled,setSampled] = useState<Record<string,number>>({})
  useEffect(()=>{ setSampled(readSamples()) },[])
  const addSample = useCallback((id:string)=>setSampled(old=>{ const next={...old,[id]:Math.min(SAMPLE_MAX,(old[id]??0)+1)}; try{window.localStorage.setItem(SAMPLES_KEY,JSON.stringify(next))}catch{} return next }),[])
  const [pocketFixture,setPocketFixture] = useState<'asteroid'|'comet'|null>(null)
  const loadAnomalies = async () => {
    const [targets,trips] = await Promise.all([
      pbLandnam.collection('anomalies').getFullList<Anomaly>({filter:`expires > ${Date.now()} && left > 0`,requestKey:null}),
      pbLandnam.collection('claims').getFullList<AnomalyClaim>({requestKey:null}),
    ])
    setAnomalies(targets); setClaims(trips)
  }
  useEffect(()=>{
    if (localOnly) return
    // Disposable authored fixtures never read claims or write a real treasury.
    const preset = new URLSearchParams(window.location.search).get('preset')?.replace(/^sandbox:/, '')
    if (window.location.pathname === '/game/stage' && (preset === 'ui-map-live-event' || preset === 'ui-map-event-expired')) return
    if (window.location.pathname === '/game/stage' && (preset === 'ui-timed-asteroid' || preset === 'ui-timed-comet')) {
      const kind = preset === 'ui-timed-comet' ? 'comet' : 'asteroid'
      const id = `preview-${kind}`
      setPocketFixture(kind)
      setAnomalies([{id,type:kind,slot:0,expires:Date.now()+3600000,left:2}])
      setAnomalyNow(Date.now())
      setAnomalyId(id)
      const fixtureClock=setInterval(()=>setAnomalyNow(Date.now()),1000)
      return ()=>clearInterval(fixtureClock)
    }
    let active=true
    // Live anomalies are optional map decorations. A PocketBase outage must
    // not imply that the authored planetary targets are unavailable.
    const load=()=>{ if(active) void loadAnomalies().catch(()=>{}) }
    load()
    const clock=setInterval(()=>setAnomalyNow(Date.now()),1000)
    const poll=setInterval(load,5000)
    return ()=>{active=false;clearInterval(clock);clearInterval(poll)}
  },[localOnly])
  const liveAnomalies=anomalies.filter(a=>a.left>0 && a.expires>anomalyNow)
  const isTrackedScan = (targetId: string | null | undefined) => !!targetId
    && (catalog.targets.some(target => target.id === targetId) || anomalies.some(target => target.id === targetId))
  const selectedAnomaly=liveAnomalies.find(a=>a.id===anomalyId)
  const selectedClaim=claims.find(c=>c.anomaly===anomalyId)
  const selectedKind = selectedClaim?.kind === 'comet' || selectedAnomaly?.type === 'comet' ? 'comet' : 'asteroid'
  useEffect(()=>{ if (!anomalyBusy && selectedClaim?.challenge_start && !selectedClaim.collected && (selectedClaim.hits ?? 0) < 3) pocketInput.current?.focus() },[selectedClaim?.challenge_start,selectedClaim?.collected,pocketReady,anomalyBusy])
  const chooseAnomaly = (id:string) => { setAnomalyId(id); setStrikeFeedback(''); setAnomalyError(''); setPocketReady(false) }
  const scanHits = anomalyId && locationScanned(player, anomalyId) ? 3 : 0
  const actOnAnomaly=async (path:string,body?:object)=>{
    if (!pocketFixture) { setAnomalyError('Physical asteroid and comet mining is locked in this release.'); return }
    setAnomalyBusy(true);setAnomalyError('')
    try {
      if (pocketFixture) {
        if (path.endsWith('/send')) setClaims([{id:'preview-claim',anomaly:anomalyId!,kind:pocketFixture,amount:pocketFixture==='comet'?100:150,collected:false,finish:Date.now()+25000,sent:Date.now(),hits:0,challenge_start:0}])
        else if (path.endsWith('/collect')) setClaims(old=>old.map(c=>({...c,collected:true})))
        else if (selectedClaim && path.endsWith('/strike')) {
          const at = Date.now()
          if (!selectedClaim.challenge_start) setClaims(old=>old.map(c=>({...c,challenge_start:at})))
          else {
            const phase = (at-selectedClaim.challenge_start)%2000
            const hit = phase>=600 && phase<=1400
            setClaims(old=>old.map(c=>({...c,hits:Math.min(3,(c.hits ?? 0)+(hit?1:0))})))
            setStrikeFeedback(hit?'Pocket secured':'Miss — try the next pass')
          }
        }
        return
      }
      const result=await pbLandnam.send<AnomalyClaim & {receipt?:{francs:number}}>(`/api/anomalies/${path}`,{method:'POST',body})
      if(result.id) {
        setClaims(old=>[...old.filter(c=>c.id!==result.id),{...result,sent:old.find(c=>c.id===result.id)?.sent??Date.now()}])
        if(path.endsWith('/strike') && selectedClaim?.challenge_start) setStrikeFeedback((result.hits ?? 0)>(selectedClaim.hits ?? 0)?'Pocket secured':'Miss — try the next pass')
      }
      if(result.receipt) {
        // Only the first collect changes the balance; repeats are no-ops on the server.
        const claimId=path.split('/')[0]
        if(!claims.find(c=>c.id===claimId)?.collected) onCreditFrancs?.(result.receipt.francs)
        setClaims(old=>old.map(claim=>claim.id===claimId?{...claim,collected:true}:claim))
        window.dispatchEvent(new Event('landnam:mining-treasury'))
      }
      await loadAnomalies()
    } catch(error) { setAnomalyError(error instanceof Error ? error.message : 'Please try again.') }
    finally { setAnomalyBusy(false) }
  }
  const outpostBuilt = clientContractsUnlocked(player)
  const canPlanFreeFlight = player.explorationUnlocked && outpostBuilt
  const clientsLocked = !outpostBuilt
  const visibleCards = useMemo(() => cards.filter(card => !isLocationClientMission(card.mission) && (!clientsLocked || !card.client)), [cards, clientsLocked])
  const [mapEventOpen, setMapEventOpen] = useState(false)
  const [focusedEventId, setFocusedEventId] = useState(() => pendingMissionBoardEvent())
  const [eventNotice, setEventNotice] = useState<string | null>(null)
  const [contractEventFilter, setContractEventFilter] = useState<string | null>(null)
  const [requestedSite] = useState(() => pendingMissionBoardSite())
  // "Find aluminium" and other build shortfalls open the Free run map on the places that hold that mineral.
  const [sourceMineral, setSourceMineral] = useState<string | null>(() => pendingMissionBoardMineral())
  const [missionKind, setMissionKind] = useState<'client' | 'agency'>('client')
  const [tab, setTab] = useState<MissionBoardTab>(() => {
    const requested = pendingMissionBoardTab()
    if (requested === 'events') return player.explorationUnlocked ? requested : 'free'
    return requested ?? 'free'
  })
  const { now, orionidsNow } = boardClock()
  const localOrionids = useMemo(() => localSkyEventWindow(ORIONIDS_EPHEMERIS, player.skyEventLocation), [player.skyEventLocation])
  const allSteps = useMemo(() => programChain(catalog, player, now), [catalog, player, now])
  const steps = useMemo(() => allSteps.filter(step => step.kind !== 'mining' && step.kind !== 'prospecting' && step.kind !== 'focus'), [allSteps])
  const storylineSteps = useMemo(() => visibleStorylineSteps(allSteps, { freeOperations: canPlanFreeFlight }), [allSteps, canPlanFreeFlight])
  const events = useMemo(
    () => eventsBoard(now, player.badges, orionidsNow, player.orionidsFinds, player.meteoriteMastery ?? 0, player.orionidsEventStage ?? 0, orionidsRunAvailable(player, orionidsNow), player),
    [now, orionidsNow, player.badges, player.meteoriteMastery, player.orionidsEventStage, player.orionidsFinds, player.orionidsFragments, player.researchPurchases, player.showerChains, player.radioMeteorClassifications],
  )
  const eventCards = events.groups.flatMap(group => group.cards)
  const liveMapEvent = player.explorationUnlocked ? eventCards.find(card => card.status === 'live' && !!getShower(card.id)) : undefined
  const event = eventCards.find(item => item.id === focusedEventId) ?? eventCards[0]
  const freeRuns = useMemo(() => catalog.missions.filter(m => m.id.startsWith('self-directed-') && !m.locked), [catalog.missions])
  const mapReachableIds = useMemo(() => {
    const ids = new Set<string>()
    const relevantMissions = new Map<string, Mission>()
    for (const mission of freeRuns) if (Object.keys(mission.requires.minerals).length > 0) relevantMissions.set(mission.id, mission)
    for (const card of visibleCards) relevantMissions.set(card.mission.id, card.mission)
    for (const mission of catalog.missions) if (mission.targetId) relevantMissions.set(mission.id, mission)
    for (const step of steps) {
      if (step.state === 'done' || step.state === 'locked') continue
      const mission = catalog.missions.find(item => item.id === step.id)
      if (mission) relevantMissions.set(mission.id, mission)
    }
    for (const mission of relevantMissions.values()) {
      for (const target of agencyTargets(mission, catalog, player)) ids.add(target.id)
    }
    for (const id of Object.keys(player.probes ?? {})) ids.add(id)
    for (const id of Object.keys(player.remoteStorage ?? {})) ids.add(id)
    const activeTarget = player.activeMission?.target?.id ?? player.activeMission?.mission?.targetId
    if (activeTarget) ids.add(activeTarget)
    for (const run of player.pausedMissionRuns ?? []) ids.add(run.targetId)
    // The Moon is the opening destination in the exploration path, even
    // before the player has a completed mission that points there.
    if (!locationScanned(player, 'moon')) ids.add('moon')
    return new Set<string>([...ids].filter(isInnerSystemBody))
  }, [visibleCards, catalog, freeRuns, player, steps])
  const requestedTargetId = requestedSite?.targetId
  const mineralSources = useMemo(() => sourceMineral
    ? catalog.targets.filter(t => isMapBody(t) && mapReachableIds.has(t.id) && t.minerals.includes(sourceMineral)).sort((a, b) => a.orbit - b.orbit)
    : [], [catalog.targets, mapReachableIds, sourceMineral])
  const initialRequestedTarget = requestedTargetId ? catalog.targets.find(target => target.id === requestedTargetId) : undefined
  const freshOpening = !player.planetScanSatelliteLaunchedAt && !player.activeScan
    && (player.completedMissions?.length ?? 0) === 0
    && Object.keys(player.chartedBodies ?? {}).length === 0 && Object.keys(player.probes ?? {}).length === 0
  const guideTargetId = freshOpening ? undefined : nextStep(player).targetId
  const guideTarget = guideTargetId ? catalog.targets.find(target => target.id === guideTargetId) : undefined
  const selectionKey = missionMapSelectionKey(ownerId, localOnly)
  const priorSelection = readMapSelection(selectionKey)
  const selectable = (id: string) => catalog.targets.some(t=>t.id===id && isMapBody(t))
  const initialPickedId = initialMapSelection(player,selectable,{explicit:initialRequestedTarget?.id, source:mineralSources[0]?.id, remembered:priorSelection, plan:initialPlan?.targetId, guide:guideTarget?.id})
    ?? (pendingMissionBoardTab() === 'program' ? 'earth' : null)
  const [pickedId, setPickedId] = useState<string | null>(initialPickedId)
  const selectedExplicitly = useRef(!!(initialRequestedTarget || priorSelection || sourceMineral))
  const chooseDestination = (id: string) => {
    if (id !== 'earth' && (!isInnerSystemBody(id) || !selectable(id))) return
    selectedExplicitly.current = true
    rememberMapSelection(selectionKey,id)
    setPickedId(id)
  }
  const [mapView, setMapView] = useState<MapView>(() => mapViewForTarget(catalog.targets, initialPickedId))
  const [moonParentId, setMoonParentId] = useState<string | null>(() => moonParent(initialPickedId ?? '') ?? null)
  const locationStepsUnfiltered = pickedId ? steps.filter(step => agencyStepLocation(step, catalog.missions) === pickedId) : []
  const locationFlybySteps = locationStepsUnfiltered.filter(step => step.id.startsWith('flyby-'))
  const [plannerOpen, setPlannerOpen] = useState(false)
  const [plannerForOutpost, setPlannerForOutpost] = useState(false)
  const [plannerForParts, setPlannerForParts] = useState(false)
  const sceneView: 'inner' | 'outer' = mapView === 'outer' || mapView === 'belt'
    || (mapView === 'moons' && (catalog.targets.find(target => target.id === moonParentId)?.orbit ?? 0) > 4)
    ? 'outer' : 'inner'
  useEffect(() => {
    onSceneChange?.({ view: sceneView, selectedLocationId: pickedId })
  }, [pickedId, sceneView, onSceneChange])
  const [, setRunId] = useState<string | null>(null)
  const picked = pickedId ? catalog.targets.find(t => t.id === pickedId) ?? null : null
  const locationMoons = picked ? catalog.targets.filter(target => isMapBody(target) && moonParent(target.id) === picked.id) : []
  const structuresHere = picked ? (player.clientStructures ?? []).filter(record => record.targetId === picked.id).map(record => {
    const blueprint = findTargetStructure(record.structureKind)
    const resolved = resolveConstructionState(record, blueprint?.buildTimeMs ?? 0, anomalyNow)
    return { record: resolved, blueprint }
  }) : []
  const locationName = pickedId === 'earth' ? 'Earth' : picked ? shortName(picked.name) : null
  const locationSteps = locationStepsUnfiltered
  const locationCards = pickedId ? visibleCards.filter(item => item.targetIds.includes(pickedId)) : []
  const agencyCards = locationCards.filter(item => !item.client && item.mission.category !== 'free-mining' && !item.mission.id.startsWith('self-directed-') && !locationSteps.some(step => step.id === item.mission.id))
  const clientCards = locationCards.filter(item => item.client)
  const displayedClientCards = collapseIdenticalDailyOffers(clientCards)
  const shownOfferIds = useMemo(() => [...visibleCards.map(card => card.mission.id), ...steps.map(step => step.id)], [visibleCards, steps])
  const blockedOffers = player.explorationUnlocked && !clientsLocked ? blockedBoardOffers(catalog, player, shownOfferIds).filter(offer => !isLocationClientMission(offer.mission)) : []
  // A run tied to one body (a probe's targeted run) is offered only there.
  const mapMode: MapMode = tab === 'free' ? 'pick' : 'ambient'
  const mapTargets = sourceMineral ? mineralSources : catalog.targets.filter(target => isMapBody(target) && isInnerSystemBody(target.id))
  const sourceMineralName = sourceMineral ? catalog.minerals[sourceMineral]?.name ?? sourceMineral : null
  const selectedLocationScanned = !!picked && locationScanned(player, picked.id)
  const selectedLocationSurveyed = !!picked && surveyScanned(player, picked.id)
  const scanLaunched = scanInstrumentLaunched(player)
  const scanInProgressHere = !!picked && player.activeScan?.targetId === picked.id
  const pickedReachable = !!picked && canAgencyReachTarget(player, picked)
  const surfaceReady = !!picked && locationStage(player, picked.id, hasFlybyMission(catalog, picked.id)) === 'surface'
  const surfaceUnavailable = picked?.id === 'venus'
    ? 'Venus is orbit-only: no pressure-rated landing kit is available in the Workshop, so landers and outposts are not supported there.'
    : null
  const surfaceUnsupported = !!picked && (picked.archetype === 'gas-giant' || picked.id === 'venus' || !supportsSolarField(picked.id))
  const unsupportedReason = picked?.archetype === 'gas-giant'
    ? `${locationName} is orbit-only; landers and outposts are not supported there.`
    : surfaceUnavailable ?? (!picked || !supportsSolarField(picked.id) ? `Outpost construction is not supported at ${locationName ?? 'this destination'}.` : null)
  const landerSlot = BUILDER_SLOTS.find(slot => slot.id === 'lander')!
  const landerPart = workshopParts(landerSlot, player).find(part => part.id === 'lander-module-t1')
  const landerUnlocked = !!player.landingResearched || player.missionsDone >= 2 || !!landerPart
  const landerFitted = !!asLoadout(player.shipCustomizerParts).lander
  const rememberedOutpostPlan = picked ? Object.values(player.missionPlans ?? {}).filter(plan => plan.targetId === picked.id && plan.work === 'mine' && !!plan.zone).sort((a, b) => b.createdAt - a.createdAt)[0] : undefined
  const outpostPlan = picked ? rememberedOutpostPlan ?? outpostMissionPlan(picked) ?? undefined : undefined
  const outpostQuote = outpostPlan ? planQuote(outpostPlan, player, catalog) : null
  const landing = picked && player.landedSites?.[picked.id]
  const deliveredParts = picked && landing ? constructionShipments(player, picked.id, landing.zone) : {}
  const partsMinerals = picked ? plannerMinerals(player, picked, catalog, 'deliver').filter(mineral => Object.prototype.hasOwnProperty.call(CONSTRUCTION_PARTS_REQUIREMENTS, mineral)) : []
  const partsMineral = partsMinerals.find(mineral => (deliveredParts[mineral] ?? 0) < (CONSTRUCTION_PARTS_REQUIREMENTS[mineral] ?? 1)) ?? partsMinerals[0] ?? ''
  const partsAmount = Math.max(1, (CONSTRUCTION_PARTS_REQUIREMENTS[partsMineral] ?? 1) - (deliveredParts[partsMineral] ?? 0))
  const partsPlan: MissionPlan | undefined = picked && player.landedSites?.[picked.id] ? { id: 'self-plan-parts-draft', targetId: picked.id, work: 'deliver', mineral: partsMineral, amount: partsAmount, createdAt: 0, zone: player.landedSites[picked.id].zone } : undefined
  const partsDelivered = !!picked && !!player.landedSites?.[picked.id] && constructionPartsDelivered(player, picked.id, player.landedSites[picked.id].zone)
  // Before a chart, the flyby is the only program step this location may offer.
  const allProgramSteps = selectedLocationScanned ? locationSteps : locationFlybySteps
  const programSteps = allProgramSteps.filter(step => step.state !== 'done')
  const completedProgramSteps = allProgramSteps.filter(step => step.state === 'done')
  const completedAtLocation = picked ? (player.completedMissions ?? []).filter(record => record.targetId === picked.id) : []
  const completedRuns = picked ? locationCompletedRuns(completedProgramSteps, player, catalog.missions, picked.id) : []
  const orbitalProbe = picked ? orbitalProbeAt(player, catalog.missions, picked.id) : null
  const selectedFlybyStep = picked ? locationStepsUnfiltered.find(step => step.id === `flyby-${picked.id}`) : undefined
  const selectedOrbiterStep = picked ? locationStepsUnfiltered.find(step => step.id === `orbiter-${picked.id}`) : undefined
  const selectedLanderStep = picked ? locationStepsUnfiltered.find(step => step.id === `lander-${picked.id}`) : undefined
  const landedAtLocation = !!picked && !!player.hasLanded && (player.activeMission?.target?.id === picked.id || player.activeMission?.mission?.targetId === picked.id)
  const landingRecorded = !!picked && surfaceLandingComplete(player, picked.id)
  const standaloneLandingRecorded = !!picked && Number.isFinite(player.landedSites?.[picked.id]?.landedAt) && (player.landedSites?.[picked.id]?.landedAt ?? 0) > 0
  const siteLanding = picked && standaloneLandingRecorded ? player.landedSites?.[picked.id] : undefined
  const outpostsAfterFirst = outpostsForPlayer(player.outposts, player.firstOutpostPlacedAt, player.landedSites)
  const outpostEntry = picked
    ? Object.entries(outpostsAfterFirst).find(([, outpost]) => outpost.targetId === picked.id && (!siteLanding || outpost.zone === siteLanding.zone))
      ?? Object.entries(outpostsAfterFirst).find(([, outpost]) => outpost.targetId === picked.id)
    : undefined
  const outpostEstablishedHere = !!picked && outpostBuilt && hasOutpostAtTarget({ outposts: outpostsAfterFirst }, picked.id)
  // Some saves carry an outpost record (or the first-outpost milestone) without a landedSites stamp.
  // Keep the Outpost tab backed by the record so "Revisit outpost" can never open a blank tab.
  const pickedOutpost = outpostEntry?.[1] ?? (outpostEstablishedHere && picked
    ? { targetId: picked.id, zone: siteLanding?.zone ?? 'prime' as const, builtAt: player.firstOutpostPlacedAt ?? 0 }
    : undefined)
  const pickedSiteId = outpostEntry?.[0] ?? (pickedOutpost && picked ? solarFieldId(picked.id, pickedOutpost.zone) : null)
  const telescopeFlightOpen = planetHuntersTelescopeInFlight(player)
  const telescopeOwned = planetHuntersTelescopeOwned(player)
  const telescopeLaunchAvailable = canPlanFreeFlight && !telescopeOwned && !telescopeFlightOpen && catalog.missions.some(mission => mission.id === TRANSIT_TELESCOPE_MISSION_ID)
  const legacyLandingRecorded = landingRecorded && !standaloneLandingRecorded
  const alternateLandingTarget = picked ? plannerTargets(player, catalog, 'mine')
    .find(target => target.id !== picked.id && target.id !== 'venus' && supportsSolarField(target.id)) : undefined
  const alternateLandingCharted = !!alternateLandingTarget && locationScanned(player, alternateLandingTarget.id)
  const currentActiveTargetId = player.activeMission?.target?.id ?? player.activeMission?.mission?.targetId
  const resumeOtherMission = tutorialBlocked && !!player.activeMission
  const openLanderWorkshop = () => {
    if (!picked || !selectedLanderStep) return
    requestMissionBoardSite('free', picked.id)
    requestWorkshopStation('lander')
    onOpenWorkshop?.(selectedLanderStep.id, picked.id)
  }
  const openOutpostPlan = () => { setPlannerForOutpost(true); setPlannerForParts(false); setPlannerOpen(true) }
  const openPartsPlan = () => { setPlannerForParts(true); setPlannerForOutpost(false); setPlannerOpen(true) }
  const chooseLocationTarget = (target: Target) => {
    setPlannerOpen(false)
    setPlannerForOutpost(false)
    setPlannerForParts(false)
    chooseDestination(target.id)
    setMapView(mapViewForTarget(catalog.targets, target.id))
    setMoonParentId(moonParent(target.id) ?? null)
    setRunId(null)
  }
  useEffect(() => {
    if (initialRequestedTarget?.id) rememberMapSelection(selectionKey,initialRequestedTarget.id)
    clearMissionBoardTab()
  }, [])
  // Cloud/account hydration may reveal real work after mount. Never replace a
  // person’s explicit click (including an explicit return to the map).
  useEffect(() => {
    if (selectedExplicitly.current || !initialPickedId || initialPickedId===pickedId) return
    setPickedId(initialPickedId)
    setMapView(mapViewForTarget(catalog.targets,initialPickedId))
    setMoonParentId(moonParent(initialPickedId) ?? null)
  },[initialPickedId,catalog.targets,pickedId])

  const startStep = (step: ProgramStep) => {
    if (step.state === 'locked' || step.state === 'done') return
    onAccept(step.id)
  }

  const openEvent = (event: SkyBoardCard) => {
    // A paused chained shower still needs to open its next step (the retired
    // radio-meteors screen is routed through the event reader now).
    if (event.paused && !getShowerChain(event.id)) return
    if (event.id === 'leonids-2026' || event.id === 'geminids-2026') {
      if (event.status === 'upcoming') return
    }
    // SSL-831: a chained shower (Leonids) starts its run directly, then opens its receiver.
    const chain = getShowerChain(event.id)
    if (chain) {
      if (chainNextScreen(player, chain) === 'radio-meteors') {
        onOpenEvent(event.id)
        setEventNotice(event.id)
        setFocusedEventId(event.id)
        setMapEventOpen(false)
        rememberMissionBoardTab('events')
        setTab('events')
        return
      }
      const runId = getShower(chain.eventId)?.runMissionId
      if (runId && catalog.missions.some(mission => mission.id === runId)) { onAccept(runId); return }
    }
    // World Space Week cards open the contracts that earn their silver or gold badge.
    if (WSW_EVENT_IDS.includes(event.id)) {
      setContractEventFilter(event.id)
      rememberMissionBoardTab('contracts')
      setTab('contracts')
      return
    }
    if (event.id === 'orionids-2026' || event.id === 'draconids-2026' || event.id === 'leonids-2026' || event.id === 'geminids-2026') {
      // SSL-714: mission 2 (and listening on afterwards) happens on the community receiver, ORI-1.
      if (event.id === 'orionids-2026' && (player.orionidsEventStage ?? 0) >= 1) {
        setFocusedEventId(event.id)
        setEventNotice(event.id)
        return
      }
      // Existing archive purchases and participation remain valid; new archive access is not yet migrated.
      if (event.id === 'orionids-2026' && event.status === 'ended' && !orionidsRunAvailable(player, orionidsNow)) {
        return
      }
      // Orionids is its own event chain, not a filter over ordinary Free Run
      // cargo. Accept the shower mission directly so a user cannot click the
      // event and accidentally start a generic hydrogen haul instead.
      if (event.id === 'orionids-2026' && player.orionidsEventStage === 0 && catalog.missions.some(mission => mission.id === ORIONIDS_NIGHT_RUN_ID)) {
        onAccept(ORIONIDS_NIGHT_RUN_ID)
        return
      }
      setFocusedEventId(event.id)
      setEventNotice(event.id)
      return
    }
    setFocusedEventId(event.id)
    setEventNotice(event.id)
  }

  const signalColor = 'var(--ln-board-amber)'
  const atlasEventLink = events.spacetober.links.find(link => link.href === ATLAS_ORIONIDS_CHECKIN.href)
  const chooseTab = (next: MissionBoardTab) => {
    if (next === 'events' && !player.explorationUnlocked) return
    if (next !== 'contracts') setContractEventFilter(null)
    rememberMissionBoardTab(next)
    setTab(next)
  }

  const openLocationFromIndex = (targetId: string) => {
    setPlannerOpen(false)
    setPlannerForOutpost(false)
    setPlannerForParts(false)
    chooseDestination(targetId)
    setMapView(targetId === 'earth' ? 'inner' : mapViewForTarget(catalog.targets, targetId))
    setMoonParentId(moonParent(targetId) ?? null)
    setRunId(null)
    setContractEventFilter(null)
    rememberMissionBoardTab('free')
    setTab('free')
  }

  const openPlannerFromIndex = () => {
    if (!canPlanFreeFlight) return
    const mineTargets = plannerTargets(player, catalog, 'mine')
    const now = Date.now()
    const ready = mineTargets.find(target => {
      const ore = plannerMinerals(player, target, catalog, 'mine')[0] ?? ''
      return planQuote({ id: 'self-plan-draft', targetId: target.id, work: 'mine', mineral: ore, amount: 3, createdAt: now }, player, catalog).issues.length === 0
    })
    const target = ready ?? mineTargets[0]
    if (!target) { chooseTab('free'); return }
    openLocationFromIndex(target.id)
    setPlannerForOutpost(false)
    setPlannerForParts(false)
    setPlannerOpen(true)
  }

  const eventFilterName = contractEventFilter ? eventCards.find(card => card.id === contractEventFilter)?.name ?? contractEventFilter : null
  const contractCards = contractEventFilter
    ? visibleCards.filter(item => wswEventIdsForMission(item.mission).includes(contractEventFilter))
    : visibleCards
  const contractBlocked = contractEventFilter
    ? blockedOffers.filter(offer => wswEventIdsForMission(offer.mission).includes(contractEventFilter))
    : blockedOffers
  const targetOrder = (targetId: string) => catalog.targets.find(target => target.id === targetId)?.orbit ?? 999
  const contractGroupIds = [...new Set([
    ...contractCards.map(item => item.targetIds[0] ?? 'any'),
    ...contractBlocked.map(offer => offer.targetIds[0] ?? 'any'),
  ])].sort((a, b) => targetOrder(a) - targetOrder(b) || a.localeCompare(b))
  const storylineMap = new Map<string, ProgramStep[]>()
  for (const step of storylineSteps) {
    const locationId = agencyStepLocation(step, catalog.missions) ?? 'any'
    storylineMap.set(locationId, [...(storylineMap.get(locationId) ?? []), step])
  }
  const storylineGroups = [...storylineMap.entries()]
    .sort(([left], [right]) => (left === 'any' ? 1 : 0) - (right === 'any' ? 1 : 0) || targetOrder(left) - targetOrder(right) || left.localeCompare(right))

  if (mapEventOpen && liveMapEvent) return <article className={`${discoveryStyles.workspace} ${discoveryStyles.discoveryScene}`} data-testid="map-event-readout">
    <nav className={discoveryStyles.rail}><button type="button" className="ln-btn ln-btn--ghost ln-btn--icon" aria-label="Back to map" onClick={() => setMapEventOpen(false)}>‹</button></nav>
    <div className={discoveryStyles.discoverySpace}><div className={styles.eventWorld}><MapGlobe /></div></div>
    <section className={discoveryStyles.discoveryCopy} aria-live="polite">
      <span>Live · Earth orbit</span>
      <h1>{liveMapEvent.name}</h1>
      <p data-testid="map-event-objective">{liveMapEvent.steps?.find(step => step.state === 'next')?.label ?? liveMapEvent.blurb}</p>
      <p data-testid="map-event-result">{liveMapEvent.steps?.filter(step => step.state === 'done').length ?? 0} / {liveMapEvent.steps?.length ?? 1} activities complete · {liveMapEvent.rewardLabel}</p>
      <button type="button" disabled={liveMapEvent.paused && !getShowerChain(liveMapEvent.id)} className="ln-btn ln-btn--primary" data-testid="map-event-start" onClick={() => openEvent(liveMapEvent)}>{liveMapEvent.actionLabel}</button>
    </section>
  </article>

  if (anomalyId) {
    const arrived = !!selectedClaim && selectedClaim.finish <= anomalyNow
    const hits = selectedClaim?.hits ?? 0
    const working = arrived && !!selectedClaim?.challenge_start && !selectedClaim.collected && hits < 3
    const striking = arrived && !!selectedClaim && !selectedClaim.collected && hits < 3
    const ready = arrived && hits >= 3
    const samples = anomalyId ? Math.min(SAMPLE_MAX, sampled[anomalyId] ?? 0) : 0
    const payout = (selectedClaim?.amount ?? (selectedKind === 'comet' ? 100 : 150)) + samples * SAMPLE_BONUS
    const scanned = scanHits>=3 || !!selectedClaim
    if (!scanned && selectedAnomaly) {
      const target = { ...catalog.targets.find(target => target.type === 'asteroid')!, id: selectedAnomaly.id, name: selectedKind === 'comet' ? 'Comet' : 'Near-Earth asteroid' }
      return <LocationScan target={target} kind={selectedKind} player={player} onStart={onStartScan} onAimScan={onAimScan} onCapture={onCaptureScan} onResolve={onResolveScan} onSurveyMissionComplete={onSurveyMissionComplete} onClose={() => setAnomalyId(null)} onLaunchSatellite={targetId => onAccept('story-planet-scan-satellite-launch', targetId)} />
    }
    const tripMs = selectedKind==='comet' ? 300000 : 600000
    // A reserved share goes straight to the flight; the server clock decides when the ship is back.
    if (selectedClaim && !arrived) return <AnomalyFlight accent={player.agencyAccent ? accentColour(player, catalog.targets) : undefined} kind={selectedKind} anomalyId={anomalyId} sentAt={selectedClaim.sent ?? selectedClaim.finish-tripMs} finish={selectedClaim.finish} now={anomalyNow} samples={samples} sampleMax={SAMPLE_MAX} onSample={()=>addSample(anomalyId)} onBack={()=>{setAnomalyId(null);setAnomalyError('')}} />
    const status = selectedClaim?.collected ? (pocketFixture ? `${payout} francs collected · preview, nothing was saved.` : `${payout} francs added to your balance.`)
      : ready ? `Cargo secured. Collect your ${payout} francs${samples ? ` (includes ${samples} sample${samples===1?'':'s'})` : ''}.`
      : working ? strikeFeedback || 'Tap the target as the beam crosses the glowing pockets.'
      : striking ? 'Your ship is back. Secure three pockets to unlock the payout.'
      : selectedAnomaly ? (scanned ? `Scan complete · ${payout} francs for a ${tripMs/60000} min trip.` : `Scan the target: tap the pulsing ring (${scanHits}/3).`)
      : 'Target out of range.'
    return <section className={styles.pocketScreen} data-screen="timed-mining" aria-label="Timed mining">
      <header className={styles.pocketHeader}>
        <button type="button" className="ln-btn ln-btn--ghost" onClick={()=>{setAnomalyId(null);setAnomalyError('')}}>← Map</button>
        <div><strong>{selectedKind === 'comet' ? 'Comet' : 'Near-Earth asteroid'}</strong><span>{pocketFixture ? 'Isolated preview' : selectedAnomaly ? `${remaining(selectedAnomaly.expires-anomalyNow)} left · ${selectedAnomaly.left} shares left` : 'Target out of range'}</span></div>
        <span className={styles.pocketCount} aria-label={`${striking||ready ? hits : scanHits} of 3`}>{striking||ready ? hits : scanHits}/3</span>
      </header>
      {striking ? <button type="button" ref={pocketInput} className={styles.pocketCanvas} disabled={!working || anomalyBusy || !pocketReady}
        aria-label={selectedKind === 'comet' ? 'Capture gas' : 'Cut seam'} aria-describedby="pocket-instruction"
        onClick={()=>void actOnAnomaly(`${selectedClaim?.id}/strike`)}>
        <TakeOnPocket kind={selectedKind} seed={stableSeed(anomalyId)} start={selectedClaim?.challenge_start ?? 0}
          hits={hits} active={working} onReady={()=>setPocketReady(true)} onError={setAnomalyError}/>
      </button> : <div className={styles.pocketStage}>
        <TakeOnPocket kind={selectedKind} seed={stableSeed(anomalyId)} start={0}
          hits={selectedClaim ? 3 : scanHits} active={false} onReady={()=>setPocketReady(true)} onError={setAnomalyError}/>
      </div>}
      <footer className={styles.pocketControls}>
        <p id="pocket-instruction" aria-live="polite" data-testid="timed-mining-status">{status}</p>
        {anomalyError && <p role="alert">{anomalyError}</p>}
        {selectedClaim ? selectedClaim.collected ? <button type="button" className="ln-btn ln-btn--secondary" onClick={()=>setAnomalyId(null)}>Return to map</button>
          : ready ? <button className="ln-btn ln-btn--primary" disabled={anomalyBusy} onClick={()=>void actOnAnomaly(`${selectedClaim.id}/collect`,{samples})}>Collect {payout} francs</button>
          : working ? <span className={styles.pocketHint}>Tap target · Space / Enter when focused</span>
          : <button className="ln-btn ln-btn--primary" disabled={anomalyBusy || !pocketReady} onClick={()=>void actOnAnomaly(`${selectedClaim.id}/strike`)}>Begin mining</button>
          : <button className="ln-btn ln-btn--primary" disabled={anomalyBusy || !selectedAnomaly || !scanned || !pocketReady} onClick={()=>void actOnAnomaly(`${anomalyId}/send`)}>Send ship</button>}
      </footer>
    </section>
  }

  const scanAnomaly = anomalies.find(target => target.id === scanTarget)
  const scanningTarget = catalog.targets.find(target => target.id === scanTarget) ?? (scanAnomaly ? { ...catalog.targets.find(target => target.type === 'asteroid')!, id: scanAnomaly.id, name: scanAnomaly.type === 'comet' ? 'Comet' : 'Near-Earth asteroid' } : null)
  if (scanningTarget) return <LocationScan target={scanningTarget} kind={scanAnomaly?.type} player={player} onStart={onStartScan} onAimScan={onAimScan} onCapture={onCaptureScan} onResolve={onResolveScan} onSurveyMissionComplete={onSurveyMissionComplete} onLaunchSatellite={targetId => onAccept('story-planet-scan-satellite-launch', targetId)} onClose={() => { if (scanAnomaly) setAnomalyId(scanAnomaly.id); else chooseDestination(scanningTarget.id); setScanTarget(null) }} />

  const abortPenalty = Math.round((player.activeMission?.mission?.payout.francs ?? 0) * 0.1)
  const abortDescription = `Stop the current flight and return to Base? Unclaimed cargo and payout are lost.${abortPenalty > 0 ? ` A ${formatCurrency(abortPenalty)} penalty applies.` : ''} Delivered cargo and site stock stay on site.`
  // Once a habitat stands on the site, the standalone construction card is retired; the Outpost tab carries the next work.
  const constructionPanel = siteLanding && picked && !outpostEstablishedHere && <OutpostConstructionPanel key={JSON.stringify([picked.id, siteLanding.zone, localOnly, ownerId])} target={picked} zone={siteLanding.zone} guest={localOnly} owner={ownerId} receipts={player.deliveryReceipts} stash={player.stash} player={player} catalog={catalog} onSavePlan={onSavePlan} onAccept={onAccept} canAct={!player.activeMission} onPlan={!plannerOpen ? openPartsPlan : undefined} />
  const miningSettlementPanel = picked && pickedSiteId && pickedOutpost && supportsSolarField(picked.id)
    ? <MiningSettlementPanel key={pickedSiteId} target={picked} zone={pickedOutpost.zone} siteId={pickedSiteId} player={player} canAct={!player.activeMission} onStartRoverDispatch={onStartRoverDispatch} onIdleClientAction={onIdleClientAction} />
    : null
  const outpostPanel = picked && pickedOutpost && supportsSolarField(picked.id)
    ? <OutpostOperationsPanel key={`outpost-${pickedSiteId}`} target={picked} zone={pickedOutpost.zone} player={player} guest={localOnly} owner={ownerId} telescopeAvailable={telescopeLaunchAvailable} telescopeInFlight={telescopeFlightOpen} telescopeOwned={telescopeOwned} roverOnClientJob={!!pickedSiteId && Object.values(player.idleClientSites?.[pickedSiteId]?.jobs ?? {}).some(job => job.status === 'active' && job.roverId.startsWith('field-rover:'))} onChooseFollowUp={() => chooseTab('contracts')} onLaunchTelescope={telescopeLaunchAvailable ? () => onAccept(TRANSIT_TELESCOPE_MISSION_ID) : undefined} />
    : null
  return <div className={styles.scene} data-testid="mission-setup-scaffold" data-screen="missions" data-tab={tab}>
    <section className={styles.dispatch} style={{ '--signal': signalColor } as CSSProperties} data-testid="mission-board" aria-label="Mission board">
      <ScreenFrame surface="solar-system-map" scene={{ kind: 'solar-system-map', view: 'inner', selectedLocationId: pickedId }} chrome="floating">
      {tab === 'free' ? <div className={styles.mapLayout} data-mission-console={locationName ? 'open' : 'closed'}>
        <div className={styles.mapStage}>
      <GalaxyMap showOuterSystem={false} showAsteroidBelt={false} liveEvent={tab === 'free' && liveMapEvent ? { name: liveMapEvent.name, onOpen: () => setMapEventOpen(true) } : undefined} balance={player.francs} infrastructureTargets={[...Object.keys(player.probes ?? {}), ...Object.keys(player.remoteStorage ?? {})]} anomalies={pocketFixture ? liveAnomalies : []} onAnomaly={chooseAnomaly} anomalyNow={anomalyNow} targets={mapTargets} candidates={mapTargets.map(target => target.id)} mode={mapMode} shipTargets={[...(player.activeMission && (player.missionRunId || player.missionPhase) ? [player.activeMission.target?.id ?? player.activeMission.mission?.targetId] : []), ...(player.pausedMissionRuns ?? []).map(run => run.targetId)].filter((id): id is string => !!id)} view={mapView} locationOpen={tab === 'free' && !!locationName} selectParentsDirectly moonParentId={moonParentId} onOpenMoons={id => { setMapView('moons'); setMoonParentId(id); setPlannerOpen(false); selectedExplicitly.current=true; setPickedId(null); setRunId(null) }} onView={next => { setMapView(next); setPlannerOpen(false); selectedExplicitly.current=true; setPickedId(null); setRunId(null) }}
        selectedId={tab === 'free' && mapView !== 'moons' ? pickedId : null} onPick={id => {
          if (id === 'earth') onClose()
          else if (isInnerSystemBody(id)) { setPlannerOpen(false); chooseDestination(id); setRunId(null) }
        }} />
      {tab==='free' && <aside className={styles.anomalyTrips} aria-label="Active trips and scans">
        {player.activeScan && (isTrackedScan(player.activeScan.targetId) ? <button type="button" className="ln-btn ln-btn--secondary" onClick={() => setScanTarget(player.activeScan!.targetId)}>Resume location scan · {player.activeScan.readings ?? 0}/3</button> : <button type="button" className="ln-btn ln-btn--secondary" onClick={onCancelScan}>Clear expired target scan</button>)}
        {(pocketFixture ? claims : []).filter(c=>!c.collected).map(c=><button key={c.id} className="ln-btn ln-btn--secondary" onClick={()=>chooseAnomaly(c.anomaly)} aria-label={`Resume ${c.kind === 'comet' ? 'comet' : 'asteroid'} mining`}>{c.kind === 'comet' ? 'Comet' : 'Asteroid'} · {c.finish>anomalyNow?remaining(c.finish-anomalyNow):(c.hits ?? 0)>=3?'Haul ready':`${c.hits ?? 0}/3 pockets`}</button>)}
      </aside>}
        </div>
        <aside className={`${styles.missionConsole} mission-paper`} aria-label="Mission console">
          <nav className={styles.missionConsoleNav} aria-label="Mission board views" data-testid="mission-board-tools">
            <button type="button" aria-pressed={missionKind === 'client'} className={`ln-btn ln-btn--compact ${missionKind === 'client' ? 'ln-btn--primary' : 'ln-btn--ghost'} ${styles.missionConsoleNavButton}`} data-testid="mission-board-contracts" onClick={() => { setMissionKind('client'); if (!locationName || !pickedOutpost) chooseTab('contracts') }}>Client jobs</button>
            <button type="button" aria-pressed={missionKind === 'agency'} className={`ln-btn ln-btn--compact ${missionKind === 'agency' ? 'ln-btn--primary' : 'ln-btn--ghost'} ${styles.missionConsoleNavButton}`} data-testid="mission-board-storylines" onClick={() => { setMissionKind('agency'); if (!locationName) chooseTab('program') }}>Agency missions</button>
            {missionKind === 'agency' && locationName && <button type="button" className="ln-btn ln-btn--ghost ln-btn--compact" data-testid="all-agency-missions" onClick={()=>chooseTab('program')}>All agency missions</button>}
          </nav>
          {locationName && missionKind === 'client' && pickedOutpost && !plannerOpen ? <section className={styles.clientQuick} data-testid="location-client-jobs">
            <header><strong>{locationName} · {pickedOutpost.zone}</strong><button type="button" className="ln-btn ln-btn--ghost ln-btn--compact" onClick={()=>{selectedExplicitly.current=true;setPickedId(null);setRunId(null)}}>‹ Map</button></header>
            {miningSettlementPanel}
            {outpostPanel}
          </section> : locationName ? <LocationPanel
        player={player}
        catalog={catalog}
        picked={picked}
        pickedId={pickedId ?? ''}
        locationName={locationName}
        locationMoons={locationMoons}
        sourceMineralName={sourceMineralName}
        selectedLocationScanned={selectedLocationScanned}
        selectedLocationSurveyed={selectedLocationSurveyed}
        surfaceReady={surfaceReady}
        surfaceUnsupported={surfaceUnsupported}
        unsupportedReason={unsupportedReason}
        landerUnlocked={landerUnlocked}
        landerFitted={landerFitted}
        landedAtLocation={landedAtLocation}
        landingRecorded={landingRecorded}
        standaloneLandingRecorded={standaloneLandingRecorded}
        legacyLandingRecorded={legacyLandingRecorded}
        siteLanding={!!siteLanding}
        partsDelivered={partsDelivered}
        outpostBuilt={outpostBuilt}
        pickedReachable={pickedReachable}
        scanInProgressHere={scanInProgressHere}
        scanLaunched={scanLaunched}
        resumeOtherMission={resumeOtherMission}
        alternateLandingTarget={alternateLandingTarget}
        alternateLandingCharted={alternateLandingCharted}
        selectedFlybyStep={selectedFlybyStep}
        selectedOrbiterStep={selectedOrbiterStep}
        selectedLanderStep={selectedLanderStep}
        programSteps={programSteps}
        completedRuns={completedRuns}
        orbitalProbe={orbitalProbe}
        agencyCards={agencyCards}
        displayedClientCards={displayedClientCards}
        structuresHere={structuresHere}
        canPlanFreeFlight={canPlanFreeFlight}
        telescopeLaunchAvailable={telescopeLaunchAvailable}
        tutorialBlocked={tutorialBlocked}
        outpostQuote={outpostQuote}
        now={now}
        anomalyNow={anomalyNow}
        constructionPanel={constructionPanel}
        miningSettlementPanel={miningSettlementPanel}
        outpostPanel={outpostPanel}
        planner={plannerOpen && pickedId ? <LocationPlanner
          player={player}
          catalog={catalog}
          construction={plannerForParts}
          initialPlan={plannerForParts ? partsPlan : plannerForOutpost ? outpostPlan : undefined}
          initialTargetId={pickedId}
          planTarget={plannerForOutpost ? outpostPlan?.targetId : pickedId}
          onBack={() => { setPlannerOpen(false); setPlannerForOutpost(false); setPlannerForParts(false) }}
          onSave={plan => onSavePlan?.(plan)}
          onReview={onAccept}
          onScan={id => { setPlannerOpen(false); setPlannerForOutpost(false); setPlannerForParts(false); setScanTarget(id) }}
        /> : null}
        onBackToMap={() => { setPlannerOpen(false); selectedExplicitly.current=true; setPickedId(null); setRunId(null) }}
        onChooseLocationTarget={chooseLocationTarget}
        onClearSourceMineral={() => setSourceMineral(null)}
        onAccept={onAccept}
        onPickTarget={onPickTarget}
        onScanTarget={setScanTarget}
        onResumeCurrentMission={onResumeCurrentMission}
        onAbandonCurrentMission={onAbandonCurrentMission ? () => setConfirmingAbort(true) : undefined}
        onClose={onClose}
        onOpenLanderWorkshop={openLanderWorkshop}
        onOpenOutpostPlan={openOutpostPlan}
        onPlanMiningFlight={() => { setPlannerForOutpost(false); setPlannerForParts(false); setPlannerOpen(true) }}
        onLaunchTelescope={telescopeLaunchAvailable ? () => onAccept(TRANSIT_TELESCOPE_MISSION_ID) : undefined}
        onChooseTab={chooseTab}
      /> : <div className={styles.missionConsoleWelcome} data-testid={freshOpening ? 'map-first-scan-prompt' : undefined}>
        <span className={styles.missionConsoleWelcomeKicker}>{freshOpening ? 'Start here' : 'Solar system'}</span>
        <h2>{freshOpening ? 'Choose your first location' : 'Choose a location'}</h2>
        <p>{freshOpening ? 'Pick a location to scan.' : 'Pick a planet, moon or rock.'}</p>
      </div>}
        </aside>
      </div> : <div className={styles.consoleScene}>
        <div className={styles.consoleBackdrop} aria-hidden="true">
          <GalaxyMap targets={mapTargets} candidates={mapTargets.map(target => target.id)} mode="ambient" view="inner" onView={() => {}} />
        </div>
        <div className={`${styles.sheet} ${tab === 'events' ? styles.eventSheet : styles.indexSheet} mission-paper`}>
          {tab === 'events' && <button type="button" className={`ln-btn ln-btn--ghost ${styles.eventBack}`} data-testid="events-back-map" autoFocus onClick={() => chooseTab('free')}>‹ Back to map</button>}
          {tab === 'events' && <div className={styles.events} data-testid="mission-board-events">
            <nav className={styles.eventList} aria-label="Choose an event">
              {events.groups.map(group => <section key={group.status} aria-label={group.title} data-testid={`events-group-${group.status}`}>
                <h3>{group.title}</h3>
                {group.cards.map(item => <button type="button" key={item.id} className="ln-btn ln-btn--secondary" aria-pressed={item.id === event?.id} data-testid={`event-select-${item.id}`} onClick={() => setFocusedEventId(item.id)}>
                  <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4, width: '100%', whiteSpace: 'normal' }}>
                    <strong>{item.name}</strong><small>{item.earnedTier ? `${item.earnedTier} badge earned` : item.status === 'live' ? 'Live now' : item.status === 'upcoming' ? 'Coming soon' : 'Replay & rewards'}</small>
                  </span>
                </button>)}
              </section>)}
            </nav>
            <div className={styles.eventDetail} aria-live="polite">
            {event && <article key={event.id} className={styles.eventCard} data-event-focused="true" data-testid={event.id === 'orionids-2026' ? 'events-orionids' : `events-card-${event.id}`}>
                  <div className={styles.eventArt} aria-hidden="true"><SkyBanner kind={bannerKind(event.id)} /></div>
                  <div className={styles.eventBody}>
                    <div className={styles.eventTitle}><h3>{event.name}</h3><EventStatus card={event} /></div>
                    <p className={styles.eventReward}>{event.rewardLabel}</p>
                    {event.steps && <>
                      <p className={styles.eventBlurb} data-testid={`event-blurb-${event.id}`}>{event.blurb}</p>
                      <ol className={styles.eventSteps} data-testid={`event-steps-${event.id}`}>
                        {event.steps.map(step => <li key={step.label} data-state={step.state}>{step.label}</li>)}
                      </ol>
                    </>}
                    <EventSpecials eventId={event.id} player={player} onStart={special => {
                      const target = catalog.targets.find(t => t.id === special.targetId)
                      if (target) { onAccept(special.id); onPickTarget?.(target.id) }
                    }} />
                    {event.id === 'orionids-2026' && <p className={styles.eventReward} data-testid="orionids-local-window">{localOrionids.location.city ?? localOrionids.location.timeZone}: best {formatViewingWindow(localOrionids.best, localOrionids.location.timeZone)} · moon-free {formatViewingWindow(localOrionids.moonFree, localOrionids.location.timeZone)}</p>}
                    {eventNotice === event.id && <p className={styles.eventNotice} role="status" data-testid="event-notice">{event.status === 'ended' ? `${event.name} has ended. Its event window is closed.` : event.id === 'leonids-2026' || event.id === 'geminids-2026' ? `${event.name}: ${event.actionLabel}. You can still watch the sky and browse past event rewards.` : `${event.name}: ${event.actionLabel}.`}</p>}
                    <button type="button" disabled={event.paused || event.status === 'upcoming' || (event.id === 'orionids-2026' && event.status === 'ended' && !orionidsRunAvailable(player, orionidsNow))} className={`ln-btn ln-btn--primary ${styles.eventAction}`} data-testid={`event-action-${event.id}`} onClick={() => openEvent(event)}>{event.paused ? event.actionLabel : event.status === 'upcoming' ? 'Opens soon' : event.actionLabel}</button>
                  </div>
                </article>}
            {event?.id === 'orionids-2026' && (isOrionidsWindow(orionidsNow) || orionidsArchiveUnlocked(player) || heldFragments(player.stash) > 0 || (player.orionidsFragments?.caught ?? 0) > 0) && (
              <details className={styles.fragmentBench} data-testid="orionids-fragments"><summary>Fragment rewards</summary>
                <p>HELD {heldFragments(player.stash)} · CAUGHT {player.orionidsFragments?.caught ?? 0} · REDEEMED {player.orionidsFragments?.redeemed ?? 0}</p>
                {player.badges?.['orionids-looked-up'] && <p data-testid="orionids-looked-up">LOOKED UP · {player.badges['orionids-looked-up'].tier.toUpperCase()}</p>}
                <p data-testid="orionids-fireball-progress">FIREBALL {heldFragments(player.stash)} / {FRAGMENTS_PER_FIREBALL}</p>
                <div className={styles.fragmentActions}>
                  <button type="button" className={`ln-btn ln-btn--secondary ${styles.eventAction}`} data-testid="orionids-redeem" disabled={heldFragments(player.stash) < FRAGMENT_REDEEM_BATCH} onClick={onRedeemFragments}>REDEEM {FRAGMENT_REDEEM_BATCH}</button>
                  {heldFragments(player.stash) >= FRAGMENTS_PER_FIREBALL && (
                    <button type="button" className={`ln-btn ln-btn--secondary ${styles.eventAction}`} data-testid="orionids-combine" onClick={onCombineFragments}>MAKE FIREBALL</button>
                  )}
                </div>
              </details>
            )}
            {event?.id === 'orionids-2026' && atlasEventLink && <a className={styles.eventAtlas} href={atlasEventLink.href} target="_blank" rel="noreferrer">{atlasEventLink.label}</a>}
            </div>
          </div>}
          {tab !== 'events' && <div className={styles.indexSheetBody} data-testid={tab === 'contracts' ? 'mission-board-contracts' : 'mission-board-storylines'}>
            <button type="button" className={`ln-btn ln-btn--ghost ${styles.eventBack}`} data-testid="index-back-map" autoFocus onClick={() => chooseTab('free')}>‹ Back to map</button>
            {tab === 'contracts' ? <>
              <div className={styles.consoleHead}>
                <div><span className={styles.consoleKicker}>Mission console</span><h1>Client jobs</h1></div>
                <span className={styles.consoleCount}>{Object.keys(player.outposts ?? {}).filter(id => !!idleOrder(id)).length} local sites</span>
              </div>
              {clientsLocked && <p className={styles.consoleNote} role="status" data-testid="contracts-outpost-locked">Build an outpost to unlock client contracts.</p>}
              {contractEventFilter && <div className={styles.indexFilter} data-testid={`event-contract-filter-${contractEventFilter}`} role="status">
                <strong>{eventFilterName} · silver badge missions</strong>
                <span>Fly a matching mission to earn the badge.</span>
                <button type="button" className="ln-btn ln-btn--ghost" onClick={() => setContractEventFilter(null)}>Show all contracts</button>
              </div>}
              {!clientsLocked && <p className={styles.consoleNote}>Client work is now near your outpost. Station a rover, fit its drill, scan, and send it to mine automatically.</p>}
              {Object.entries(player.outposts ?? {}).filter(([siteId]) => !!idleOrder(siteId)).map(([siteId, outpost]) => {
                const target = catalog.targets.find(t => t.id === outpost.targetId)
                return target ? <section className={styles.indexGroup} key={siteId} data-testid={`client-site-${siteId}`}><h2>{target.name} · {outpost.zone}</h2><MiningSettlementPanel siteId={siteId} target={target} zone={outpost.zone} player={player} canAct={!player.activeMission} onStartRoverDispatch={onStartRoverDispatch} onIdleClientAction={onIdleClientAction}/></section> : null
              })}
              {contractGroupIds.length === 0 && <p className={styles.consoleNote}>No other contracts match this view today.{canPlanFreeFlight && <> <button type="button" className="ln-btn ln-btn--secondary" onClick={openPlannerFromIndex}>Plan a mining flight</button></>}</p>}
              {contractGroupIds.map(targetId => {
                const targetName = targetId === 'any' ? 'Any location' : catalog.targets.find(target => target.id === targetId)?.name ?? targetId
                const groupCards = contractCards.filter(item => (item.targetIds[0] ?? 'any') === targetId)
                const groupBlocked = contractBlocked.filter(offer => (offer.targetIds[0] ?? 'any') === targetId)
                return <section key={targetId} className={styles.indexGroup} data-testid={`contract-group-${targetId}`}>
                  <h2>{targetName}<small>{groupCards.length} open{groupBlocked.length > 0 ? ` · ${groupBlocked.length} blocked` : ''}</small></h2>
                  <div className={styles.indexGrid}>
                    {groupCards.map(item => {
                      const wswMark = contractWswMark(item.mission, player.badges, now)
                      const cargo = Object.entries(item.mission.requires.minerals).map(([id, amount]) => `${amount} ${catalog.minerals[id]?.name ?? id}`).join(' + ')
                      return <article key={item.mission.id} className={styles.indexCard} data-testid={`contract-card-${item.mission.id}`}>
                        <span className={styles.locationIcon} data-kind={contractGroup(item.mission)}><MissionGlyph mission={item.mission} /></span>
                        <div className={styles.indexCopy}>
                          <strong>{item.mission.title}</strong>
                          <small>{item.client?.name ?? 'Agency'} · {formatCurrency(item.displayPayout, { compact: true })}{wswMark ? ` · ${wswMark.label}` : ''}</small>
                          {cargo && <span className={styles.cargoChip}>{cargo}</span>}
                        </div>
                        <div className={styles.indexActions}>
                          {targetId !== 'earth' && targetId !== 'any' && <button type="button" className="ln-btn ln-btn--secondary" data-testid={`contract-open-${item.mission.id}`} onClick={() => openLocationFromIndex(targetId)}>Open</button>}
                          <button type="button" className="ln-btn ln-btn--primary" data-testid={`contract-select-${item.mission.id}`} disabled={!item.unlocked || tutorialBlocked} onClick={() => { onAccept(item.mission.id, item.targetIds[0]) }}>{item.unlocked ? 'Select' : 'Locked'}</button>
                        </div>
                        <details><summary>Details</summary><p>{item.mission.brief}</p>{!item.unlocked && item.lockedDetail && <p>{item.lockedDetail}</p>}</details>
                      </article>
                    })}
                    {groupBlocked.map(offer => <article key={offer.mission.id} className={styles.indexCard} data-locked="true" data-testid={`contract-blocked-${offer.mission.id}`}>
                      <span className={styles.locationIcon} data-kind={contractGroup(offer.mission)}><MissionGlyph mission={offer.mission} /></span>
                      <div className={styles.indexCopy}>
                        <strong>{offer.mission.title}</strong>
                        <small>{catalog.clients[offer.mission.client ?? '']?.name ?? offer.mission.client ?? 'Client'}</small>
                        <span className={styles.cargoChip}>{offer.reason}</span>
                      </div>
                      <div className={styles.indexActions}><button type="button" className="ln-btn ln-btn--secondary" disabled>Unavailable</button></div>
                      <details><summary>Details</summary><p>{offer.mission.brief}</p><p>{offer.reason}</p></details>
                    </article>)}
                  </div>
                </section>
              })}
            </> : <>
              <div className={styles.consoleHead}>
                <div><span className={styles.consoleKicker}>Next actions</span><h1>Agency missions</h1></div>
                <button type="button" className="ln-btn ln-btn--secondary ln-btn--compact" data-testid="mission-board-special-events" onClick={()=>chooseTab('events')}>Special events</button>
              </div>
              {storylineGroups.map(([locationId, groupSteps]) => {
                const targetName = locationId === 'any' ? 'Self-directed flights' : locationId === 'earth' ? 'Earth' : catalog.targets.find(target => target.id === locationId)?.name ?? locationId
                return <section key={locationId} className={styles.indexGroup} data-testid={`storyline-group-${locationId}`}>
                  <h2>{targetName}</h2>
                  <div className={styles.indexGrid}>
                    {groupSteps.map(step => {
                      const done = step.state === 'done'
                      return <article key={step.id} className={styles.indexCard} data-testid={`storyline-step-${step.id}`}>
                        <span className={styles.locationIcon} data-kind={step.kind === 'instrument' ? 'exploration' : 'mining'}><StepGlyph kind={step.kind} /></span>
                        <div className={styles.indexCopy}><strong>{step.title}</strong><small>{STEP_STATE_LABEL[step.state]}</small></div>
                        <div className={styles.indexActions}>
                          {locationId !== 'any' && locationId !== 'earth' && <button type="button" className="ln-btn ln-btn--secondary" data-testid={`storyline-open-${step.id}`} onClick={() => openLocationFromIndex(locationId)}>Open</button>}
                          {step.kind === 'instrument' && !done && <button type="button" className="ln-btn ln-btn--primary" data-testid={`storyline-select-${step.id}`} disabled={step.state === 'locked' || tutorialBlocked} onClick={() => startStep(step)}>{step.state === 'locked' ? 'Locked' : 'Select'}</button>}
                          {step.kind !== 'instrument' && <button type="button" className="ln-btn ln-btn--primary" data-testid={`storyline-plan-${step.id}`} onClick={openPlannerFromIndex}>Plan</button>}
                        </div>
                      </article>
                    })}
                  </div>
                </section>
              })}
            </>}
          </div>}
        </div>
      </div>}
      </ScreenFrame>
      {confirmingAbort && onAbandonCurrentMission && <ActionConfirmBar eyebrow="Active flight" title="Abort mission" description={abortDescription} confirmLabel="Abort mission" onConfirm={() => { setConfirmingAbort(false); onAbandonCurrentMission() }} onDismiss={() => setConfirmingAbort(false)} />}
    </section>
  </div>
}
