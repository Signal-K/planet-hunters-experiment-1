'use client'


import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import dynamic from 'next/dynamic'
import type { MissionPlan } from '@/lib/mission-planner'
import { accentColour } from '@/lib/launchpad/workshop'
import AnomalyFlight from '@/components/game/screens/AnomalyFlight'
import TakeOnPocket from '@/components/takeon/TakeOnPocket'
import { stableSeed } from '@/lib/data/biomes'
import { pbLandnam } from '@/lib/pb-landnam'
import { agencyTargets } from '@/lib/rockets'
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
import { ORIONIDS_NIGHT_RUN_ID, SELF_DIRECTED_MINING_MISSION_ID } from '@/lib/data/missions'
import { getShower, } from '@/lib/data/showers'
import { masteryBonus, showerSpecials, type SpecialView } from '@/lib/orionids/special-missions'
import { chainNextScreen, getShowerChain } from '@/lib/orionids/chain'
import { FRAGMENT_REDEEM_BATCH, FRAGMENTS_PER_FIREBALL, heldFragments } from '@/lib/orionids/fragments'
import {
  eventsBoard,
  missionBoardMapTargets,
  programChain,
  type ProgramStep,
  type SkyBoardCard,
} from '@/lib/mission-board-view'
import { clearMissionBoardTab, rememberMissionBoardTab, pendingMissionBoardEvent, pendingMissionBoardMineral, pendingMissionBoardSite, pendingMissionBoardTab, type MissionBoardTab } from '@/lib/mission-board-nav'
import { contractGroup, type ContractGroup } from '@/lib/contract-groups'
import { orionidsArchiveUnlocked, orionidsRunAvailable } from '@/lib/orionids/access'
import ScreenFrame from '@/components/layout/frame/ScreenFrame'
import styles from './MissionBoard.module.css'
import discoveryStyles from './control-station/ControlStationConsole.module.css'
import { formatViewingWindow, localSkyEventWindow, ORIONIDS_EPHEMERIS } from '@/lib/data/sky-event-window'
import SolarOrbitGlobe from './screens/SolarOrbitGlobe'
import MapPlanet3D from './screens/MapPlanet3D'
import TakeonBodyPlaceholder from './screens/TakeonBodyPlaceholder'
import { terrainLookForTarget } from '@/lib/takeon/terrainColour'
import { agencyStepLocation } from '@/lib/location-missions'
import { missionTypePrimer } from '@/lib/data/mission-primers'
import type { Mission } from '@/lib/data/types'
import { locationScanned, missionNeedsScan, scanSignal, scanInstrumentLaunched, scanProgress, SURVEY_SCAN_DURATION_MS, SCAN_READINGS } from '@/lib/systems/SurveyScanSystem'
import { moonParent } from '@/lib/solar-moons'

const MissionPlannerScreen = dynamic(() => import('@/components/game/screens/MissionPlannerScreen'))

// The board stands on the live base: the same plots and kit the Hub draws.

interface MissionBoardProps {
  catalog: Catalog
  player: Player
  initialPlan?: MissionPlan
  cards: MissionRelayCardModel[]
  selectedIndex: number
  onSelectRelative: (offset: number) => void
  onSelectMission: (id: string) => void
  onAccept: (id: string, destinationId?: string) => void
  onStartScan?: (id: string, orbitPlane?: 'polar' | 'equatorial') => void
  onCaptureScan?: (id: string) => void
  onCancelScan?: () => void
  onResolveScan?: () => void
  onSurveyMissionComplete?: () => void
  onResumeCurrentMission?: () => void
  onClose: () => void
  onSavePlan?: (plan: MissionPlan) => void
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

const STEP_KIND_LABEL: Record<ProgramStep['kind'], string> = { instrument: 'Instrument', mining: 'Mining', focus: 'Focus' }
const STEP_STATE_LABEL: Record<ProgramStep['state'], string> = { done: 'Done', current: 'Next up', available: 'Open', locked: 'Locked' }

function StepGlyph({ kind }: { kind: ProgramStep['kind'] }) {
  if (kind === 'mining' || kind === 'focus') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18h16M8 18l2-8h4l2 8M10 10V7h4v3" /></svg>
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16c3-1 5-5 8-12 3 7 5 11 8 12" /><circle cx="12" cy="16" r="2" /><path d="M8 20h8" /></svg>
}

type Target = Catalog['targets'][number]
type MapView = 'system' | 'inner' | 'belt' | 'outer' | 'moons'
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
    hue: Math.floor(rand() * 4),
    size: rand() > 0.88 ? 0.26 + rand() * 0.18 : 0.08 + rand() * 0.12,
    ring: rand() > 0.8,
  })))
})()

const NEBULA_CLOUDS = Array.from({ length: 8 }, (_, index) => ({ id: index, x: 5 + (index * 37) % 90, y: 8 + (index * 53) % 84, hue: [28, 340, 42, 185][index % 4], size: 22 + (index * 13) % 25 }))

