'use client'


import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import dynamic from 'next/dynamic'
import { outpostMissionPlan, plannerTargets, plannerMinerals, planQuote, constructionShipments, constructionPartsDelivered, CONSTRUCTION_PARTS_REQUIREMENTS, type MissionPlan } from '@/lib/mission-planner'
import { BUILDER_SLOTS, asLoadout } from '@/lib/launchpad/rocketBuilder'
import { workshopParts, workshopPartPrice } from '@/lib/launchpad/workshop'
import { supportsSolarField } from '@/lib/takeon/solarField'
import { accentColour } from '@/lib/launchpad/workshop'
import AnomalyFlight from '@/components/game/screens/AnomalyFlight'
import TakeOnPocket from '@/components/takeon/TakeOnPocket'
import { stableSeed } from '@/lib/data/biomes'
import { pbLandnam } from '@/lib/pb-landnam'
import { agencyReachOrbit, agencyRocket, agencyTargets, canAgencyReachTarget } from '@/lib/rockets'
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
import { MiningSettlementPanel } from './MiningSettlementPanel'
import { solarFieldId } from '@/lib/takeon/SolarFieldSync'
import styles from './MissionBoard.module.css'
import discoveryStyles from './control-station/ControlStationConsole.module.css'
import { formatViewingWindow, localSkyEventWindow, ORIONIDS_EPHEMERIS } from '@/lib/data/sky-event-window'
import TakeonBodyPlaceholder from './screens/TakeonBodyPlaceholder'
import LocationScan from './screens/LocationScan'
import { terrainLookForTarget } from '@/lib/takeon/terrainColour'
import { agencyStepLocation } from '@/lib/location-missions'
import { missionTypePrimer } from '@/lib/data/mission-primers'
import type { Mission } from '@/lib/data/types'
import { flybyComplete, locationScanned, surveyScanned, scanInstrumentLaunched } from '@/lib/systems/SurveyScanSystem'
import { hasFlybyMission, locationStage, missionLocationGate, orbiterComplete, surfaceLandingComplete } from '@/lib/mission-order'
import { moonParent } from '@/lib/solar-moons'
import { nextStep } from '@/lib/next-step'

const MissionPlannerScreen = dynamic(() => import('@/components/game/screens/MissionPlannerScreen'))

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
  onClose: () => void
  onOpenWorkshop?: (missionId: string, targetId: string) => void
  onSavePlan?: (plan: MissionPlan) => void
  onStartRoverDispatch?: (vehicleId: string) => void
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

const STEP_KIND_LABEL: Record<ProgramStep['kind'], string> = { instrument: 'Instrument', mining: 'Mining', prospecting: 'Prospecting', focus: 'Focus' }
const STEP_STATE_LABEL: Record<ProgramStep['state'], string> = { done: 'Done', current: 'Next up', available: 'Open', locked: 'Locked' }

function StepGlyph({ kind }: { kind: ProgramStep['kind'] }) {
  if (kind === 'mining' || kind === 'prospecting' || kind === 'focus') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18h16M8 18l2-8h4l2 8M10 10V7h4v3" /></svg>
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16c3-1 5-5 8-12 3 7 5 11 8 12" /><circle cx="12" cy="16" r="2" /><path d="M8 20h8" /></svg>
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

/** Authored map coordinates are logical scene units, normalized independently for landscape and portrait. */
const MAP_COORDINATE_SYSTEM = {
  landscape: { width: 1000, height: 560 },
  portrait: { width: 560, height: 820 },
} as const
type MapPoint = { x: number; y: number }
type ResponsiveMapPoint = MapPoint & { portrait: MapPoint }
const mapPoint = (landscape: MapPoint, portrait: MapPoint): ResponsiveMapPoint => ({
  x: landscape.x / MAP_COORDINATE_SYSTEM.landscape.width * 100,
  y: landscape.y / MAP_COORDINATE_SYSTEM.landscape.height * 100,
  portrait: {
    x: portrait.x / MAP_COORDINATE_SYSTEM.portrait.width * 100,
    y: portrait.y / MAP_COORDINATE_SYSTEM.portrait.height * 100,
  },
})

// Solar-system overview positions; actual route links are drawn only for live ships or infrastructure.
const SYSTEM_CHAIN = ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] as const
const SYSTEM_WIDE: Record<string, { x: number; y: number }> = {
  sun: { x: 5, y: 50 }, mercury: { x: 14, y: 64 }, venus: { x: 23, y: 38 }, earth: { x: 33, y: 60 }, mars: { x: 44, y: 38 },
  jupiter: { x: 56, y: 60 }, saturn: { x: 68, y: 38 }, uranus: { x: 80, y: 60 }, neptune: { x: 92, y: 38 },
}
const SYSTEM_TALL: Record<string, { x: number; y: number }> = {
  sun: { x: 18, y: 14 }, mercury: { x: 50, y: 14 }, venus: { x: 82, y: 14 }, earth: { x: 82, y: 46 }, mars: { x: 50, y: 46 },
  jupiter: { x: 18, y: 46 }, saturn: { x: 18, y: 80 }, uranus: { x: 50, y: 80 }, neptune: { x: 82, y: 80 },
}
const SUN = SYSTEM_WIDE.sun
const EARTH_POS = SYSTEM_WIDE.earth
const SYSTEM_POSITIONS = SYSTEM_WIDE
const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
// Anomaly slots are tied to the authored chart positions. Slots draw nothing until a target spawns.
export const ANOMALY_SLOTS = (['venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus'] as const).map((from, slot) => {
  const to = SYSTEM_CHAIN[SYSTEM_CHAIN.indexOf(from) + 1]
  const w = mid(SYSTEM_WIDE[from], SYSTEM_WIDE[to])
  const t = mid(SYSTEM_TALL[from], SYSTEM_TALL[to])
  return { slot, x: w.x, y: w.y, vx: t.x, vy: t.y }
})
const BELT_POS = { x: 50, y: 17 }
const BELT_TALL = { x: 50, y: 63 }
const isGasGiant = (t: { type: string; orbit: number }) => t.type !== 'asteroid' && t.orbit > 4
const STAR_TINTS = ['#ecebe8', '#ecebe8', '#bcd2ff', '#ffd9e6', '#d9c8ff', '#b9eaf5']

function spread(id: string): number {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return ((h % 1000) / 1000) * 2 - 1
}

function lcg(seed: number) {
  let s = seed
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
}

const STARS = (() => {
  const rand = lcg(7)
  return Array.from({ length: 210 }, () => ({
    x: rand() * 100, y: rand() * 100, size: 0.8 + rand() * 1.5, glow: 0.2 + rand() * 0.6,
    tint: STAR_TINTS[Math.floor(rand() * STAR_TINTS.length)],
    depth: Math.floor(rand() * 3),
    twinkle: 3 + rand() * 8,
  }))
})()

// Distant systems give the solar map the depth of a real navigation chart.
// They are visual background only; the foreground planet controls remain the
// authoritative destinations and keep their existing hit targets.
const DEEP_FIELD = (() => {
  const rand = lcg(2197)
  const clusters = [
    { x: 8, y: 22, count: 9, spreadX: 11, spreadY: 17 },
    { x: 30, y: 46, count: 11, spreadX: 16, spreadY: 20 },
    { x: 53, y: 23, count: 10, spreadX: 15, spreadY: 17 },
    { x: 73, y: 64, count: 12, spreadX: 18, spreadY: 18 },
    { x: 96, y: 36, count: 9, spreadX: 12, spreadY: 25 },
  ]
  return clusters.flatMap(cluster => Array.from({ length: cluster.count }, () => ({
    x: Math.max(1, Math.min(99, cluster.x + (rand() * 2 - 1) * cluster.spreadX)),
    y: Math.max(3, Math.min(97, cluster.y + (rand() * 2 - 1) * cluster.spreadY)),
    size: rand() > 0.88 ? 0.26 + rand() * 0.18 : 0.08 + rand() * 0.12,
  })))
})()

const NEBULA_CLOUDS = Array.from({ length: 8 }, (_, index) => ({ id: index, x: 5 + (index * 37) % 90, y: 8 + (index * 53) % 84, hue: [28, 340, 42, 185][index % 4], size: 22 + (index * 13) % 25 }))

const SCENE_SUN = mapPoint({ x: 505, y: 300 }, { x: 285, y: 330 })
const REGION_EARTH_POS = mapPoint({ x: 575, y: 165 }, { x: 165, y: 435 })
const EARTH_MOON_POS = mapPoint({ x: 700, y: 315 }, { x: 415, y: 565 })
const INNER_LAYOUT: Record<string, ResponsiveMapPoint> = {
  mercury: mapPoint({ x: 125, y: 165 }, { x: 120, y: 135 }),
  venus: mapPoint({ x: 345, y: 425 }, { x: 425, y: 270 }),
  mars: mapPoint({ x: 875, y: 425 }, { x: 250, y: 700 }),
}
const OUTER_LAYOUT: Record<string, ResponsiveMapPoint> = {
  jupiter: mapPoint({ x: 175, y: 185 }, { x: 150, y: 160 }),
  saturn: mapPoint({ x: 390, y: 430 }, { x: 420, y: 315 }),
  uranus: mapPoint({ x: 655, y: 165 }, { x: 155, y: 525 }),
  neptune: mapPoint({ x: 875, y: 420 }, { x: 425, y: 695 }),
}
const MAP_SUN = SCENE_SUN
const mainMoon = (targets: Target[]) => targets.find(target => target.id === 'moon') ?? targets.find(target => target.id === 'luna')
const BELT_FIELD = (() => {
  const rand = lcg(53)
  return Array.from({ length: 32 }, () => ({ x: 4 + rand() * 92, y: 14 + rand() * 56, size: 3 + rand() * 7, glow: 0.15 + rand() * 0.35 }))
})()