const SCENE_SUN = mapPoint({ x: 505, y: 300 }, { x: 285, y: 330 })
const REGION_EARTH_POS = mapPoint({ x: 575, y: 165 }, { x: 165, y: 435 })
const EARTH_MOON_POS = mapPoint({ x: 700, y: 315 }, { x: 415, y: 565 })
const OUTER_EARTH_POS = mapPoint({ x: 80, y: 285 }, { x: 80, y: 395 })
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
  const [ready, setReady] = useState(false)
  const onReady = useCallback((value: boolean) => setReady(value), [])
  const colours = terrainLookForTarget(body).ground
  return <i className={styles.gxPlanet} data-planet={body.id} data-rendered={ready || undefined}>
    {!ready && <TakeonBodyPlaceholder target={body} />}
    <MapPlanet3D targetId={body.id} colours={colours} onReady={onReady} />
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
export function GalaxyMap({ targets, mode, view, onView, stops = [], candidates, selectedId = null, onPick, locationOpen = false, moonParentId = null, onOpenMoons, shipTargets = [], infrastructureTargets = [], balance = 0, anomalies = [], onAnomaly, anomalyNow = Date.now(), liveEvent, showOuterSystem = true, showAsteroidBelt = true }: GalaxyMapProps) {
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
    if (id !== 'earth' && view !== 'moons' && onOpenMoons && real.some(body => moonParent(body.id) === id)) {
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
        {id === 'inner' ? 'Inner system' : id === 'outer' ? 'Outer system' : 'Asteroid belt'}{!unlocked ? ' · Locked' : ''}
      </button>)}
    </nav>}
    {STARS.map((s, i) => <i key={i} className={styles.gxStar} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.size, height: s.size, opacity: s.glow, background: s.tint, color: s.tint }} />)}
    <svg className={styles.gxConstellation} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <g>
        {DEEP_FIELD.map((star, index) => <g key={index} data-hue={star.hue}>
          <circle className={styles.gxSystemGlow} cx={star.x} cy={star.y} r={star.size * 3.4} />
          {star.ring && <ellipse className={styles.gxSystemRing} cx={star.x} cy={star.y} rx={star.size * 2.2} ry={star.size * 0.95} transform={`rotate(-24 ${star.x} ${star.y})`} />}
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
        {mode !== 'ambient' && [...new Set([...shipTargets, ...infrastructureTargets])].map(id => {
          const target = real.find(body => body.id === id)
          const positions = view === 'inner' ? inner : outer
          const destination = target?.id === 'earth' ? REGION_EARTH_POS : target && (positions[target.id] ?? positions[moonParent(target.id) ?? ''])
          return destination ? <path key={`infra-${id}`} d={line([view === 'inner' ? REGION_EARTH_POS : OUTER_EARTH_POS, destination])} className={shipTargets.includes(id) ? styles.gxRoute : styles.gxInfrastructure} /> : null
        })}
      </svg>
      <i className={styles.gxSun} style={style(SCENE_SUN)} />
      {view === 'inner' && earth(REGION_EARTH_POS)}
      {view === 'outer' && earth(OUTER_EARTH_POS)}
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

/** Orbital game uses the same Takeon terrain generator as map, landing and surface. */
function LocationScan({ target, player, onStart, onCapture, onCancel, onResolve, onSurveyMissionComplete, onClose, onLaunchSatellite, kind }: {
  kind?: 'asteroid' | 'comet'; target: Target; player: Player; onStart?: (id: string, orbitPlane?: 'polar' | 'equatorial') => void; onCapture?: (id: string) => void; onCancel?: () => void; onResolve?: () => void; onSurveyMissionComplete?: () => void; onClose: () => void; onLaunchSatellite?: (targetId: string) => void
}) {
  const [now, setNow] = useState(Date.now())
  const [ready, setReady] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [renderError, setRenderError] = useState('')
  // Start between the two useful coverage bands so deployment always follows
  // one deliberate placement adjustment rather than a menu confirmation.
  const [orbitAngle, setOrbitAngle] = useState(44)
  const resolvedRef = useRef(false)
  const moon = target.id === 'moon'
  const active = player.activeScan?.targetId === target.id
  const signal = scanSignal(active ? player : {}, now)
  const moonProgress = scanProgress(player, now)
  const remainingMs = active ? Math.max(0, SURVEY_SCAN_DURATION_MS - (now - player.activeScan!.startedAt)) : SURVEY_SCAN_DURATION_MS
  const chartedLandmark = player.chartedBodies?.[target.id]?.landmarkId
  const landmarkName = chartedLandmark === 'moon-mare-quietum' ? 'Mare Quietum' : chartedLandmark === 'moon-lantern-ridge' ? 'Lantern Ridge' : null
  const done = locationScanned(player, target.id)
  const other = player.activeScan && !active
  const onTerrainError = useCallback(() => {
    setRenderError('Terrain view unavailable')
    setReady(true)
  }, [])
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 50)
    return () => clearInterval(clock)
  }, [])
  useEffect(() => {
    const complete = active && !moon && signal.readings >= SCAN_READINGS
    if (!complete || resolvedRef.current) return
    resolvedRef.current = true
    onResolve?.()
    if (!moon && player.activeMission?.id === 'story-planet-scan-satellite-launch' && player.activeMission.target?.id === target.id) onSurveyMissionComplete?.()
  }, [active, moon, now, signal.readings, onResolve, onSurveyMissionComplete, player.activeMission, player.activeScan, target.id])
  useEffect(() => {
    // A reload after chart resolution can leave the scan mission active briefly.
    if (!done || resolvedRef.current || player.activeMission?.id !== 'story-planet-scan-satellite-launch' || player.activeMission.target?.id !== target.id) return
    resolvedRef.current = true
    onSurveyMissionComplete?.()
  }, [done, onSurveyMissionComplete, player.activeMission, target.id])
  const capture = () => {
    const current = scanSignal(player, Date.now())
    if (!current.ready) { setFeedback('Wait for the satellite to enter the lit arc.'); return }
    onCapture?.(target.id)
    setFeedback('Reading captured')
  }
  const point = (degrees: number, radius = 38) => ({ x: 50 + Math.cos(degrees * Math.PI / 180) * radius, y: 50 + Math.sin(degrees * Math.PI / 180) * radius })
  const craft = point(signal.bearing)
  const zone = point(signal.target)
  const arcStart = point(signal.target - 55), arcEnd = point(signal.target + 55)
  const colours = terrainLookForTarget(target).ground
  const selectedOrbit = active ? player.activeScan?.orbitPlane ?? 'polar' : done && chartedLandmark === 'moon-mare-quietum' ? 'equatorial' : done && chartedLandmark === 'moon-lantern-ridge' ? 'polar' : orbitAngle >= 45 ? 'polar' : 'equatorial'
  const placementAngle = active ? (selectedOrbit === 'polar' ? 90 : 0) : orbitAngle
  const orbitRx = 42 - placementAngle * .3
  const orbitRy = 15 + placementAngle * .3
  const satellitePhase = -Math.PI / 2 + placementAngle / 90 * Math.PI
  const satellitePosition = { x: 50 + orbitRx * Math.cos(satellitePhase), y: 50 + orbitRy * Math.sin(satellitePhase) }
  const lunarMarker = selectedOrbit === 'polar' ? { x: 50, y: 86 } : { x: 50, y: 35 }
  const alignedOrbit = Math.min(orbitAngle, 90 - orbitAngle) <= 6
  const laneAligned = active || done || alignedOrbit
  const alignmentLabel = !alignedOrbit ? 'between coverage lanes' : selectedOrbit === 'polar' ? 'Lantern Ridge coverage' : 'Mare Quietum coverage'
  const alignmentValueText = alignedOrbit ? `${selectedOrbit} coverage, aligned` : 'between marked lanes'
  const resultLabel = landmarkName ? `${landmarkName} charted` : 'Location charted'
  return <section className={styles.locationScan} data-screen="location-scan" data-testid="location-scan">
    <header><button type="button" onClick={onClose}>← Map</button><div><span>{moon ? 'Satellite in orbit' : 'Location scan'}</span><h1>{target.name}</h1></div><strong>{done ? 'Charted' : moon ? active ? 'Scanning' : 'Optional' : `${signal.readings} / ${SCAN_READINGS} readings`}</strong></header>
    <div className={styles.scanStage} data-ready={signal.ready} data-complete={done}>
      {kind ? <TakeOnPocket kind={kind} seed={stableSeed(target.id)} start={0} hits={0} active={false} survey onReady={() => setReady(true)} onError={onTerrainError} /> : <div className={styles.scanWorld}>
        {renderError && <div className={styles.scanFallback} aria-hidden="true"><TakeonBodyPlaceholder target={target} /></div>}
        <SolarOrbitGlobe targetId={target.id} colours={colours} scale={1} opacity={1} mapIcon onReady={setReady} onError={onTerrainError} />
      </div>}
      <svg className={styles.scanOrbit} viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="38" fill="none" stroke="currentColor" strokeWidth=".2" strokeDasharray="1 2" />
        {moon ? <>
          <ellipse cx="50" cy="50" rx={orbitRx} ry={orbitRy} fill="none" stroke="var(--ln-cyan)" strokeWidth=".8" strokeDasharray={active ? 'none' : '2 2'} opacity=".9" />
          {!done && <>
            <g transform="translate(50 35)" opacity={laneAligned && selectedOrbit === 'equatorial' ? 1 : .58}><circle r="3" fill="none" stroke={laneAligned && selectedOrbit === 'equatorial' ? 'var(--ln-cyan)' : 'var(--ln-text-muted)'} strokeWidth=".7"/><path d="M-2 0H2M0-2V2" stroke={laneAligned && selectedOrbit === 'equatorial' ? 'var(--ln-cyan)' : 'var(--ln-text-muted)'} strokeWidth=".5"/><text x="5" y="-2" fill="white" fontSize="3">Mare Quietum · 0°</text></g>
            <g transform="translate(50 86)" opacity={laneAligned && selectedOrbit === 'polar' ? 1 : .58}><circle r="3" fill="none" stroke={laneAligned && selectedOrbit === 'polar' ? 'var(--ln-cyan)' : 'var(--ln-text-muted)'} strokeWidth=".7"/><path d="M-2 0H2M0-2V2" stroke={laneAligned && selectedOrbit === 'polar' ? 'var(--ln-cyan)' : 'var(--ln-text-muted)'} strokeWidth=".5"/><text x="5" y="-2" fill="white" fontSize="3">Lantern Ridge · 90°</text></g>
            <g transform={`translate(${satellitePosition.x} ${satellitePosition.y}) rotate(${placementAngle})`} aria-hidden="true"><rect x="-2.4" y="-1.7" width="4.8" height="3.4" rx=".5" fill="var(--ln-cyan)" stroke="var(--dusk-deep)" strokeWidth=".4"/><path d="M-5-1.5H-2.5V1.5H-5ZM2.5-1.5H5V1.5H2.5Z" fill="var(--ln-cyan)" stroke="var(--dusk-deep)" strokeWidth=".3"/></g>
          </>}
          {done && !!landmarkName && <g transform={`translate(${lunarMarker.x} ${lunarMarker.y})`}><circle r="3" fill="none" stroke="var(--ln-cyan)" strokeWidth=".7"/><path d="M-2 0H2M0-2V2" stroke="var(--ln-cyan)" strokeWidth=".5"/><text x="4" y="-3" fill="white" fontSize="3">{landmarkName}</text></g>}
        </> : <>
          {!done && <path d={`M ${arcStart.x} ${arcStart.y} A 38 38 0 0 1 ${arcEnd.x} ${arcEnd.y}`} fill="none" stroke="var(--ln-cyan)" strokeWidth="1.4" />}
          {active && <path d={`M ${craft.x} ${craft.y} L 50 50 L ${zone.x} ${zone.y}`} fill="var(--ln-cyan)" opacity={signal.ready ? '.2' : '.04'} />}
          {[0, 1, 2].map(i => { const p = point(60 + i * 120); return <circle key={i} cx={p.x} cy={p.y} r={i === signal.readings && !done ? 1.6 : .8} fill={i < signal.readings || done ? 'var(--ln-cyan)' : 'currentColor'} opacity={i <= signal.readings ? 1 : .3} /> })}
          <g transform={`translate(${craft.x} ${craft.y}) rotate(${signal.bearing + 90})`}><path d="M-5-1.5H-1V1.5H-5ZM1-1.5H5V1.5H1Z" fill="var(--ln-cyan)" stroke="var(--ln-text-muted)" strokeWidth=".2"/><path d="M-1-2H1V2H-1Z" fill="var(--dusk-ink)"/><path d="M-1 2Q0 4 1 2M0 3V5" fill="none" stroke="var(--dusk-ink)" strokeWidth=".4"/></g>
        </>}
      </svg>
      {renderError && <p className={styles.scanError} role="status">Terrain view unavailable</p>}
      {!ready && !renderError && <p className={styles.scanLoading} role="status">Preparing surface…</p>}
    </div>
    <footer>
      <div aria-live="polite"><h2>{done ? moon ? resultLabel : 'Location charted' : other ? 'Another scan is active' : moon ? active ? 'Background scan in progress' : 'Position satellite in orbit' : !active ? scanInstrumentLaunched(player) ? 'Satellite in orbit · start scan' : 'Map before you fly' : signal.ready ? 'Signal aligned · capture now' : 'Follow the next lit arc'}</h2>
        <p>{done ? moon ? `${landmarkName ?? 'The selected landmark'} is marked on your map. Flights remain available.` : 'Choose a mission at this location.' : other ? 'Finish your current location scan first.' : moon && active ? `The ${selectedOrbit} sweep is mapping the Moon. ${Math.ceil(remainingMs / 1000)}s remaining; you can leave and return.` : moon ? !scanInstrumentLaunched(player) ? `Build and fly a scanning satellite to ${target.name}. This trip is optional.` : 'Move the satellite into one of the marked coverage lanes. The selected lane determines the landmark added to your map.' : !active ? !scanInstrumentLaunched(player) ? `Build and fly a scanning satellite to ${target.name}. This trip is optional.` : 'Capture three orbital readings to chart this location.' : signal.ready ? 'Capture now to record the next sector.' : feedback || 'Capture when the satellite reaches the cyan arc.'}</p></div>
      {done ? <button type="button" onClick={onClose}>View map →</button> : moon && active ? <div className={styles.backgroundScanControls}><progress aria-label="Moon scan progress" max="1" value={moonProgress} /><span>{Math.floor(moonProgress * 100)}% · {Math.ceil(remainingMs / 1000)}s</span>{onCancel && <button type="button" onClick={onCancel}>Abort scan</button>}</div> : active ? <button type="button" data-testid="scan-capture" data-aligned={signal.ready} disabled={!ready || signal.readings >= SCAN_READINGS} onClick={capture}>Capture reading · {Math.min(SCAN_READINGS, signal.readings + 1)}/{SCAN_READINGS}</button> : !scanInstrumentLaunched(player) ? <button type="button" onClick={() => onLaunchSatellite?.(target.id)}>Launch optional satellite</button> : moon ? <div className={styles.orbitAlignment}>
        <label htmlFor="moon-orbit-alignment"><strong>Orbit alignment</strong><output htmlFor="moon-orbit-alignment">{orbitAngle}° · {alignmentLabel}</output></label>
        <input id="moon-orbit-alignment" data-testid="moon-orbit-alignment" type="range" min="0" max="90" step="1" value={orbitAngle} aria-valuetext={`${orbitAngle} degrees; ${alignmentValueText}`} onChange={event => setOrbitAngle(Number(event.target.value))} />
        <div className={styles.orbitAlignmentEnds} aria-hidden="true"><span>0° · Mare Quietum</span><span>90° · Lantern Ridge</span></div>
        <button type="button" data-testid="start-moon-background-scan" disabled={!alignedOrbit || !!other} onClick={() => onStart?.(target.id, selectedOrbit)}>{other ? 'Finish the active scan first' : alignedOrbit ? 'Deploy satellite · start scan' : 'Align with a marked lane to deploy'}</button>
      </div> : <button type="button" disabled={!ready || !!other} onClick={() => onStart?.(target.id)}>Begin scan</button>}
    </footer>
  </section>
}