/** A stable, schematic field; positions do not imply current orbital locations. */
function beltLayout(list: Target[]): Record<string, { x: number; y: number }> {
  const places: Record<string, { x: number; y: number }> = {
    bennu: { x: 18, y: 31 }, itokawa: { x: 48, y: 20 }, eros: { x: 75, y: 32 },
    ryugu: { x: 33, y: 48 }, vesta: { x: 66, y: 52 }, psyche: { x: 17, y: 69 },
    ceres: { x: 47, y: 77 }, lutetia: { x: 67, y: 72 },
  }
  return Object.fromEntries(list.map(t => [t.id, places[t.id] ?? {
    x: 15 + (spread(`${t.id}x`) + 1) * 35,
    y: 20 + (spread(`${t.id}y`) + 1) * 30,
  }]))
}

function regionLayout(list: Target[], view: 'inner' | 'outer'): Record<string, ResponsiveMapPoint> {
  const anchors = view === 'inner' ? INNER_LAYOUT : OUTER_LAYOUT
  const columns = Math.max(2, Math.ceil(Math.sqrt(list.length * 1.3)))
  const rows = Math.max(1, Math.ceil(list.length / columns))
  return Object.fromEntries(list.map((target, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    const jitterX = spread(`${target.id}:x`) * 28
    const jitterY = spread(`${target.id}:y`) * 24
    const landscape = {
      x: 110 + (column / Math.max(1, columns - 1)) * 780 + jitterX,
      y: 105 + (row / Math.max(1, rows - 1)) * 350 + jitterY,
    }
    const portrait = {
      x: 100 + (row / Math.max(1, rows - 1)) * 360 + jitterY,
      y: 135 + (column / Math.max(1, columns - 1)) * 530 + jitterX,
    }
    return [target.id, anchors[target.id] ?? mapPoint(landscape, portrait)]
  }))
}

const shortName = (name: string) => name.replace(/^\d+\s+/, '')

function MapGlobe({ target }: { target?: Target }) {
  const body = target ?? { id: 'earth', type: 'planet' as const }
  return <i className={styles.gxPlanet} data-planet={body.id}>
    <TakeonBodyPlaceholder target={body} />
    <b className={styles.gxPlanetLight} aria-hidden="true" />
  </i>
}

interface Anomaly { id: string; type: 'asteroid'|'comet'; slot: number; expires: number; left: number }
/** Samples picked up on the flight; each adds francs to the payout. The server applies the same cap. */
const SAMPLE_BONUS = 10
const SAMPLE_MAX = 5
const SAMPLES_KEY = 'landnam:anomaly-samples'
const readSamples = (): Record<string, number> => { try { return JSON.parse(window.localStorage.getItem(SAMPLES_KEY) ?? '{}') } catch { return {} } }

interface AnomalyClaim { id: string; anomaly: string; collected: boolean; finish: number; sent?: number; amount: number; kind: string; hits?: number; challenge_start?: number }
const remaining = (ms: number) => { const seconds=Math.max(0,Math.ceil(ms/1000)); return seconds>=3600 ? `${Math.floor(seconds/3600)}h ${Math.floor(seconds%3600/60)}m` : `${Math.floor(seconds/60)}m ${seconds%60}s` }


interface GalaxyMapProps {
  targets: Target[]
  mode: MapMode
  view: MapView
  onView: (view: MapView) => void
  stops?: string[]
  candidates?: string[]
  selectedId?: string | null
  onPick?: (id: string) => void
  locationOpen?: boolean
  selectParentsDirectly?: boolean
  moonParentId?: string | null
  onOpenMoons?: (id: string) => void
  shipTargets?: string[]
  infrastructureTargets?: string[]
  balance?: number
  anomalies?: Anomaly[]
  onAnomaly?: (id: string) => void
  anomalyNow?: number
  liveEvent?: { name: string; onOpen: () => void }
  showOuterSystem?: boolean
  showAsteroidBelt?: boolean
}

/** The whole screen: sun, orbits, planets and an asteroid belt you can zoom into. Controls are drawn over it. */
export function GalaxyMap({ targets, mode, view, onView, stops = [], candidates, selectedId = null, onPick, locationOpen = false, selectParentsDirectly = false, moonParentId = null, onOpenMoons, shipTargets = [], infrastructureTargets = [], balance = 0, anomalies = [], onAnomaly, anomalyNow = Date.now(), liveEvent, showOuterSystem = true, showAsteroidBelt = true }: GalaxyMapProps) {
  const [localTime, setLocalTime] = useState('')
  useEffect(() => {
    const update = () => setLocalTime(new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(new Date()))
    update()
    const timer = window.setInterval(update, 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const mapRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const map = mapRef.current
    if (!map || mode !== 'pick') return
    const centerMap = () => {
      const center = view === 'system' ? SYSTEM_POSITIONS[selectedId ?? '']?.x ?? EARTH_POS.x : 42
      map.scrollLeft = Math.max(0, map.scrollWidth * center / 100 - map.clientWidth / 2)
    }
    centerMap()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(centerMap)
    observer.observe(map)
    return () => observer.disconnect()
  }, [view, mode, selectedId])
  const lit = new Set([...stops, ...(candidates ?? []), ...(selectedId ? [selectedId] : [])])
  const pickable = mode === 'pick'
  const real = targets.filter(t => t.type !== 'exoplanet')
  const pickFilter = mode === 'pick' && candidates !== undefined
  const candidateIds = new Set(candidates ?? [])
  const pickTargets = pickFilter ? real.filter(target => candidateIds.has(target.id)) : real
  const planets = pickTargets.filter(t => t.type !== 'asteroid' && !moonParent(t.id))
  const earthMoon = mainMoon(pickTargets)
  const moons = pickTargets.filter(t => moonParent(t.id) === moonParentId)
  const parent = planets.find(t => t.id === moonParentId)
  const asteroids = pickTargets.filter(t => t.type === 'asteroid')
  const shownPlanets = mode === 'route' ? planets.filter(t => lit.has(t.id)) : planets
  const shownAsteroids = mode === 'route' ? asteroids.filter(t => lit.has(t.id)) : asteroids
  const innerPlanets = planets.filter(t => t.orbit <= 4)
  const outerPlanets = planets.filter(t => t.orbit > 4)
  const belt = beltLayout(asteroids)
  const inner = regionLayout(innerPlanets, 'inner')
  const outer = regionLayout(outerPlanets, 'outer')
  const litAsteroid = asteroids.find(t => lit.has(t.id))
  const anchor = BELT_POS
  const planetPos = (t: Target) => SYSTEM_POSITIONS[t.id] ?? { x: 48 + spread(t.id) * 30, y: 48 + spread(`${t.id}y`) * 25 }
  const pos = (t: Target) => {
    const parentId = moonParent(t.id)
    const parentTarget = planets.find(planet => planet.id === parentId)
    return t.type === 'asteroid' ? anchor : parentId === 'earth' ? EARTH_POS : planetPos(parentTarget ?? t)
  }
  const style = (p: MapPoint | ResponsiveMapPoint, v?: MapPoint) => ({ left: `${p.x}%`, top: `${p.y}%`, ...('portrait' in p ? { '--px': `${p.portrait.x}%`, '--py': `${p.portrait.y}%` } : {}), ...(v ? { '--vx': `${v.x}%`, '--vy': `${v.y}%` } : {}) }) as CSSProperties
  const line = (pts: { x: number; y: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ')
  const views: { id: Exclude<MapView, 'system' | 'moons'>; unlocked: boolean }[] = [
    { id: 'inner', unlocked: true },
    { id: 'outer', unlocked: showOuterSystem },
    { id: 'belt', unlocked: showAsteroidBelt },
  ]
  const chooseLocation = (id: string) => {
    // Enter a planet's system first; a second click on the planet or a moon
    // selects that location. Other map consumers can still select directly.
    if (!selectParentsDirectly && id !== 'earth' && view !== 'moons' && onOpenMoons && real.some(body => moonParent(body.id) === id)) {
      onOpenMoons(id)
      return
    }
    onPick?.(id)
  }
  const node = (t: Target, p: { x: number; y: number }, label: string, v?: { x: number; y: number }) => pickable
    ? <button key={t.id} type="button" className={styles.gxNode}
      data-lit={lit.has(t.id) || undefined} data-selected={t.id === selectedId || undefined} data-route={stops.includes(t.id) || undefined}
      style={style(p, v)} aria-label={t.name} aria-pressed={t.id === selectedId} data-testid={`map-node-${t.id}`} onClick={() => chooseLocation(t.id)}>
      <MapGlobe target={t} /><span>{label}</span>
    </button>
    : <div key={t.id} className={`${styles.gxNode} ${styles.gxStaticNode}`}
      data-lit={lit.has(t.id) || undefined} data-route={stops.includes(t.id) || undefined}
      style={style(p, v)} aria-label={t.name} data-testid={`map-node-${t.id}`}>
      <MapGlobe target={t} /><span>{label}</span>
    </div>
  const earth = (p: { x: number; y: number }, v?: { x: number; y: number }) => pickable
    ? <button type="button" className={styles.gxNode} data-home data-selected={selectedId === 'earth' || undefined} style={style(p, v)} aria-label="Earth" aria-pressed={selectedId === 'earth'} data-testid="map-node-earth" onClick={() => chooseLocation('earth')}><MapGlobe /><span>Earth</span></button>
    : <div className={`${styles.gxNode} ${styles.gxStaticNode}`} data-home style={style(p, v)} aria-label="Earth"><MapGlobe /><span>Earth</span></div>
  return <div ref={mapRef} className={styles.gx} data-view={view} data-mode={mode} data-location-open={locationOpen || undefined} data-testid="galaxy-map" tabIndex={pickable ? 0 : undefined} aria-label={pickable ? "Space map. Scroll to explore, or Tab to a destination." : undefined} aria-hidden={mode === 'ambient' || undefined}>
    <div className={styles.mapSpace}>
    <div className={styles.gxNebula} aria-hidden="true">{NEBULA_CLOUDS.map(cloud => <i key={cloud.id} style={{ left: `${cloud.x}%`, top: `${cloud.y}%`, width: `${cloud.size}%`, height: `${cloud.size * .7}%`, '--nebula-hue': cloud.hue } as CSSProperties} />)}</div>
    {pickable && <nav className={styles.mapViews} aria-label="Solar system map views">
      {views.map(({ id, unlocked }) => <button key={id} type="button" data-testid={`map-view-${id}`} aria-pressed={view === id} disabled={!unlocked} onClick={() => onView(id)}>
        <span className={styles.mapViewLong}>{id === 'inner' ? 'Inner system' : id === 'outer' ? 'Outer system' : 'Asteroid belt'}</span>
        <span className={styles.mapViewShort}>{id === 'inner' ? 'Inner system' : id === 'outer' ? 'Outer' : 'Belt'}</span>
        {!unlocked ? ' · Locked' : ''}
      </button>)}
    </nav>}
    {STARS.map((s, i) => <i key={i} className={styles.gxStar} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.size, height: s.size, opacity: s.glow, background: s.tint, color: s.tint }} />)}
    <svg className={styles.gxConstellation} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <g>
        {DEEP_FIELD.map((star, index) => <g key={index}>
          <circle className={styles.gxSystemGlow} cx={star.x} cy={star.y} r={star.size * 3.4} />
          <circle className={styles.gxSystemCore} cx={star.x} cy={star.y} r={star.size} />
        </g>)}
      </g>
    </svg>
    {view === 'system' ? <>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {mode === 'pick' && shipTargets.map((id, index) => {
          const target = real.find(body => body.id === id)
          if (!target) return null
          const destination = pos(target)
          const parentId = moonParent(target.id)
          const uprightPositions: Record<string, { x: number; y: number }> = {
            mercury: { x: 18, y: 16 }, venus: { x: 60, y: 16 }, mars: { x: 60, y: 28 },
          }
          const host = planets.find(body => body.id === (parentId ?? target.id))
          const uprightDestination = target.type === 'asteroid' ? { x: 18, y: 42 } : host && isGasGiant(host) ? { x: 18, y: 54 } : uprightPositions[parentId ?? target.id] ?? { x: 18, y: 28 }
          const ship = (path: string, className: string) => <g className={`${styles.gxShip} ${className}`} aria-label={`Ship toward ${target.name}`}>
            <path d="M-1.1,-0.65 L1.4,0 L-1.1,0.65 L-0.6,0 Z" />
            <animateMotion dur={`${14 + index * 3}s`} repeatCount="indefinite" rotate="auto" path={path} />
          </g>
          return <g key={`${id}-${index}`}>
            {ship(line([EARTH_POS, destination]), styles.gxShipWide)}
            {ship(line([{ x: 18, y: 28 }, uprightDestination]), styles.gxShipPortrait)}
          </g>
        })}
        {mode !== 'ambient' && [...new Set([...shipTargets, ...infrastructureTargets])].map(id => {
          const target = real.find(body => body.id === id)
          return target ? <path key={`infra-${id}`} d={line([EARTH_POS, pos(target)])} className={shipTargets.includes(id) ? styles.gxRoute : styles.gxInfrastructure} /> : null
        })}
      </svg>
      <i className={styles.gxSun} style={style(SUN, SYSTEM_TALL.sun)} aria-label="Sol" />
      {anomalies.length>0 && <span className={styles.anomalyCount} data-testid="map-live-targets" role="status">{anomalies.length} live {anomalies.length===1?'target':'targets'}</span>}
      {anomalies.map(a => { const p = ANOMALY_SLOTS[a.slot]; return p && <button key={a.id} type="button" className={styles.anomalyNode} data-slot={a.slot} style={style(p, { x: p.vx, y: p.vy })} onClick={()=>onAnomaly?.(a.id)} aria-label={`${a.type}, ${remaining(a.expires-anomalyNow)} left`}><span>{a.type==='comet'?'☄':'◆'}</span><small>{remaining(a.expires-anomalyNow)}</small></button> })}
      {mode !== 'ambient' && <>
        {earth(EARTH_POS, SYSTEM_TALL.earth)}
        {pickable && liveEvent && <button type="button" className={styles.liveEventMarker} style={style(EARTH_POS, SYSTEM_TALL.earth)} data-testid="map-live-event" aria-label={`${liveEvent.name} · live at Earth orbit`} onClick={liveEvent.onOpen}><span className={styles.liveEventName}>{liveEvent.name} · </span>Live</button>}
        {shownPlanets.map(t => node(t, planetPos(t), t.name, SYSTEM_TALL[t.id]))}
        <button type="button" className={styles.gxBelt} data-lit={litAsteroid ? true : undefined} style={style(anchor, BELT_TALL)} data-testid="map-belt" disabled={!showAsteroidBelt} onClick={() => onView('belt')}>
          <i /><span>Asteroid belt{!showAsteroidBelt ? ' · Locked' : ''}<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5M10.5 8v5M8 10.5h5" /></svg></span>
        </button>
        <aside className={styles.mapTelemetry} aria-label="Account and local time"><span><small>Balance</small><strong>{formatCurrency(balance, { compact: true })}</strong></span><span><small>Local time</small><time>{localTime || '—'}</time></span></aside>
      </>}
    </> : view === 'moons' ? <>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <ellipse cx="42" cy="44" rx="27" ry="24" className={styles.gxRing} />
        <ellipse cx="42" cy="44" rx="38" ry="32" className={styles.gxRegion} />
      </svg>
      {moonParentId === 'earth' ? earth({ x: 42, y: 44 }) : parent && node(parent, { x: 42, y: 44 }, parent.name)}
      {moons.map((moon, index) => {
        const angle = -0.8 + index * Math.PI * 2 / Math.max(moons.length, 1)
        return node(moon, { x: 42 + Math.cos(angle) * 27, y: 44 + Math.sin(angle) * 24 }, shortName(moon.name))
      })}
      <span className={styles.gxRegionLabel} style={{ left: '50%', top: '84%' }}>{parent?.name ?? 'Earth'} · moons</span>
      <button type="button" className={styles.gxBack} onClick={() => onView(parent?.orbit && parent.orbit > 4 ? 'outer' : 'inner')} data-testid="map-back" aria-label="Back to system map"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6 9 12l6 6" /></svg><span className={styles.gxBackLabel}>System map</span></button>
    </> : view === 'belt' ? <>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <ellipse cx="31" cy="39" rx="22" ry="25" className={styles.gxRegion} />
        <ellipse cx="68" cy="38" rx="25" ry="25" className={styles.gxRegion} />
        <ellipse cx="52" cy="66" rx="26" ry="19" className={styles.gxRegion} />
      </svg>
      {asteroids.length > 0 && BELT_FIELD.map((r, i) => <i key={i} className={styles.gxRock} style={{ ...style(r), width: r.size, height: r.size, opacity: r.glow }} />)}
      <span className={styles.gxRegionLabel} style={{ left: '50%', top: '91%' }}>{asteroids.length > 0 ? 'Reachable asteroid locations' : 'No reachable asteroid locations'}</span>
      {shownAsteroids.map(t => node(t, belt[t.id], shortName(t.name)))}
      {mode !== 'ambient' && <button type="button" className={styles.gxBack} onClick={() => onView('inner')} data-testid="map-back" aria-label="Back to system map"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6 9 12l6 6" /></svg><span className={styles.gxBackLabel}>System map</span></button>}
    </> : <>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {mode !== 'ambient' && view === 'inner' && [...new Set([...shipTargets, ...infrastructureTargets])].map(id => {
          const target = real.find(body => body.id === id)
          const positions = view === 'inner' ? inner : outer
          const destination = target?.id === 'earth' ? REGION_EARTH_POS : target && (positions[target.id] ?? positions[moonParent(target.id) ?? ''])
          return destination ? <path key={`infra-${id}`} d={line([REGION_EARTH_POS, destination])} className={shipTargets.includes(id) ? styles.gxRoute : styles.gxInfrastructure} /> : null
        })}
      </svg>
      <i className={styles.gxSun} style={style(SCENE_SUN)} />
      {view === 'inner' && earth(REGION_EARTH_POS)}
      {view === 'inner' && pickable && liveEvent && <button type="button" className={styles.liveEventMarker} style={style(REGION_EARTH_POS)} data-testid="map-live-event" aria-label={`${liveEvent.name} · live at Earth orbit`} onClick={liveEvent.onOpen}><span className={styles.liveEventName}>{liveEvent.name} · </span>Live</button>}
      {(view === 'inner' ? innerPlanets : outerPlanets).map(target => node(target, (view === 'inner' ? inner : outer)[target.id], target.name))}
      {view === 'inner' && earthMoon && node(earthMoon, EARTH_MOON_POS, earthMoon.name)}
      <aside className={styles.mapTelemetry} aria-label="Account and local time"><span><small>Balance</small><strong>{formatCurrency(balance, { compact: true })}</strong></span><span><small>Local time</small><time>{localTime || '—'}</time></span></aside>
      <span className={styles.gxRegionLabel} style={{ left: '50%', top: '77%' }}>{view === 'inner' ? 'Inner system' : outerPlanets.length ? 'Reachable outer planets' : 'No reachable outer destinations'}</span>
    </>}
    </div>
  </div>
}

const EVENT_BANNERS = {
  orionids: '/game/assets/events/banners/orionids.png',
  comet: '/game/assets/events/banners/draconids.png',
  saturn: '/game/assets/events/banners/saturn.png',
  rocket: '/game/assets/events/banners/rocket.png',
  moon: '/game/assets/events/banners/moon.png',
} as const

/** SSL-699: a pick for mining, a crane hook for construction, a lens for exploration. */
function ContractGroupGlyph({ group }: { group: ContractGroup }) {
  if (group === 'construction') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V6h14M4 6l4-3M18 6v5M15 11h6M18 11v3a2 2 0 1 1-2 2" /></svg>
  if (group === 'exploration') return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6" /><path d="M14.5 14.5 20 20M10 7v6M7 10h6" /></svg>
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20 14 10M11 5c4-2 8 0 9 4-3-2-6-2-9 0zM11 5l3 5" /></svg>
}

function MissionGlyph({ mission }: { mission: Mission }) {
  const payload = mission.payload
  if (payload?.type === 'rover') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16h14l-2-6H8l-3 6ZM10 10V7h4v3M12 7V4M4 19h16" /><circle cx="7" cy="19" r="2" /><circle cx="17" cy="19" r="2" /></svg>
  if (payload?.type === 'satellite' || payload?.type === 'deep-space-survey') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 9 6 6-3 3-6-6zM6 12 3 9l3-3 3 3M15 15l3 3 3-3-3-3M14 5c3 0 5 2 5 5M14 2c5 0 8 3 8 8" /></svg>
  if (mission.survey?.scanRequired || mission.tag === 'SCIENCE') return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4M9 12l2 2 4-4" /></svg>
  if (mission.deliveryTargetId) return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h11v9H3zM14 11h4l3 3v3h-7M6 8V5h5v3" /><circle cx="7" cy="19" r="2" /><circle cx="18" cy="19" r="2" /></svg>
  return <ContractGroupGlyph group={contractGroup(mission)} />
}

function MissionAtAGlance({ mission }: { mission: Mission }) {
  const primer = missionTypePrimer(mission)
  const minerals = Object.entries(mission.requires.minerals)
  return <div className={styles.missionAtAGlance}><span>{primer.label}</span><span>{primer.steps.join('  ›  ')}</span>{minerals.length > 0 && <span>{minerals.map(([id, amount]) => `${amount} ${id}`).join(' · ')}</span>}</div>
}

function ProgramStepFallback({ step }: { step: ProgramStep }) {
  const telescope = /telescope/i.test(`${step.id} ${step.title}`)
  const satellite = /satellite|probe/i.test(`${step.id} ${step.title}`)
  const label = telescope ? 'Space telescope' : satellite ? 'Orbital deployment' : STEP_KIND_LABEL[step.kind]
  return <><span className={styles.locationIcon} data-kind="exploration">{telescope
    ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 14 11-8 3 4-11 8zM16 6l2-2 3 4-2 2M10 17l2 4M7 21h10" /></svg>
    : satellite ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 9 6 6-3 3-6-6zM6 12 3 9l3-3 3 3M15 15l3 3 3-3-3-3M14 5c3 0 5 2 5 5" /></svg>
    : <StepGlyph kind={step.kind} />}</span><div><strong>{step.title}</strong><small>{STEP_STATE_LABEL[step.state]}</small><div className={styles.missionAtAGlance}><span>{label}</span>{(telescope || satellite) && <span>Launch › Deploy › Return</span>}</div></div></>
}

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
          {special.state === 'open' && <button type="button" data-testid={`special-start-${special.id}`} onClick={() => onStart(special)}>Start</button>}
        </li>)}
      </ul>
    </details>
  )
}