export default function MissionBoard({
  catalog, player, initialPlan, cards, onAccept, onClose, onOpenEvent, onPickTarget, onStartScan, onCaptureScan, onResolveScan, onSurveyMissionComplete, onCancelScan, onSavePlan,
  onResumeCurrentMission, onRedeemFragments, onCombineFragments, onCreditFrancs, tutorialBlocked, onboardingComplete, onSceneChange,
}: MissionBoardProps) {
  const [scanTarget, setScanTarget] = useState<string | null>(() => typeof window !== 'undefined' && (new URLSearchParams(window.location.search).get('scan') === '1' || new URLSearchParams(window.location.search).get('preset')?.replace(/^sandbox:/, '') === 'ui-location-scan') ? 'moon' : player.activeMission?.id === 'story-planet-scan-satellite-launch' ? player.activeMission.target?.id ?? player.activeScan?.targetId ?? null : null)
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
  },[])
  const liveAnomalies=anomalies.filter(a=>a.left>0 && a.expires>anomalyNow)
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
  const [mapEventOpen, setMapEventOpen] = useState(false)
  const [focusedEventId, setFocusedEventId] = useState(() => pendingMissionBoardEvent())
  const [requestedSite] = useState(() => pendingMissionBoardSite())
  // "Find aluminium" and other build shortfalls open the Free run map on the places that hold that mineral.
  const [sourceMineral, setSourceMineral] = useState<string | null>(() => pendingMissionBoardMineral())
  const [tab, setTab] = useState<MissionBoardTab>(() => {
    const requested = pendingMissionBoardTab()
    return requested === 'events' && player.explorationUnlocked ? requested : 'free'
  })
  const { now, orionidsNow } = boardClock()
  const localOrionids = useMemo(() => localSkyEventWindow(ORIONIDS_EPHEMERIS, player.skyEventLocation), [player.skyEventLocation])
  const steps = useMemo(() => programChain(catalog, player, now).filter(step => step.kind !== 'mining' && step.kind !== 'focus'), [catalog, player, now])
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
    for (const card of cards) relevantMissions.set(card.mission.id, card.mission)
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
  }, [cards, catalog, freeRuns, player, steps])
  const currentMissionTargetIds = useMemo(() => new Set(cards.filter(card => card.unlocked).flatMap(card => card.targetIds)), [cards])
  const firstMissionTargetId = !player.explorationUnlocked
    ? cards.find(card => card.unlocked)?.targetIds.find(id => catalog.targets.some(target => target.id === id)) ?? null
    : null
  const [view, setView] = useState<MapView>(() => {
    const siteId = requestedSite?.targetId ?? initialPlan?.targetId ?? firstMissionTargetId
    const site = siteId ? catalog.targets.find(target => target.id === siteId) : null
    if (!player.explorationUnlocked) return site?.type === 'asteroid' ? 'belt' : 'inner'
    return !site ? 'inner' : moonParent(site.id) ? 'moons' : site.type === 'asteroid' ? 'belt' : site.orbit <= 4 ? 'inner' : 'outer'
  })
  const [moonParentId, setMoonParentId] = useState<string | null>(() => {
    const siteId = requestedSite?.targetId ?? initialPlan?.targetId
    return siteId ? moonParent(siteId) ?? null : null
  })
  const mineralSources = useMemo(() => sourceMineral
    ? catalog.targets.filter(t => t.type !== 'exoplanet' && mapReachableIds.has(t.id) && t.minerals.includes(sourceMineral)).sort((a, b) => a.orbit - b.orbit)
    : [], [catalog.targets, mapReachableIds, sourceMineral])
  const hasMoonExpedition = player.completedMissions?.some(record => record.targetId === 'moon' && record.id !== 'story-planet-scan-satellite-launch') ?? false
  const [pickedId, setPickedId] = useState<string | null>(() => requestedSite?.targetId ?? initialPlan?.targetId ?? firstMissionTargetId ?? (!hasMoonExpedition ? 'moon' : null) ?? (pendingMissionBoardTab() === 'program' ? 'earth' : null) ?? mineralSources[0]?.id ?? null)
  const [plannerOpen, setPlannerOpen] = useState(false)
  useEffect(() => {
    onSceneChange?.({ view: view === 'outer' ? 'outer' : 'inner', selectedLocationId: pickedId })
  }, [view, pickedId, onSceneChange])
  const [, setRunId] = useState<string | null>(null)
  const picked = pickedId ? catalog.targets.find(t => t.id === pickedId) ?? null : null
  const locationName = pickedId === 'earth' ? 'Earth' : picked ? shortName(picked.name) : null
  const locationSteps = pickedId ? steps.filter(step => agencyStepLocation(step, catalog.missions) === pickedId) : []
  const locationCards = pickedId ? cards.filter(item => item.targetIds.includes(pickedId)) : []
  const agencyCards = locationCards.filter(item => !item.client && item.mission.category !== 'free-mining' && !item.mission.id.startsWith('self-directed-') && !locationSteps.some(step => step.id === item.mission.id))
  const clientCards = locationCards.filter(item => item.client)
  // A run tied to one body (a probe's targeted run) is offered only there.
  const mapMode: MapMode = tab === 'free' ? 'pick' : 'ambient'
  const visibleTargets = sourceMineral
    ? mineralSources.filter(target => player.explorationUnlocked || target.id === 'moon')
    : missionBoardMapTargets(catalog.targets, player.explorationUnlocked, mapReachableIds, currentMissionTargetIds)
  // A filtered moon still needs its parent on the map to remain reachable.
  const parentIds = new Set(visibleTargets.flatMap(target => moonParent(target.id) ?? []))
  const mapTargets = [...visibleTargets, ...catalog.targets.filter(target => parentIds.has(target.id) && !visibleTargets.some(visible => visible.id === target.id))]
  const sourceMineralName = sourceMineral ? catalog.minerals[sourceMineral]?.name ?? sourceMineral : null
  const selectedLocationScanned = !!picked && locationScanned(player, picked.id)
  const chartedLandmark = picked ? player.chartedBodies?.[picked.id]?.landmarkId : undefined
  const chartedLandmarkLabel = chartedLandmark?.split('-').slice(1).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ')
  const completedAtLocation = picked ? (player.completedMissions ?? []).filter(record => record.targetId === picked.id) : []
  const explorationStatus = !selectedLocationScanned ? 'Uncharted' : completedAtLocation.some(record => /lander|landing|rover/i.test(record.id)) ? 'Surface explored' : completedAtLocation.some(record => /flyby/i.test(record.id)) ? 'Flyby complete' : 'Charted'
  const availableMissionCount = locationSteps.filter(step => step.state === 'available' || step.state === 'current').length
      + agencyCards.filter(item => item.unlocked).length
      + clientCards.filter(item => item.unlocked).length
  const locationPanelWidth = availableMissionCount >= 4 ? 'min(58vw, 760px)' : 'min(46vw, 560px)'

  useEffect(() => clearMissionBoardTab(), [])

  useEffect(() => {
    const first = mineralSources[0]
    if (!first) return
    const parentId = moonParent(first.id)
    setMoonParentId(parentId ?? null)
    setView(parentId ? 'moons' : first.type === 'asteroid' ? 'belt' : first.orbit <= 4 ? 'inner' : 'outer')
    // Only on open: the player may pan the map afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
      if (chainNextScreen(player, chain) === 'radio-meteors') { onOpenEvent(event.id); return }
      const runId = getShower(chain.eventId)?.runMissionId
      if (runId && catalog.missions.some(mission => mission.id === runId)) { onAccept(runId); return }
    }
    if (event.id === 'orionids-2026' || event.id === 'draconids-2026' || event.id === 'leonids-2026' || event.id === 'geminids-2026') {
      // SSL-714: mission 2 (and listening on afterwards) happens on the community receiver, ORI-1.
      if (event.id === 'orionids-2026' && (player.orionidsEventStage ?? 0) >= 1) {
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
      const target = catalog.targets.find(candidate => candidate.type === 'asteroid' && freeRuns.some(run =>
        Object.keys(run.requires.minerals).some(mineral => candidate.minerals.includes(mineral))))
      chooseTab('free')
      setView('belt')
            setPickedId(target?.id ?? null)
      setRunId(null)
      return
    }
    onOpenEvent(event.id)
  }

  const signalColor = 'var(--ln-board-amber)'
  const atlasEventLink = events.spacetober.links.find(link => link.href === ATLAS_ORIONIDS_CHECKIN.href)
  const chooseTab = (next: MissionBoardTab) => {
    if (next === 'events' && !player.explorationUnlocked) return
    rememberMissionBoardTab(next)
    setTab(next)
  }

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
      return <LocationScan target={target} kind={selectedKind} player={player} onStart={onStartScan} onCapture={onCaptureScan} onCancel={onCancelScan} onResolve={onResolveScan} onSurveyMissionComplete={onSurveyMissionComplete} onClose={() => setAnomalyId(null)} onLaunchSatellite={targetId => onAccept('story-planet-scan-satellite-launch', targetId)} />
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
  if (scanningTarget) return <LocationScan target={scanningTarget} kind={scanAnomaly?.type} player={player} onStart={onStartScan} onCapture={onCaptureScan} onCancel={onCancelScan} onResolve={onResolveScan} onSurveyMissionComplete={onSurveyMissionComplete} onLaunchSatellite={targetId => onAccept('story-planet-scan-satellite-launch', targetId)} onClose={() => { if (scanAnomaly) setAnomalyId(scanAnomaly.id); else setPickedId(scanningTarget.id); setScanTarget(null) }} />

  return <div className={styles.scene} data-testid="mission-setup-scaffold" data-screen="missions" data-tab={tab}>
    <section className={styles.dispatch} style={{ '--signal': signalColor, '--location-width': locationPanelWidth } as CSSProperties} data-testid="mission-board" aria-label="Mission board">
      <ScreenFrame surface="solar-system-map" scene={{ kind: 'solar-system-map', view: view === 'outer' ? 'outer' : 'inner', selectedLocationId: pickedId }} chrome="floating">
      <GalaxyMap liveEvent={tab === 'free' && liveMapEvent ? { name: liveMapEvent.name, onOpen: () => setMapEventOpen(true) } : undefined} showOuterSystem={player.explorationUnlocked || mapTargets.some(target => target.orbit > 4)} showAsteroidBelt={player.explorationUnlocked || mapTargets.some(target => target.type === 'asteroid')} balance={player.francs} infrastructureTargets={[...Object.keys(player.probes ?? {}), ...Object.keys(player.remoteStorage ?? {})]} anomalies={player.explorationUnlocked ? liveAnomalies : []} onAnomaly={chooseAnomaly} anomalyNow={anomalyNow} targets={mapTargets} candidates={mapTargets.map(target => target.id)} mode={mapMode} shipTargets={[...(player.activeMission && (player.missionRunId || player.missionPhase) ? [player.activeMission.target?.id ?? player.activeMission.mission?.targetId] : []), ...(player.pausedMissionRuns ?? []).map(run => run.targetId)].filter((id): id is string => !!id)} view={view} moonParentId={moonParentId} onOpenMoons={tab === 'free' ? id => { setPickedId(null); setRunId(null); setMoonParentId(id); setView('moons') } : undefined} locationOpen={tab === 'free' && !!locationName} onView={next => { if ((next === 'outer' && !player.explorationUnlocked && !mapTargets.some(target => target.orbit > 4)) || (next === 'belt' && !mapTargets.some(target => target.type === 'asteroid'))) return; setView(next); if (tab === 'free') setPickedId(null) }}
        selectedId={tab === 'free' ? pickedId : null} onPick={id => {
          if (id === 'earth') onClose()
          else { setPlannerOpen(false); setPickedId(id); setRunId(null) }
        }} />
      {tab === 'free' && player.explorationUnlocked && <button type="button" className={styles.eventsCorner} data-testid="mission-board-special-events" onClick={() => chooseTab('events')}>Special events <span aria-hidden="true">{eventCards.length}</span></button>}
      {tab==='free' && <aside className={styles.anomalyTrips} aria-label="Active trips and scans">
        {player.activeScan && (catalog.targets.some(target => target.id === player.activeScan!.targetId) || anomalies.some(target => target.id === player.activeScan!.targetId) ? <button type="button" onClick={() => setScanTarget(player.activeScan!.targetId)}>Resume location scan · {player.activeScan.readings ?? 0}/3</button> : <button type="button" onClick={onCancelScan}>Clear expired target scan</button>)}
        {claims.filter(c=>!c.collected).map(c=><button key={c.id} onClick={()=>chooseAnomaly(c.anomaly)} aria-label={`Resume ${c.kind === 'comet' ? 'comet' : 'asteroid'} mining`}>{c.kind === 'comet' ? 'Comet' : 'Asteroid'} · {c.finish>anomalyNow?remaining(c.finish-anomalyNow):(c.hits ?? 0)>=3?'Haul ready':`${c.hits ?? 0}/3 pockets`}</button>)}
      </aside>}
      {tab === 'free' ? (locationName ? <article className={styles.locationPanel} data-exploration={selectedLocationScanned ? 'charted' : 'uncharted'} data-testid="mission-board-solar">
        <header className={styles.dockHead}>{locationName && <div className={styles.locationWorld}><MapGlobe target={picked ?? undefined} /></div>}<div className={styles.dockWho}>
          <span className={styles.explorationLabel}>EXPLORATION · {explorationStatus}</span><h2>{locationName ?? 'Choose a location'}</h2>
        </div>{locationName && <button type="button" className={styles.clearFilter} aria-label="Back to map" onClick={() => setPickedId(null)}>Back to map</button>}</header>
        {sourceMineralName && <p className={styles.dockBrief}>Showing locations with {sourceMineralName}. <button type="button" onClick={() => setSourceMineral(null)}>Show all locations</button></p>}
        {plannerOpen && pickedId ? <MissionPlannerScreen embedded player={player} catalog={catalog} initialPlan={initialPlan} initialTargetId={pickedId} onBack={() => setPlannerOpen(false)} onSave={plan => onSavePlan?.(plan)} onReview={onAccept} onScan={id => { setPlannerOpen(false); setScanTarget(id) }} /> : locationName && <div className={styles.locationMissions}>
          {picked && (locationScanned(player, picked.id) || player.explorationUnlocked || scanInstrumentLaunched(player)) && <section className={styles.locationScanGate} aria-label="Location scan">
            <h3>{locationScanned(player, picked.id) ? 'Landmark on map' : 'Optional charting'}</h3>
            <p>{locationScanned(player, picked.id) ? `${chartedLandmarkLabel ?? 'This location'} is marked on your map. Flights remain available.` : scanInstrumentLaunched(player) ? 'Position the satellite in orbit to start an optional background scan. Flights are available now.' : 'Charting is an optional satellite trip. Choose a flight below whenever you are ready.'}</p>
            {locationScanned(player, picked.id) ? null : scanInstrumentLaunched(player) ? <button type="button" onClick={() => setScanTarget(player.activeScan?.targetId ?? picked.id)}>{player.activeScan ? 'Resume location chart' : 'Chart location'}</button> : tutorialBlocked && player.activeMission ? <>
              <p>Finish your current flight before starting the survey satellite launch.</p>
              <button type="button" onClick={onResumeCurrentMission ?? onClose}>{onResumeCurrentMission ? 'Resume current flight' : 'Return to Base'}</button>
            </> : <button type="button" data-testid="launch-scanning-satellite" onClick={() => onAccept('story-planet-scan-satellite-launch', picked.id)}>Launch optional satellite</button>}
          </section>}

          {player.explorationUnlocked && picked && <section className={styles.miningTrip} aria-label="Mining trip"><h3>Mining trip</h3><p>Mine what you find and bring it home.</p><button type="button" disabled={tutorialBlocked} onClick={() => onAccept(SELF_DIRECTED_MINING_MISSION_ID, picked.id)}>Launch mining trip</button></section>}
          <section aria-label="Operations" data-testid="location-agency-missions">
            {locationSteps.length === 0 && agencyCards.length === 0 && <p>No missions available here yet.</p>}
            {locationSteps.map(step => { const mission = catalog.missions.find(item => item.id === step.id); return <article className={styles.locationMission} key={step.id} data-testid={`location-step-${step.id}`}>
              {mission ? <><span className={styles.locationIcon} data-kind={contractGroup(mission)}><MissionGlyph mission={mission} /></span><div><strong>{step.title}</strong><small>{STEP_STATE_LABEL[step.state]}</small><MissionAtAGlance mission={mission} /></div></> : <ProgramStepFallback step={step} />}
              <button type="button" disabled={step.state === 'locked' || step.state === 'done' || tutorialBlocked || (!!mission && !!pickedId && missionNeedsScan(player, mission, pickedId))} onClick={() => startStep(step)}>{step.state === 'locked' ? 'Locked' : step.state === 'done' ? 'Done' : 'Select'}</button>
              <details><summary>Mission details</summary><p>{step.brief}</p><p>{step.state === 'locked' ? step.lockLine : step.detail}</p></details>
            </article> })}
            {agencyCards.map(item => <article className={styles.locationMission} key={item.mission.id}>
              <span className={styles.locationIcon} data-kind={contractGroup(item.mission)}><MissionGlyph mission={item.mission} /></span><div><strong>{item.mission.title}</strong><MissionAtAGlance mission={item.mission} /></div>
              <button type="button" disabled={!item.unlocked || tutorialBlocked || (!!pickedId && missionNeedsScan(player, item.mission, pickedId))} onClick={() => { onAccept(item.mission.id); if (pickedId) onPickTarget?.(pickedId) }}>Select</button>
              {item.mission.deliveryTargetId && !locationScanned(player, item.mission.deliveryTargetId) && <button type="button" onClick={() => setScanTarget(item.mission.deliveryTargetId!)}>Scan delivery location →</button>}
              <details><summary>Mission details</summary><p>{item.mission.brief}</p>{!item.unlocked && <p>{item.lockedDetail}</p>}</details>
            </article>)}
          </section>
          <section aria-label="Client missions" data-testid="location-client-missions">
            <h3>Client missions</h3>
            {clientCards.length === 0 && <p>No client missions available here right now.</p>}
            {clientCards.map(item => <article className={styles.locationMission} key={item.mission.id}>
              <span className={styles.locationIcon} data-kind={contractGroup(item.mission)}><MissionGlyph mission={item.mission} /></span><div><strong>{item.mission.title}</strong><small>{item.client?.name} · {formatCurrency(item.displayPayout, { compact: true })}</small><MissionAtAGlance mission={item.mission} /></div>
              <button type="button" disabled={!item.unlocked || tutorialBlocked || (!!pickedId && missionNeedsScan(player, item.mission, pickedId))} data-testid={`location-accept-${item.mission.id}`} onClick={() => { onAccept(item.mission.id); if (pickedId) onPickTarget?.(pickedId) }}>Select</button>
              {item.mission.deliveryTargetId && !locationScanned(player, item.mission.deliveryTargetId) && <button type="button" onClick={() => setScanTarget(item.mission.deliveryTargetId!)}>Scan delivery location →</button>}
              <details><summary>Mission details</summary><p>{item.mission.brief}</p>{!item.unlocked && <p>{item.lockedDetail}</p>}{Object.entries(item.mission.requires.minerals).length > 0 && <p>Requires: {Object.entries(item.mission.requires.minerals).map(([id, amount]) => `${amount} ${catalog.minerals[id]?.name ?? id}`).join(', ')}</p>}</details>
            </article>)}
          </section>
          {player.explorationUnlocked && <section aria-label="Custom mission planning"><h3>Delivery</h3><button type="button" onClick={() => setPlannerOpen(true)}>Plan delivery</button></section>}
        </div>}
      </article> : null) : <div className={`${styles.sheet} ${tab === 'events' ? styles.eventSheet : ''}`}>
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
      </div>}
      </ScreenFrame>
    </section>
  </div>
}