export default function MissionBoard({
  catalog, player, localOnly = false, ownerId, initialPlan, cards, onAccept, onClose, onOpenWorkshop, onOpenEvent, onPickTarget, onStartScan, onAimScan, onCaptureScan, onResolveScan, onSurveyMissionComplete, onCancelScan, onSavePlan,
  onResumeCurrentMission, onRedeemFragments, onCombineFragments, onCreditFrancs, onStartRoverDispatch, tutorialBlocked, onboardingComplete, onSceneChange,
}: MissionBoardProps) {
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
  const visibleCards = useMemo(() => clientsLocked ? cards.filter(card => !card.client) : cards, [cards, clientsLocked])
  const [mapEventOpen, setMapEventOpen] = useState(false)
  const [focusedEventId, setFocusedEventId] = useState(() => pendingMissionBoardEvent())
  const [eventNotice, setEventNotice] = useState<string | null>(null)
  const [contractEventFilter, setContractEventFilter] = useState<string | null>(null)
  const [requestedSite] = useState(() => pendingMissionBoardSite())
  // "Find aluminium" and other build shortfalls open the Free run map on the places that hold that mineral.
  const [sourceMineral, setSourceMineral] = useState<string | null>(() => pendingMissionBoardMineral())
  const [tab, setTab] = useState<MissionBoardTab>(() => {
    const requested = pendingMissionBoardTab()
    return requested === 'events' && player.explorationUnlocked ? requested : 'free'
  })
  const { now, orionidsNow } = boardClock()
  const localOrionids = useMemo(() => localSkyEventWindow(ORIONIDS_EPHEMERIS, player.skyEventLocation), [player.skyEventLocation])
  const allSteps = useMemo(() => programChain(catalog, player, now), [catalog, player, now])
  const steps = useMemo(() => allSteps.filter(step => step.kind !== 'mining' && step.kind !== 'prospecting' && step.kind !== 'focus'), [allSteps])
  const storylineSteps = useMemo(() => canPlanFreeFlight ? allSteps : allSteps.filter(step => step.kind === 'instrument'), [allSteps, canPlanFreeFlight])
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
    return ids
  }, [visibleCards, catalog, freeRuns, player, steps])
  const requestedTargetId = requestedSite?.targetId ?? initialPlan?.targetId
  const mineralSources = useMemo(() => sourceMineral
    ? catalog.targets.filter(t => isMapBody(t) && mapReachableIds.has(t.id) && t.minerals.includes(sourceMineral)).sort((a, b) => a.orbit - b.orbit)
    : [], [catalog.targets, mapReachableIds, sourceMineral])
  const initialRequestedTarget = requestedTargetId ? catalog.targets.find(target => target.id === requestedTargetId) : undefined
  const freshOpening = !player.planetScanSatelliteLaunchedAt && !player.activeScan
    && (player.completedMissions?.length ?? 0) === 0
    && Object.keys(player.chartedBodies ?? {}).length === 0 && Object.keys(player.probes ?? {}).length === 0
  const guideTargetId = freshOpening ? undefined : nextStep(player).targetId
  const guideTarget = guideTargetId ? catalog.targets.find(target => target.id === guideTargetId) : undefined
  const initialPickedId = (initialRequestedTarget && isMapBody(initialRequestedTarget) ? initialRequestedTarget.id : null) ?? (guideTarget && isMapBody(guideTarget) ? guideTarget.id : null) ?? (pendingMissionBoardTab() === 'program' ? 'earth' : null) ?? mineralSources[0]?.id ?? null
  const [pickedId, setPickedId] = useState<string | null>(initialPickedId)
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
  const blockedOffers = player.explorationUnlocked && !clientsLocked ? blockedBoardOffers(catalog, player, shownOfferIds) : []
  const blockedHere = pickedId ? blockedOffers.filter(offer => offer.targetIds.includes(pickedId)) : []
  // A run tied to one body (a probe's targeted run) is offered only there.
  const mapMode: MapMode = tab === 'free' ? 'pick' : 'ambient'
  const mapTargets = sourceMineral ? mineralSources : catalog.targets.filter(isMapBody)
  const sourceMineralName = sourceMineral ? catalog.minerals[sourceMineral]?.name ?? sourceMineral : null
  const selectedLocationScanned = !!picked && locationScanned(player, picked.id)
  const selectedLocationSurveyed = !!picked && surveyScanned(player, picked.id)
  const scanLaunched = scanInstrumentLaunched(player)
  const scanInProgressHere = !!picked && player.activeScan?.targetId === picked.id
  const pickedReachable = !!picked && canAgencyReachTarget(player, picked)
  const agencyRocketName = agencyRocket(player).name
  const agencyOrbitReach = agencyReachOrbit(player)
  const surfaceReady = !!picked && locationStage(player, picked.id, hasFlybyMission(catalog, picked.id)) === 'surface'
  const surfaceUnavailable = picked?.id === 'venus'
    ? 'Venus surface work is locked: no pressure-rated landing kit is available in the Workshop yet.'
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
  const partsAmount = Math.min(Math.max(1, (CONSTRUCTION_PARTS_REQUIREMENTS[partsMineral] ?? 1) - (deliveredParts[partsMineral] ?? 0)), player.stash?.[partsMineral] ?? 1)
  const partsPlan: MissionPlan | undefined = picked && player.landedSites?.[picked.id] ? { id: 'self-plan-parts-draft', targetId: picked.id, work: 'deliver', mineral: partsMineral, amount: partsAmount, createdAt: 0, zone: player.landedSites[picked.id].zone } : undefined
  const partsDelivered = !!picked && !!player.landedSites?.[picked.id] && constructionPartsDelivered(player, picked.id, player.landedSites[picked.id].zone)
  // Before a chart, the flyby is the only program step this location may offer.
  const allProgramSteps = selectedLocationScanned ? locationSteps : locationFlybySteps
  const programSteps = allProgramSteps.filter(step => step.state !== 'done')
  const completedProgramSteps = allProgramSteps.filter(step => step.state === 'done')
  const completedAtLocation = picked ? (player.completedMissions ?? []).filter(record => record.targetId === picked.id) : []
  const selectedFlybyStep = picked ? locationStepsUnfiltered.find(step => step.id === `flyby-${picked.id}`) : undefined
  const selectedOrbiterStep = picked ? locationStepsUnfiltered.find(step => step.id === `orbiter-${picked.id}`) : undefined
  const selectedLanderStep = picked ? locationStepsUnfiltered.find(step => step.id === `lander-${picked.id}`) : undefined
  const landedAtLocation = !!picked && !!player.hasLanded && (player.activeMission?.target?.id === picked.id || player.activeMission?.mission?.targetId === picked.id)
  const landingRecorded = !!picked && surfaceLandingComplete(player, picked.id)
  const standaloneLandingRecorded = !!picked && Number.isFinite(player.landedSites?.[picked.id]?.landedAt) && (player.landedSites?.[picked.id]?.landedAt ?? 0) > 0
  const siteLanding = picked && standaloneLandingRecorded ? player.landedSites?.[picked.id] : undefined
  const pickedSiteId = picked && standaloneLandingRecorded ? solarFieldId(picked.id, player.landedSites![picked.id].zone) : null
  const pickedOutpost = pickedSiteId ? player.outposts?.[pickedSiteId] : undefined
  const legacyLandingRecorded = landingRecorded && !standaloneLandingRecorded
  const alternateLandingTarget = picked ? plannerTargets(player, catalog, 'mine')
    .find(target => target.id !== picked.id && target.id !== 'venus' && supportsSolarField(target.id)) : undefined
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
    setPickedId(target.id)
    setMapView(mapViewForTarget(catalog.targets, target.id))
    setMoonParentId(moonParent(target.id) ?? null)
    setRunId(null)
  }
  const explorationStatus = !selectedLocationScanned ? 'Uncharted' : landingRecorded ? 'Surface explored' : picked && orbiterComplete(player, picked.id) ? 'Orbit established' : picked && flybyComplete(player, picked.id) ? 'Flyby complete' : 'Charted'
  const availableMissionCount = selectedLocationScanned
    ? locationSteps.filter(step => step.state === 'available' || step.state === 'current').length
      + agencyCards.filter(item => item.unlocked).length
      + clientCards.filter(item => item.unlocked).length
    : 0
  const locationMissionCount = programSteps.length + agencyCards.length + displayedClientCards.length + blockedHere.length
  const locationPanelWidth = (selectedLocationScanned && availableMissionCount >= 4) || locationMissionCount >= 4
    ? 'min(58vw, 760px)'
    : selectedLocationScanned ? 'min(46vw, 560px)' : 'min(420px, calc(100vw - 56px))'

  useEffect(() => clearMissionBoardTab(), [])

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
    setPickedId(targetId)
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
    <nav className={discoveryStyles.rail}><button type="button" aria-label="Back to map" onClick={() => setMapEventOpen(false)}>‹</button></nav>
    <div className={discoveryStyles.discoverySpace}><div className={styles.eventWorld}><MapGlobe /></div></div>
    <section className={discoveryStyles.discoveryCopy} aria-live="polite">
      <span>Live · Earth orbit</span>
      <h1>{liveMapEvent.name}</h1>
      <p data-testid="map-event-objective">{liveMapEvent.steps?.find(step => step.state === 'next')?.label ?? liveMapEvent.blurb}</p>
      <p data-testid="map-event-result">{liveMapEvent.steps?.filter(step => step.state === 'done').length ?? 0} / {liveMapEvent.steps?.length ?? 1} activities complete · {liveMapEvent.rewardLabel}</p>
      <button type="button" disabled={liveMapEvent.paused && !getShowerChain(liveMapEvent.id)} className={discoveryStyles.discoveryAction} data-testid="map-event-start" onClick={() => openEvent(liveMapEvent)}>{liveMapEvent.actionLabel}</button>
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
        <button type="button" onClick={()=>{setAnomalyId(null);setAnomalyError('')}}>← Map</button>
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
        {selectedClaim ? selectedClaim.collected ? <button type="button" onClick={()=>setAnomalyId(null)}>Return to map</button>
          : ready ? <button disabled={anomalyBusy} onClick={()=>void actOnAnomaly(`${selectedClaim.id}/collect`,{samples})}>Collect {payout} francs</button>
          : working ? <span className={styles.pocketHint}>Tap target · Space / Enter when focused</span>
          : <button disabled={anomalyBusy || !pocketReady} onClick={()=>void actOnAnomaly(`${selectedClaim.id}/strike`)}>Begin mining</button>
          : <button disabled={anomalyBusy || !selectedAnomaly || !scanned || !pocketReady} onClick={()=>void actOnAnomaly(`${anomalyId}/send`)}>Send ship</button>}
      </footer>
    </section>
  }

  const scanAnomaly = anomalies.find(target => target.id === scanTarget)
  const scanningTarget = catalog.targets.find(target => target.id === scanTarget) ?? (scanAnomaly ? { ...catalog.targets.find(target => target.type === 'asteroid')!, id: scanAnomaly.id, name: scanAnomaly.type === 'comet' ? 'Comet' : 'Near-Earth asteroid' } : null)
  if (scanningTarget) return <LocationScan target={scanningTarget} kind={scanAnomaly?.type} player={player} onStart={onStartScan} onAimScan={onAimScan} onCapture={onCaptureScan} onResolve={onResolveScan} onSurveyMissionComplete={onSurveyMissionComplete} onLaunchSatellite={targetId => onAccept('story-planet-scan-satellite-launch', targetId)} onClose={() => { if (scanAnomaly) setAnomalyId(scanAnomaly.id); else setPickedId(scanningTarget.id); setScanTarget(null) }} />

  const constructionPanel = siteLanding && picked && <OutpostConstructionPanel key={JSON.stringify([picked.id, siteLanding.zone, localOnly, ownerId])} target={picked} zone={siteLanding.zone} guest={localOnly} owner={ownerId} receipts={player.deliveryReceipts} canAct={!player.activeMission} onPlan={!plannerOpen ? openPartsPlan : undefined} />
  const miningSettlementPanel = picked && pickedSiteId && pickedOutpost && supportsSolarField(picked.id)
    ? <MiningSettlementPanel key={pickedSiteId} target={picked} zone={pickedOutpost.zone} siteId={pickedSiteId} player={player} canAct={!player.activeMission} onLoadRover={!plannerOpen ? openOutpostPlan : undefined} onStartRoverDispatch={onStartRoverDispatch} />
    : null
  return <div className={styles.scene} data-testid="mission-setup-scaffold" data-screen="missions" data-tab={tab}>
    <section className={styles.dispatch} style={{ '--signal': signalColor, '--location-width': locationPanelWidth } as CSSProperties} data-testid="mission-board" aria-label="Mission board">
      <ScreenFrame surface="solar-system-map" scene={{ kind: 'solar-system-map', view: 'inner', selectedLocationId: pickedId }} chrome="floating">
      <GalaxyMap liveEvent={tab === 'free' && liveMapEvent ? { name: liveMapEvent.name, onOpen: () => setMapEventOpen(true) } : undefined} balance={player.francs} infrastructureTargets={[...Object.keys(player.probes ?? {}), ...Object.keys(player.remoteStorage ?? {})]} anomalies={player.explorationUnlocked ? liveAnomalies : []} onAnomaly={chooseAnomaly} anomalyNow={anomalyNow} targets={mapTargets} candidates={mapTargets.map(target => target.id)} mode={mapMode} shipTargets={[...(player.activeMission && (player.missionRunId || player.missionPhase) ? [player.activeMission.target?.id ?? player.activeMission.mission?.targetId] : []), ...(player.pausedMissionRuns ?? []).map(run => run.targetId)].filter((id): id is string => !!id)} view={mapView} locationOpen={tab === 'free' && !!locationName} selectParentsDirectly moonParentId={moonParentId} onOpenMoons={id => { setMapView('moons'); setMoonParentId(id); setPlannerOpen(false); setPickedId(null); setRunId(null) }} onView={next => { setMapView(next); setPlannerOpen(false); setPickedId(null); setRunId(null) }}
        selectedId={tab === 'free' && mapView !== 'moons' ? pickedId : null} onPick={id => {
          if (id === 'earth') onClose()
          else { setPlannerOpen(false); setPickedId(id); setRunId(null) }
        }} />
      {tab === 'free' && !locationName && freshOpening && <section className={styles.mapPrompt} role="status" data-testid="map-first-scan-prompt"><strong>Choose your first location</strong><span>Pick any location your rocket can reach, then launch the scanning satellite to chart it. Charting opens flyby, orbiter, lander and outpost missions.</span></section>}
      {tab === 'free' && <nav className={styles.mapTools} aria-label="Mission board views" data-testid="mission-board-tools">
        <button type="button" className={styles.eventsCorner} data-testid="mission-board-contracts" onClick={() => chooseTab('contracts')}>All contracts <span aria-hidden="true">{visibleCards.length}</span></button>
        <button type="button" className={styles.eventsCorner} data-testid="mission-board-storylines" onClick={() => chooseTab('program')}>Storylines <span aria-hidden="true">{storylineSteps.length}</span></button>
        {player.explorationUnlocked && <button type="button" className={styles.eventsCorner} data-testid="mission-board-special-events" onClick={() => chooseTab('events')}>Special events <span aria-hidden="true">{eventCards.length}</span></button>}
      </nav>}
      {tab==='free' && <aside className={styles.anomalyTrips} aria-label="Active trips and scans">
        {player.activeScan && (isTrackedScan(player.activeScan.targetId) ? <button type="button" onClick={() => setScanTarget(player.activeScan!.targetId)}>Resume location scan · {player.activeScan.readings ?? 0}/3</button> : <button type="button" onClick={onCancelScan}>Clear expired target scan</button>)}
        {claims.filter(c=>!c.collected).map(c=><button key={c.id} onClick={()=>chooseAnomaly(c.anomaly)} aria-label={`Resume ${c.kind === 'comet' ? 'comet' : 'asteroid'} mining`}>{c.kind === 'comet' ? 'Comet' : 'Asteroid'} · {c.finish>anomalyNow?remaining(c.finish-anomalyNow):(c.hits ?? 0)>=3?'Haul ready':`${c.hits ?? 0}/3 pockets`}</button>)}
      </aside>}
      {tab === 'free' ? (locationName ? <article className={styles.locationPanel} data-exploration={selectedLocationScanned ? 'charted' : 'uncharted'} data-testid="mission-board-solar">
        <header className={styles.dockHead}>{locationName && <div className={styles.locationWorld}><MapGlobe target={picked ?? undefined} /></div>}<div className={styles.dockWho}>
          <span className={styles.explorationLabel} data-testid="location-progress-label">EXPLORATION · {explorationStatus}</span><h2>{locationName ?? 'Choose a location'}</h2>
        </div>{locationName && <button type="button" className={styles.clearFilter} aria-label="Back to map" onClick={() => { setPlannerOpen(false); setPickedId(null); setRunId(null) }}>Back to map</button>}</header>
        {locationMoons.length > 0 && <div className={styles.locationMoons} data-testid="location-moons">
          <span>Moons</span>
          {locationMoons.map(moon => <button type="button" key={moon.id} data-testid={`location-moon-${moon.id}`} onClick={() => chooseLocationTarget(moon)}>{shortName(moon.name)}</button>)}
        </div>}
        {sourceMineralName && <p className={styles.dockBrief}>Showing locations with {sourceMineralName}. <button type="button" onClick={() => setSourceMineral(null)}>Show all locations</button></p>}

        {plannerOpen && pickedId ? <div className={styles.locationPlanner} data-testid="mission-planner-open" data-plan-target={plannerForOutpost ? outpostPlan?.targetId : pickedId}>{plannerForParts && constructionPanel}<MissionPlannerScreen embedded construction={plannerForParts} player={player} catalog={catalog} initialPlan={plannerForParts ? partsPlan : plannerForOutpost ? outpostPlan : undefined} initialTargetId={pickedId} onBack={() => { setPlannerOpen(false); setPlannerForOutpost(false); setPlannerForParts(false) }} onSave={plan => onSavePlan?.(plan)} onReview={onAccept} onScan={id => { setPlannerOpen(false); setPlannerForOutpost(false); setPlannerForParts(false); setScanTarget(id) }} /></div> : locationName && picked && <div className={styles.locationMissions}>
          {constructionPanel}
          {miningSettlementPanel}
          <section className={styles.locationProgression} aria-label={`${locationName} progress`} data-testid="location-next-action">
            <h3>Scan · flyby · orbiter · lander · outpost</h3>
            <ol className={styles.locationProgressSteps} aria-label="Outpost progression">
              <li data-state={selectedLocationScanned ? 'done' : 'current'}>Scan <small>{selectedLocationScanned ? 'Charted' : 'Next'}</small></li>
              <li data-state={flybyComplete(player, picked.id) ? 'done' : selectedLocationScanned ? 'current' : 'locked'}>Flyby <small>{flybyComplete(player, picked.id) ? 'Complete' : selectedLocationScanned ? 'Next' : 'After scan'}</small></li>
              <li data-state={orbiterComplete(player, picked.id) ? 'done' : flybyComplete(player, picked.id) ? 'current' : 'locked'}>Orbiter <small>{orbiterComplete(player, picked.id) ? 'Stable orbit' : flybyComplete(player, picked.id) ? 'Next' : 'After flyby'}</small></li>
              <li data-state={surfaceUnsupported ? 'unsupported' : landedAtLocation || landingRecorded ? 'done' : surfaceReady ? 'current' : 'locked'}>Lander <small>{surfaceUnsupported ? 'Unsupported' : landedAtLocation || landingRecorded ? 'Landed' : !surfaceReady ? 'After orbit' : !landerUnlocked ? `Locked · ${Math.min(2, player.missionsDone)}/2 missions` : !landerFitted ? 'Unlocked · not fitted' : 'Lander fitted'}</small></li>
              <li data-state={surfaceUnsupported ? 'unsupported' : outpostBuilt ? 'done' : standaloneLandingRecorded ? 'current' : landedAtLocation ? 'current' : 'locked'}>Parts & outpost <small>{surfaceUnsupported ? 'Unsupported' : outpostBuilt ? 'Built' : siteLanding ? 'See site stock' : standaloneLandingRecorded ? partsDelivered ? 'Parts delivered' : 'Send parts' : landedAtLocation ? 'Build at site' : 'After touchdown'}</small></li>
            </ol>
            <p role="status" data-testid="location-next-summary">
              {resumeOtherMission ? 'Finish or resume your current flight first.'
                : landedAtLocation && !outpostBuilt ? 'Touchdown complete. Resume the rover field, use Open site construction, place a habitat foundation, then choose and power the habitat.'
                : outpostBuilt ? 'Your first outpost is built. Client missions are now available.'
                : standaloneLandingRecorded ? partsDelivered ? `Construction parts reached the ${picked.name} prime site. Open site construction to place the habitat foundation.` : `Touchdown recorded at ${picked.name} · prime site. Send construction parts here before assembling an outpost.`
                : !selectedLocationScanned ? player.activeScan && isTrackedScan(player.activeScan.targetId) && player.activeScan.targetId !== picked.id
                  ? `The current scan is still at ${catalog.targets.find(target => target.id === player.activeScan?.targetId)?.name ?? player.activeScan.targetId}. Resume it before charting ${locationName}.`
                  : !pickedReachable && !scanInProgressHere ? `Out of reach for your ${agencyRocketName}: it reaches orbit ${agencyOrbitReach}, and ${picked.name} needs orbit ${picked.orbit}. Choose a closer location or research a larger hull.`
                  : 'Chart this location to unlock its flyby, orbiter, lander and outpost missions.'
                : !surfaceReady ? selectedFlybyStep && !flybyComplete(player, picked.id) ? selectedFlybyStep.lockLine ?? `Fly by ${locationName} first.`
                  : selectedOrbiterStep?.lockLine ?? `Deploy the orbital probe at ${locationName} before landing.`
                : surfaceUnsupported ? unsupportedReason
                : !landerUnlocked ? `Lander unlock · complete the flyby and orbital insertion (${Math.min(2, player.missionsDone)}/2 missions).`
                : !landerFitted ? `Lander available in the Workshop · ${formatCurrency(workshopPartPrice('lander-module-t1', player), { compact: true })}. Fit it before planning the landing.`
                : legacyLandingRecorded ? 'The site can be reopened from a rover landing at this destination. Its saved foundation and structures remain in the same TakeOn field.'
                : `The lander is fitted. Plan a standalone lander mission to the ${locationName} prime site.`}
            </p>
            {resumeOtherMission ? <button type="button" data-testid="location-next-resume" onClick={onResumeCurrentMission ?? onClose}>{onResumeCurrentMission ? 'Resume current flight' : 'Return to Base'}</button>
              : !selectedLocationScanned ? player.activeScan && isTrackedScan(player.activeScan.targetId) && player.activeScan.targetId !== picked.id
                ? <button type="button" data-testid="location-next-scan" onClick={() => setScanTarget(player.activeScan!.targetId)}>Resume scan · {catalog.targets.find(target => target.id === player.activeScan?.targetId)?.name ?? 'current location'}</button>
                : scanLaunched
                  ? <button type="button" data-testid="location-next-scan" disabled={!pickedReachable && !scanInProgressHere} aria-describedby="location-next-summary" onClick={() => setScanTarget(picked.id)}>{player.activeScan ? 'Resume location scan' : 'Scan location'}</button>
                  : <button type="button" data-testid="location-next-scan-launch" disabled={!pickedReachable} aria-describedby="location-next-summary" onClick={() => onAccept('story-planet-scan-satellite-launch', picked.id)}>Launch scanning satellite</button>
              : !surfaceReady ? selectedFlybyStep && !flybyComplete(player, picked.id)
                ? <button type="button" data-testid="location-next-flyby" onClick={() => onAccept(selectedFlybyStep.id)}>{selectedFlybyStep.state === 'locked' ? 'Review flyby flight' : `Fly by ${locationName}`}</button>
                : selectedOrbiterStep
                  ? <button type="button" data-testid="location-next-orbiter" onClick={() => onAccept(selectedOrbiterStep.id)}>{selectedOrbiterStep.state === 'locked' ? 'Review orbital insertion' : `Insert orbiter · ${locationName}`}</button>
                  : <span role="status">No orbital insertion mission is available here yet.</span>
              : surfaceUnsupported ? alternateLandingTarget
                ? <button type="button" data-testid="location-next-alternate" onClick={() => chooseLocationTarget(alternateLandingTarget)}>Next supported landing site · {alternateLandingTarget.name}</button>
                : <span role="status">No reachable supported landing site is available with the current rocket.</span>
              : outpostBuilt ? <button type="button" data-testid="location-next-clients" onClick={() => chooseTab('contracts')}>View client missions</button>
              : siteLanding ? null
              : !landerUnlocked ? <button type="button" data-testid="location-next-unlock" disabled>{`Complete flyby and orbital insertion · ${Math.min(2, player.missionsDone)}/2`}</button>
              : !landerFitted ? <button type="button" data-testid="location-next-workshop" onClick={openLanderWorkshop}>Fit lander for {locationName}</button>
              : landedAtLocation ? <button type="button" data-testid="location-next-outpost" onClick={onResumeCurrentMission ?? onClose}>Resume rover field</button>
              : <button type="button" data-testid="location-next-lander" onClick={() => selectedLanderStep ? onAccept(selectedLanderStep.id, picked.id) : onClose()}>Plan lander · {locationName}</button>}
            {legacyLandingRecorded && surfaceReady && !surfaceUnsupported && landerUnlocked && landerFitted && !standaloneLandingRecorded && !landedAtLocation && !outpostBuilt && <button type="button" data-testid="location-next-outpost" onClick={openOutpostPlan}>Reopen rover outpost site</button>}
            {outpostQuote?.issues.length && surfaceReady && !surfaceUnsupported && landerFitted && <p data-testid="location-plan-requirement">Flight check: {outpostQuote.issues[0]}</p>}
          </section>
          {structuresHere.length > 0 && <section className={styles.locationProgression} data-testid="location-structures">
            <h3>Outpost structures</h3>
            <ul className={styles.structureList}>
              {structuresHere.map(({ record, blueprint }) => {
                const client = catalog.clients[record.clientId]
                const timeLeft = record.state === 'under-construction' && record.startedAt
                  ? Math.max(0, record.startedAt + (blueprint?.buildTimeMs ?? 0) - anomalyNow) : 0
                const status = record.state === 'under-construction'
                  ? timeLeft > 0 ? `Under construction · ready in ${remaining(timeLeft)}` : 'Under construction · ready to open'
                  : record.state === 'operational' ? 'Operational' : record.state
                return <li key={`${record.structureKind}-${record.clientId}`} data-testid={`location-structure-${record.structureKind}`}>
                  <strong>{blueprint?.name ?? record.structureKind}</strong>
                  <small>{client?.name ?? record.clientId} · {status}</small>
                  {blueprint?.description && <small>{blueprint.description}</small>}
                </li>
              })}
            </ul>
          </section>}
          {canPlanFreeFlight && <button type="button" className={styles.locationPlanFree} data-testid="location-plan-free-flight" onClick={() => { setPlannerForOutpost(false); setPlannerForParts(false); setPlannerOpen(true) }}>Plan a free flight</button>}
          {completedProgramSteps.length > 0 && <details className={styles.locationHistory} data-testid="location-mission-history"><summary>Completed here · {completedProgramSteps.length}</summary><ul>{completedProgramSteps.map(step => <li key={step.id}>{step.title}</li>)}</ul></details>}
          {(programSteps.length + agencyCards.length + clientCards.length + blockedHere.length) > 0 && <details open className={styles.locationOtherMissions} data-testid="location-other-missions">
            <summary>Other missions here · {programSteps.length + agencyCards.length + clientCards.length}</summary>
            <div>
              {selectedLocationScanned && !selectedLocationSurveyed && <section aria-label="Optional survey research"><h3>Research scan</h3><p>This optional survey earns research XP; it does not block a flyby or landing.</p><button type="button" onClick={() => setScanTarget(picked.id)}>Run survey scan</button></section>}
              {(selectedLocationScanned || player.explorationUnlocked) && programSteps.map(step => { const mission = catalog.missions.find(item => item.id === step.id); return <article className={styles.locationMission} key={step.id} data-testid={`location-step-${step.id}`}>
                {mission ? <><span className={styles.locationIcon} data-kind={contractGroup(mission)}><MissionGlyph mission={mission} /></span><div><strong>{step.title}</strong><small>{STEP_STATE_LABEL[step.state]}</small><MissionAtAGlance mission={mission} /></div></> : <ProgramStepFallback step={step} />}
                <button type="button" disabled={step.state === 'locked' || tutorialBlocked} onClick={() => startStep(step)}>{step.state === 'locked' ? 'Locked' : 'Select'}</button>
                <details><summary>Mission details</summary><p>{step.brief}</p><p>{step.state === 'locked' ? step.lockLine : step.detail}</p></details>
              </article> })}
              {agencyCards.map(item => {
                const gate = missionLocationGate(player, item.mission, pickedId ?? undefined, hasFlybyMission(catalog, pickedId ?? undefined), locationName ?? 'this location')
                const wswMark = contractWswMark(item.mission, player.badges, now)
                return <article className={styles.locationMission} key={item.mission.id}>
                  <span className={styles.locationIcon} data-kind={contractGroup(item.mission)}><MissionGlyph mission={item.mission} /></span><div><strong>{item.mission.title}</strong>{wswMark && <small data-testid={`wsw-mark-${item.mission.id}`} title={wswMark.title}>{wswMark.label}</small>}<MissionAtAGlance mission={item.mission} /></div>
                  <button type="button" disabled={!item.unlocked || tutorialBlocked || !!gate} onClick={() => { onAccept(item.mission.id); if (pickedId) onPickTarget?.(pickedId) }}>Select</button>
                  <details><summary>Mission details</summary><p>{item.mission.brief}</p>{!item.unlocked && <p>{item.lockedDetail}</p>}{gate && <p>{gate.line}</p>}</details>
                </article>
              })}
              {displayedClientCards.map(({ item, count }) => {
                const gate = missionLocationGate(player, item.mission, pickedId ?? undefined, hasFlybyMission(catalog, pickedId ?? undefined), locationName ?? 'this location')
                const requestedCargo = Object.entries(item.mission.requires.minerals).map(([id, amount]) => `${amount} ${catalog.minerals[id]?.name ?? id}`).join(' + ') || 'No cargo'
                const wswMark = contractWswMark(item.mission, player.badges, now)
                return <article className={styles.locationMission} key={item.mission.id}>
                  <span className={styles.locationIcon} data-kind={contractGroup(item.mission)}><MissionGlyph mission={item.mission} /></span><div><strong>{item.mission.title}</strong><small>{requestedCargo} · {item.client?.name} · {formatCurrency(item.displayPayout, { compact: true })}{count > 1 ? ` · ${count} identical offers` : ''}</small>{wswMark && <small data-testid={`wsw-mark-${item.mission.id}`} title={wswMark.title}>{wswMark.label}</small>}<MissionAtAGlance mission={item.mission} /></div>
                  <button type="button" disabled={!item.unlocked || tutorialBlocked || !!gate} data-testid={`location-accept-${item.mission.id}`} onClick={() => { onAccept(item.mission.id); if (pickedId) onPickTarget?.(pickedId) }}>Select</button>
                  {item.mission.deliveryTargetId && !locationScanned(player, item.mission.deliveryTargetId) && <button type="button" onClick={() => setScanTarget(item.mission.deliveryTargetId!)}>Scan delivery location →</button>}
                  <details><summary>Mission details</summary><p>{item.mission.brief}</p>{!item.unlocked && <p>{item.lockedDetail}</p>}{gate && <p>{gate.line}</p>}</details>
                </article>
              })}
              {canPlanFreeFlight && <button type="button" onClick={() => setPlannerOpen(true)}>Plan another mission</button>}
            </div>
          </details>}
          {blockedHere.length > 0 && <section data-testid="location-blocked-missions">
            <h3>Not flyable here · {blockedHere.length}</h3>
            <p>These contracts have a destination here, but your current agency rocket does not pass their launch check yet.</p>
            {blockedHere.map(offer => <article className={styles.locationMission} key={offer.mission.id} data-testid={`blocked-offer-${offer.mission.id}`}>
              <span className={styles.locationIcon} data-kind={contractGroup(offer.mission)}><MissionGlyph mission={offer.mission} /></span>
              <div><strong>{offer.mission.title}</strong><small>{catalog.clients[offer.mission.client ?? '']?.name ?? offer.mission.client ?? 'Client'} · {offer.reason}</small><MissionAtAGlance mission={offer.mission} /></div>
              <button type="button" disabled>Unavailable</button>
              <details><summary>Mission details</summary><p>{offer.mission.brief}</p><p>{offer.reason}</p></details>
            </article>)}
          </section>}
        </div>}
      </article> : null) : <div className={`${styles.sheet} ${tab === 'events' ? styles.eventSheet : styles.indexSheet}`}>
          {tab === 'events' && <button type="button" className={styles.eventBack} data-testid="events-back-map" onClick={() => chooseTab('free')}>‹ Back to map</button>}
          {tab === 'events' && <div className={styles.events} data-testid="mission-board-events">
            <nav className={styles.eventList} aria-label="Choose an event">
              {events.groups.map(group => <section key={group.status} aria-label={group.title} data-testid={`events-group-${group.status}`}>
                <h3>{group.title}</h3>
                {group.cards.map(item => <button type="button" key={item.id} aria-pressed={item.id === event?.id} data-testid={`event-select-${item.id}`} onClick={() => setFocusedEventId(item.id)}>
                  <strong>{item.name}</strong><small>{item.earnedTier ? `${item.earnedTier} badge earned` : item.status === 'live' ? 'Live now' : item.status === 'upcoming' ? 'Coming soon' : 'Replay & rewards'}</small>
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
                    <button type="button" disabled={event.paused || event.status === 'upcoming' || (event.id === 'orionids-2026' && event.status === 'ended' && !orionidsRunAvailable(player, orionidsNow))} className={styles.eventAction} data-testid={`event-action-${event.id}`} onClick={() => openEvent(event)}>{event.paused ? event.actionLabel : event.status === 'upcoming' ? 'Opens soon' : event.actionLabel}</button>
                  </div>
                </article>}
            {event?.id === 'orionids-2026' && (isOrionidsWindow(orionidsNow) || orionidsArchiveUnlocked(player) || heldFragments(player.stash) > 0 || (player.orionidsFragments?.caught ?? 0) > 0) && (
              <details className={styles.fragmentBench} data-testid="orionids-fragments"><summary>Fragment rewards</summary>
                <p>HELD {heldFragments(player.stash)} · CAUGHT {player.orionidsFragments?.caught ?? 0} · REDEEMED {player.orionidsFragments?.redeemed ?? 0}</p>
                {player.badges?.['orionids-looked-up'] && <p data-testid="orionids-looked-up">LOOKED UP · {player.badges['orionids-looked-up'].tier.toUpperCase()}</p>}
                <p data-testid="orionids-fireball-progress">FIREBALL {heldFragments(player.stash)} / {FRAGMENTS_PER_FIREBALL}</p>
                <div className={styles.fragmentActions}>
                  <button type="button" className={styles.eventAction} data-testid="orionids-redeem" disabled={heldFragments(player.stash) < FRAGMENT_REDEEM_BATCH} onClick={onRedeemFragments}>REDEEM {FRAGMENT_REDEEM_BATCH}</button>
                  {heldFragments(player.stash) >= FRAGMENTS_PER_FIREBALL && (
                    <button type="button" className={styles.eventAction} data-testid="orionids-combine" onClick={onCombineFragments}>MAKE FIREBALL</button>
                  )}
                </div>
              </details>
            )}
            {event?.id === 'orionids-2026' && atlasEventLink && <a className={styles.eventAtlas} href={atlasEventLink.href} target="_blank" rel="noreferrer">{atlasEventLink.label}</a>}
            </div>
          </div>}
          {tab !== 'events' && <div className={styles.indexSheetBody} data-testid={tab === 'contracts' ? 'mission-board-contracts' : 'mission-board-storylines'}>
            <button type="button" className={styles.eventBack} data-testid="index-back-map" onClick={() => chooseTab('free')}>‹ Back to map</button>
            {tab === 'contracts' ? <>
              <h1>All contracts</h1>
              <p>Every available client and agency contract in the catalogue, grouped by destination. {visibleCards.length} on the board today.</p>
              {clientsLocked && <p role="status" data-testid="contracts-outpost-locked">Client contracts unlock after your first outpost habitat is complete. Build an outpost at any landing site and finish the habitat to open client work here.</p>}
              {contractEventFilter && <div className={styles.indexFilter} data-testid={`event-contract-filter-${contractEventFilter}`} role="status">
                <strong>{eventFilterName} · silver badge missions</strong>
                <span>Fly a matching mission to earn this World Space Week badge.</span>
                <button type="button" onClick={() => setContractEventFilter(null)}>Show all contracts</button>
              </div>}
              {contractGroupIds.length === 0 && <p>No contracts match this view today.{canPlanFreeFlight && <> <button type="button" onClick={openPlannerFromIndex}>Plan a free flight</button></>}</p>}
              {contractGroupIds.map(targetId => {
                const targetName = targetId === 'any' ? 'Any location' : catalog.targets.find(target => target.id === targetId)?.name ?? targetId
                const groupCards = contractCards.filter(item => (item.targetIds[0] ?? 'any') === targetId)
                const groupBlocked = contractBlocked.filter(offer => (offer.targetIds[0] ?? 'any') === targetId)
                return <section key={targetId} className={styles.indexGroup} data-testid={`contract-group-${targetId}`}>
                  <h2>{targetName}<small>{groupCards.length} available{groupBlocked.length > 0 ? ` · ${groupBlocked.length} not flyable` : ''}</small></h2>
                  {groupCards.map(item => {
                    const wswMark = contractWswMark(item.mission, player.badges, now)
                    const targetNames = item.targetIds.map(id => catalog.targets.find(target => target.id === id)?.name ?? id).join(' / ')
                    return <article key={item.mission.id} className={styles.indexCard} data-testid={`contract-card-${item.mission.id}`}>
                      <span className={styles.locationIcon} data-kind={contractGroup(item.mission)}><MissionGlyph mission={item.mission} /></span>
                      <div>
                        <strong>{item.mission.title}</strong>
                        <small>{item.client?.name ?? 'Agency'} · {formatCurrency(item.displayPayout, { compact: true })}{wswMark ? ` · ${wswMark.label}` : ''}{item.routeLabel ? ` · ${item.routeLabel}` : ''}</small>
                        <small>{targetNames}</small>
                        <MissionAtAGlance mission={item.mission} />
                      </div>
                      <div className={styles.indexActions}>
                        {targetId !== 'earth' && targetId !== 'any' && <button type="button" data-testid={`contract-open-${item.mission.id}`} onClick={() => openLocationFromIndex(targetId)}>Open location</button>}
                        <button type="button" data-testid={`contract-select-${item.mission.id}`} disabled={!item.unlocked || tutorialBlocked} onClick={() => { onAccept(item.mission.id); if (item.targetIds[0]) onPickTarget?.(item.targetIds[0]) }}>{item.unlocked ? 'Select' : 'Locked'}</button>
                      </div>
                      <details><summary>Mission details</summary><p>{item.mission.brief}</p>{!item.unlocked && item.lockedDetail && <p>{item.lockedDetail}</p>}</details>
                    </article>
                  })}
                  {groupBlocked.map(offer => <article key={offer.mission.id} className={styles.indexCard} data-testid={`contract-blocked-${offer.mission.id}`}>
                    <span className={styles.locationIcon} data-kind={contractGroup(offer.mission)}><MissionGlyph mission={offer.mission} /></span>
                    <div><strong>{offer.mission.title}</strong><small>{catalog.clients[offer.mission.client ?? '']?.name ?? offer.mission.client ?? 'Client'} · {offer.reason}</small><MissionAtAGlance mission={offer.mission} /></div>
                    <div className={styles.indexActions}><button type="button" disabled>Unavailable</button></div>
                    <details><summary>Mission details</summary><p>{offer.mission.brief}</p><p>{offer.reason}</p></details>
                  </article>)}
                </section>
              })}
            </> : <>
              <h1>Storylines &amp; free flights</h1>
              <p>{canPlanFreeFlight ? 'All flight chains across the Inner system, Outer system and Asteroid belt. Open a location to launch a step, or plan your own mining or delivery flight.' : 'Flight chains across the Inner system, Outer system and Asteroid belt. Open a location to launch its next step.'}</p>
              {storylineGroups.map(([locationId, groupSteps]) => {
                const targetName = locationId === 'any' ? 'Free flights · choose any destination' : locationId === 'earth' ? 'Earth' : catalog.targets.find(target => target.id === locationId)?.name ?? locationId
                return <section key={locationId} className={styles.indexGroup} data-testid={`storyline-group-${locationId}`}>
                  <h2>{targetName}<small>{groupSteps.filter(step => step.state === 'done').length}/{groupSteps.length} done</small></h2>
                  {groupSteps.map(step => {
                    const done = step.state === 'done'
                    return <article key={step.id} className={styles.indexCard} data-testid={`storyline-step-${step.id}`}>
                      <span className={styles.locationIcon} data-kind={step.kind === 'instrument' ? 'exploration' : 'mining'}><StepGlyph kind={step.kind} /></span>
                      <div><strong>{step.title}</strong><small>{STEP_STATE_LABEL[step.state]}{step.lockLine ? ` · ${step.lockLine}` : ''}</small><small>{step.detail}</small></div>
                      <div className={styles.indexActions}>
                        {locationId !== 'any' && locationId !== 'earth' && <button type="button" data-testid={`storyline-open-${step.id}`} onClick={() => openLocationFromIndex(locationId)}>Open location</button>}
                        {step.kind === 'instrument' && !done && <button type="button" data-testid={`storyline-select-${step.id}`} disabled={step.state === 'locked' || tutorialBlocked} onClick={() => startStep(step)}>{step.state === 'locked' ? 'Locked' : 'Select'}</button>}
                        {step.kind !== 'instrument' && <button type="button" data-testid={`storyline-plan-${step.id}`} onClick={openPlannerFromIndex}>Plan a free flight</button>}
                      </div>
                    </article>
                  })}
                </section>
              })}
            </>}
          </div>}
      </div>}
      </ScreenFrame>
    </section>
  </div>
}
