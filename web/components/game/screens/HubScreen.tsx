'use client'
import { isLegacyClientRun } from '@/lib/release-route-recovery'
import { releaseRouteAllowed } from '@/lib/inner-system'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BaseFacility, BaseFacilityLayout } from '@takeon/base-scene'
import { CLIENTS, CLIENT_AFFINITY_MISSION_THRESHOLD, ROCKET_MODELS, rocketModelForConfig, type Client, type RocketConfig, type Target } from '@/lib/data'
import { rocketPadLevel } from '@/lib/data/rockets'
import type { Player, Screen } from '@/game-context'
import { BaseMenuSheet, type BaseMenuItem } from '@/components/game/hub/BaseMenuSheet'
import { clientContractsUnlocked } from '@/lib/progression/playerOutpost'
import { HubClockWidget } from '@/components/game/hub/HubClockWidget'
import NotificationBell from '@/components/game/NotificationBell'
import { formatCurrency } from '@/lib/format'
import { openFriends, openSettings } from '@/lib/mining/openChrome'
import { useHelp } from '@/components/ui/useHelp'
import { padNeedsService } from '@/lib/data/building-levels'
import ActionConfirmBar from '@/components/game/ActionConfirmBar'
import { PAD_LAUNCHES_BETWEEN_SERVICE, PAD_SERVICE_COST } from '@/lib/data/building-levels'
import { agencyTier } from '@/lib/agency/construction-translation'
import { baseFacilitiesFor, baseLayoutFor } from '@/lib/scene/base-environment'
import styles from './BaseScene.module.css'
import { AgencyColourPicker } from './AgencyColourPicker'
import { BIOME_PITCH } from '@/lib/scene/biome-pitch'
import { EARTH_BIOMES, sanitizeEarthBiome } from '@/lib/scene/base-world'
import type { HubPromptKey } from '@/lib/hub-prompts'
import { useTimeOfDay } from '@/lib/hooks/useTimeOfDay'
import { HubTerrainScene } from '@/components/game/hub/HubTerrainScene'
import { missionResumeScreen } from '@/lib/mission-resume'
import { requestMissionBoardScan, requestMissionBoardSite, requestMissionBoardTab } from '@/lib/mission-board-nav'
import { SCENE_NAMES } from '@/lib/ui-strings'
import { agencyRocket } from '@/lib/rockets'
import { nextStep } from '@/lib/next-step'
import { useResearchPassport } from '@/lib/research/useResearchPassport'
import { hasRealTessClassification, planetHuntersTelescopeInFlight, planetHuntersTelescopeOwned, planetHuntersUnlocked } from '@/lib/planet-hunters'
import { PASSPORT_GOAL, weeklyRocketPart } from '@/lib/data/weeklyRocketParts'
import { BatteryCharging, Building2, Gem, Orbit, RadioTower, Rocket, Snowflake, type LucideIcon } from 'lucide-react'
import MapPlanet3D from './MapPlanet3D'
import TakeonBodyPlaceholder from './TakeonBodyPlaceholder'
import { terrainLookForTarget } from '@/lib/takeon/terrainColour'

export { EARTH_BASE_STRUCTURE_SIZES } from '@/components/game/hub/EarthBaseModules'

interface HubScreenProps {
  nextFlight?: (onService: () => void) => React.ReactNode
  player: Player
  clients?: Record<string, Client>
  rocket?: RocketConfig
  onUpdatePlayer?: React.Dispatch<React.SetStateAction<Player>>
  targets?: Target[]
  rocketVariant?: 'explorer' | 'prospector'
  onboardingActive?: boolean
  coachVisible?: boolean
  onFocusBuilding: (building: string) => void
  onOpenScene: (scene: Screen) => void
  onResumeFlight?: () => void
  onResumeRun?: (key: string) => void
  onAbandonMission?: (opts?: { confirmed?: boolean; waivePenalty?: boolean }) => void
  onPointTelescope?: (instrument: { id: string }) => void
  onDismissHubPrompt?: (key: HubPromptKey) => void
  onServiceLaunchpad?: () => void
  onOpenEvents?: (eventId?: string) => void
  communityResearch?: unknown
  onOpenCommunity?: () => void
  padLanding?: boolean
  homecoming?: boolean
  homecomingRocketImage?: string
}

const PHASES = [
  { id: 'scan', label: 'Scan' },
  { id: 'flyby', label: 'Flyby' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'land', label: 'Land' },
  { id: 'outpost', label: 'Outpost' },
] as const
const PHASE_BY_GUIDE: Partial<Record<string, number>> = {
  'launch-scanner': 0, chart: 0, 'finish-scan': 0, flyby: 1, orbiter: 2, land: 3, outpost: 4,
}

interface AgencyOrbitUnit {
  id: string
  name: string
  destination: string
  status: string
  image?: string
  runKey?: string
  runLocked?: boolean
}

function AgencyEarth() {
  const [ready, setReady] = useState(false)
  const onReady = useCallback((value: boolean) => setReady(value), [])
  const earth = { id: 'earth', type: 'planet' as const }
  return <span className={styles.agencyPlanet} data-rendered={ready || undefined} aria-hidden="true">
    {!ready && <TakeonBodyPlaceholder target={earth} />}
    <MapPlanet3D targetId="earth" colours={terrainLookForTarget(earth).ground} onReady={onReady} />
  </span>
}

export default function HubScreen({ player, clients = CLIENTS, rocket, onUpdatePlayer, targets = [], onFocusBuilding, onOpenScene, onResumeFlight, onResumeRun, onAbandonMission, onServiceLaunchpad, padLanding = false, homecoming = false, homecomingRocketImage }: HubScreenProps) {
  const sceneRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 1, height: 1 })
  const [debugCoordinates, setDebugCoordinates] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [servicingPad, setServicingPad] = useState(false)
  const [abortingMission, setAbortingMission] = useState(false)
  const [launchpadOpen, setLaunchpadOpen] = useState(false)
  const [agencyOverviewOpen, setAgencyOverviewOpen] = useState(false)
  const [expandedClientId, setExpandedClientId] = useState<string | null>(null)
  const [agencyTray, setAgencyTray] = useState(false)
  const [choiceTab, setChoiceTab] = useState<'colour' | 'landscape'>('colour')
  const [accent, setAccent] = useState(player.agencyAccent?.id ?? 'blue')
  const [baseBiome, setBaseBiome] = useState(sanitizeEarthBiome(player.earthBiome))
  const [flightNow, setFlightNow] = useState(() => Date.now())
  const help = useHelp('hub')
  const { grade: timeGrade } = useTimeOfDay()
  const { data: passportData, status: passportStatus } = useResearchPassport(agencyOverviewOpen, player.researchStamps)

  useEffect(() => {
    if (player.missionPhase !== 'transit' || !player.activeMission || player.arrivalAt == null) return
    const timer = window.setInterval(() => setFlightNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [player.missionPhase, player.activeMission?.id, player.arrivalAt])

  useEffect(() => {
    setDebugCoordinates(new URLSearchParams(window.location.search).get('terrainDebug') === '1')
  }, [])

  const facilities = useMemo<BaseFacility[]>(() => baseFacilitiesFor(player), [player])

  useEffect(() => {
    const element = sceneRef.current
    if (!element) return
    const update = () => {
      const width = element.clientWidth || window.innerWidth || 1280
      const height = element.clientHeight || window.innerHeight || 720
      setSize(current => current.width === width && current.height === height ? current : { width, height })
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const layout = useMemo<BaseFacilityLayout[]>(() => baseLayoutFor(size.width, size.height, facilities), [facilities, size.width, size.height])
  const selectedRocketForPad = player.stagedRockets?.find(rocket => rocket.id === player.selectedStagedRocketId)
  const rocketOnPad = !homecoming && selectedRocketForPad?.location === 'launchpad'

  const padWorn = padNeedsService(player)
  const launchpadLevel = agencyTier(player, 'launch')
  const nextPadUpgrade = launchpadLevel < 3 ? {
    level: launchpadLevel + 1,
    cost: launchpadLevel === 1 ? 10_000_000 : 20_000_000,
    title: launchpadLevel === 1 ? 'Surveyor-class rockets' : 'Bulk-hauler class',
    effects: launchpadLevel === 1 ? '25% faster rocket builds · service every 14 launches' : '50% faster rocket builds · service every 20 launches',
  } : null
  const selectedPadRocket = player.stagedRockets?.find(rocket => rocket.id === player.selectedStagedRocketId && rocket.location === 'launchpad')
  const padRocketName = selectedPadRocket ? ROCKET_MODELS.find(model => model.id === selectedPadRocket.rocketId)?.name ?? 'Rocket on the pad' : undefined
  const nextRocket = ROCKET_MODELS
    .filter(model => model.tier > agencyRocket(player).tier)
    .sort((a, b) => a.tier - b.tier)[0]
  const launchAction = player.pendingLaunch
    ? () => onOpenScene('fab')
    : player.activeMission
      ? () => onOpenScene(missionResumeScreen(player))
      : () => onOpenScene('missions')
  const launchLabel = player.pendingLaunch ? 'Prepare rocket' : player.activeMission ? 'Resume flight' : 'Launch'
  // One next step, always. It follows chart -> flyby -> orbit -> land -> outpost.
  const guide = nextStep(player)
  const phaseProgress = PHASE_BY_GUIDE[guide.id] ?? (player.firstOutpostPlacedAt ? PHASES.length : -1)
  const launchScreen = player.pendingLaunch ? 'fab' : player.activeMission ? missionResumeScreen(player) : 'missions'
  const sameAction = guide.screen === launchScreen && !player.pendingLaunch && (guide.id === 'resume' || (guide.screen === 'missions' && !guide.targetId))
  const openGuide = () => {
    if (guide.screen === 'missions') requestMissionBoardTab(guide.boardTab ?? 'free')
    if (guide.screen !== 'missions' || !guide.targetId) { onOpenScene(guide.screen); return }
    if (guide.id === 'finish-scan' || guide.id === 'chart' || guide.id === 'launch-scanner') requestMissionBoardScan(guide.targetId)
    else requestMissionBoardSite('free', guide.targetId)
    onOpenScene('missions')
  }
  const telescopeFlightOpen = planetHuntersTelescopeInFlight(player)
  const telescopeOwned = planetHuntersTelescopeOwned(player)
  const telescopeNotice = planetHuntersUnlocked(player) && !telescopeOwned && !telescopeFlightOpen
    ? [{ id: 'planet-hunters-telescope', title: 'Planet Hunters telescope unlocked', body: 'Your outpost is operating. Deploy PH-1 into Earth orbit from the next step below, then classify real TESS light curves.' }]
    : telescopeOwned && !hasRealTessClassification(player)
      ? [{ id: 'planet-hunters-observe', title: 'Planet Hunters telescope online', body: 'PH-1 is in orbit. Open Planet Hunters to point it at a sky sector and review a real light curve.' }]
      : []
  const statusNotices = [
    ...(player.activeMission ? [{ id: 'active-mission', title: 'Mission in progress', body: 'Your spacecraft is away. Jump in or abort the flight from Base.' }] : []),
    ...telescopeNotice,
    ...(player.scanFollowUp ? [{ id: 'scan-follow-up', title: 'Scan follow-up ready', body: 'A recent scan has a research follow-up waiting for review.' }] : []),
    ...(padWorn ? [{ id: 'launchpad-service', title: 'Launchpad service needed', body: 'Service the pad before preparing another launch.' }] : []),
  ]
  const activeFlightRocket = rocket ? rocketModelForConfig(rocket) : ROCKET_MODELS[0]
  const activeFlightTarget = player.activeMission?.target?.name
    ?? targets.find(target => target.id === (player.activeMission?.target?.id ?? player.activeMission?.mission?.targetId))?.name
  const activeTransit = player.missionPhase === 'transit' && !!player.activeMission && player.arrivalAt != null && player.transitStartedAt != null
  const transitDuration = activeTransit ? Math.max(1, player.arrivalAt! - player.transitStartedAt!) : 1
  const transitProgress = activeTransit ? Math.min(100, Math.max(0, (flightNow - player.transitStartedAt!) / transitDuration * 100)) : 0
  const transitRemainingMs = activeTransit ? Math.max(0, player.arrivalAt! - flightNow) : 0
  const transitTimeLabel = transitProgress >= 100 ? 'ARRIVED' : transitRemainingMs >= 60_000
    ? `${Math.floor(transitRemainingMs / 60_000)}m ${Math.ceil((transitRemainingMs % 60_000) / 1000)}s`
    : `${Math.ceil(transitRemainingMs / 1000)}s`
  const abortPenalty = Math.round((player.activeMission?.mission?.payout.francs ?? 0) * 0.1)
  const abortDescription = `Stop this flight and return to Base? Unclaimed cargo and payout are lost.${abortPenalty > 0 ? ` A ${formatCurrency(abortPenalty)} penalty applies.` : ''} Delivered cargo and site stock stay on site.`
  const activeUnits: AgencyOrbitUnit[] = [
    ...(player.activeMission ? [{
      id: 'current-flight', name: activeFlightRocket.name,
      destination: activeFlightTarget ?? player.activeMission.label,
      status: player.missionPhase === 'transit' ? 'IN TRANSIT' : 'ON MISSION', image: activeFlightRocket.img,
    }] : []),
    ...(player.pausedMissionRuns ?? []).map((run, index) => {
      const model = rocketModelForConfig(run.rocket)
      return { id: run.key || `paused-flight-${index}`, name: model.name, destination: targets.find(target => target.id === run.targetId)?.name ?? run.targetId, status: run.missionPhase === 'transit' ? 'IN TRANSIT' : 'PAUSED', image: model.img, runKey: run.key, runLocked: isLegacyClientRun(run.activeMission) || !releaseRouteAllowed(run.targetId, run.deliveryTargetId, run.activeMission?.mission?.deliveryTargetId, run.activeMission?.mission?.customPlan?.targetId) }
    }),
  ]
  const instrumentUnits: AgencyOrbitUnit[] = [
    ...Object.entries(player.probes ?? {}).map(([id, probe]) => ({
      id: `probe-${id}`, name: 'Survey probe', destination: targets.find(target => target.id === id)?.name ?? id,
      status: `${Object.keys(probe.readings ?? {}).length} sectors`,
    })),
    ...(player.planetScanSatelliteLaunchedAt ? [{ id: 'planet-scan', name: 'Planet scanner', destination: 'Earth orbit', status: 'ONLINE', image: '/art/payloads/planetary-survey-satellite.svg' }] : []),
    ...(player.transitSatelliteLaunchedAt ? [{ id: 'transit-satellite', name: 'Transit satellite', destination: 'Solar orbit', status: 'ONLINE' }] : []),
    ...(player.deepSpaceTelescopeLaunchedAt ? [{ id: 'space-telescope', name: 'Space telescope', destination: 'Deep space', status: 'ONLINE' }] : []),
    ...(player.saturnImagerLaunchedAt ? [{ id: 'saturn-imager', name: 'Saturn imager', destination: 'Saturn orbit', status: 'ONLINE' }] : []),
  ]
  const agencyOrbitUnits = [...activeUnits, ...instrumentUnits]
  const passportWeeks = [...Object.values(player.researchPassportWeeks ?? {}), ...(passportData?.weeks ?? [])]
  const currentPassport = passportWeeks.sort((a, b) => b.week.localeCompare(a.week))[0]
  const currentPassportGoal = currentPassport?.goal ?? PASSPORT_GOAL
  const currentPassportPct = currentPassport ? Math.min(100, Math.max(0, currentPassport.total / currentPassportGoal * 100)) : 0
  const currentRocketPart = currentPassport ? weeklyRocketPart(currentPassport.week) : undefined
  const availableClientTier = player.missionsDone >= 12 ? 5 : player.missionsDone >= 9 ? 4 : player.missionsDone >= 6 ? 3 : player.missionsDone >= 5 ? 2 : 1
  const outpostBuilt = clientContractsUnlocked(player)
  const clientRoster = Object.values(clients).filter(client => client.unlockTier <= availableClientTier).sort((a, b) => (player.clientMissions?.[b.id] ?? 0) - (player.clientMissions?.[a.id] ?? 0))
  const clientIcons: Record<string, LucideIcon> = {
    'helios-propulsion-depot': Rocket,
    'arcturus-battery-systems': BatteryCharging,
    'ferrum-orbital-construction': Building2,
    'atlas-aggregate': Orbit,
    'ceres-volatiles-collective': Snowflake,
    'helioforge-metals': Gem,
    'kepler-materials': Orbit,
    'nightjar-systems': RadioTower,
  }
  const affinityValue = (id: string) => Math.max(0, player.clientMissions?.[id] ?? 0)
  const menuItems: BaseMenuItem[] = [
    ...(planetHuntersUnlocked(player) ? [{
      id: 'planet-hunters',
      icon: 'research' as const,
      label: 'Planet Hunters',
      detail: telescopeOwned ? 'Classify space telescope light curves' : telescopeFlightOpen ? 'Telescope launch in progress' : 'Telescope unlocked · launch it, then classify light curves',
      onSelect: () => { setMenuOpen(false); onOpenScene('tess-discovery') },
    }] : []),
    { id: 'friends', icon: 'friends', label: 'Friends', detail: 'Calls, requests, gifts and visits', onSelect: openFriends },
    ...(onUpdatePlayer ? [{ id: 'appearance', icon: 'settings' as const, label: 'Agency appearance', detail: 'Choose colours and base landscape', onSelect: () => { setAccent(player.agencyAccent?.id ?? 'blue'); setAgencyTray(true) } }] : []),
    { id: 'settings', icon: 'settings', label: 'Settings', detail: 'Sound, display and account', onSelect: openSettings },
  ]
  const handleFacility = (id: string) => {
    if (id === 'launchpad') return setLaunchpadOpen(true)
    if (id === 'control-station') return setAgencyOverviewOpen(true)
    if (id === 'surface-silo') return onOpenScene('surface-silo')
    if (id === 'hangar') return onFocusBuilding('hangar')
  }

  return <main className={styles.root} data-screen="hub" aria-label={SCENE_NAMES.base}>
    <div ref={sceneRef} className={styles.scene} data-testid="base-camera">
      <HubTerrainScene facilities={facilities} layout={layout} biome={baseBiome} time={timeGrade} rocketOnPad={rocketOnPad} padRocketId={selectedRocketForPad?.rocketId} debugCoordinates={debugCoordinates} />
      {homecoming && homecomingRocketImage && layout.filter(item => item.id === 'launchpad').map(pad => <div key={pad.id} className={styles.returningStage} data-testid="pad-rocket" data-landing={padLanding ? 'true' : 'false'} style={{ left: pad.x + pad.width * .5, top: pad.y + pad.height * .515, width: pad.width * .6, height: pad.height * 1.82, '--stage-height': `${pad.height * 1.82}px`, '--stage-width': `${pad.width * .6}px` } as React.CSSProperties}>
        <img src={homecomingRocketImage} alt="" />
        {padLanding && <span className={styles.returnFlame} />}
      </div>)}
      <div className={styles.facilityLayer}>
        {layout.map(item => {
          const isPad = item.id === 'launchpad'
          return <button key={item.id} type="button" className={styles.facility} data-facility={item.id} aria-label={`${item.label}${isPad && padWorn ? ', service needed' : ''}`} onClick={() => handleFacility(item.id)} style={{ left: item.x, top: item.y - (isPad ? item.height * .5 : 0), width: item.width, height: item.height * (isPad ? 1.5 : 1) }}>
            <span>{item.label}</span>
          </button>
        })}
      </div>
      <header className={styles.hud} aria-label="Base controls">
        <button className={`ln-btn ln-btn--secondary ${styles.menuButton}`} type="button" onClick={() => setMenuOpen(true)} aria-haspopup="dialog">Menu</button>
        <span className={styles.balance} aria-label={`Balance ${formatCurrency(player.francs)}`}>{formatCurrency(player.francs, { compact: true })}</span>
        <div className={styles.clock}><HubClockWidget /></div>
        <div id="hub-top-right" className={styles.notifications}><NotificationBell baseNotices={statusNotices} /></div>
        <div className={styles.help}>{help.button}</div>
      </header>
      <div className={styles.baseBadge} data-testid="hub-location-chip"><span>Earth Base</span><strong>{BIOME_PITCH[baseBiome].label}</strong></div>
    </div>

    {!homecoming && !activeTransit && !launchpadOpen && <footer className={`inst-dock ${styles.hubDock}`} aria-label="Base operations console">
      <section className={styles.nextStep} data-testid="hub-next-step" data-phases={phaseProgress >= 0} aria-label="Next step">
        <div className={styles.nextHead}>
          <span className={styles.nextStepEyebrow}><i className="inst-lamp" data-state={guide.id === 'resume' ? 'active' : 'on'} aria-hidden="true" />{guide.eyebrow}</span>
          <strong className={styles.nextTitle}>{guide.title}</strong>
          <p className={styles.nextGuide}>{guide.detail}</p>
        </div>
        {phaseProgress >= 0 && <ol className={`inst-steps ${styles.phaseRail}`} aria-label="Mission phases">
          {PHASES.map((phase, index) => {
            const state = phaseProgress >= PHASES.length || index < phaseProgress ? 'done' : index === phaseProgress ? 'active' : 'todo'
            return <li key={phase.id} className="inst-step" data-state={state} aria-current={state === 'active' ? 'step' : undefined}>{phase.label}</li>
          })}
        </ol>}
      </section>
      <div className={styles.hubKeys}>
        <button type="button" className={`ln-btn ln-btn--primary ${styles.hubKey}`} data-testid={sameAction ? 'base-launch-btn' : 'hub-next-cta'} onClick={openGuide}>{guide.cta}</button>
        {!sameAction && <button className={`ln-btn ln-btn--secondary ${styles.hubKey}`} type="button" data-testid="base-launch-btn" aria-label={player.activeMission ? 'Resume active flight' : player.pendingLaunch ? 'Continue preparing rocket' : 'Open map to plan a launch'} onClick={launchAction}>{launchLabel}</button>}
        {player.activeMission && onAbandonMission && <button className={`ln-btn ln-btn--danger ${styles.hubKey} ${styles.abortKey}`} type="button" data-testid="hub-abort-mission" onClick={() => setAbortingMission(true)}>Abort mission</button>}
      </div>
    </footer>}

    {!homecoming && activeTransit && <footer className={`inst-dock ${styles.transitFooter}`} aria-label="Rocket in transit" data-testid="base-flight-progress">
      <div className={styles.transitReadout}>
        <span className={styles.transitEyebrow}><i className="inst-lamp" data-state="active" aria-hidden="true" /> Flight in transit</span>
        <div className={styles.transitHeading}><strong>{activeFlightRocket.name}</strong><span>{activeFlightTarget ?? 'Destination'}</span></div>
      </div>
      <div className={`inst-gauge ${styles.transitGauge}`}>
        <div className="inst-gauge-row"><span>Route progress</span><b>{Math.round(transitProgress)}%</b></div>
        <div className="inst-gauge-track" role="progressbar" aria-label={`Flight to ${activeFlightTarget ?? 'destination'}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(transitProgress)}>
          <span className="inst-gauge-fill" style={{ width: `${transitProgress}%` }} /><i className="inst-gauge-marker" style={{ left: `${transitProgress}%` }} aria-hidden="true" />
        </div>
      </div>
      <dl className={`inst-readout ${styles.transitEta}`}><dt>ETA</dt><dd>{transitTimeLabel}</dd></dl>
      <div className={styles.transitControls}>
        {onAbandonMission && <button type="button" className={`ln-btn ln-btn--danger ${styles.transitAbort}`} data-testid="hub-abort-mission" onClick={() => setAbortingMission(true)}>Abort mission</button>}
        <button type="button" className={`ln-btn ln-btn--primary ${styles.transitResume}`} onClick={onResumeFlight ?? (() => onOpenScene('flight'))}>Jump in</button>
      </div>
    </footer>}

    {help.layer}
    {agencyOverviewOpen && <div className={styles.agencyBackdrop} onClick={() => setAgencyOverviewOpen(false)}>
      <section className={styles.agencyConsole} role="dialog" aria-modal="true" aria-label="Agency Hub operations" onClick={event => event.stopPropagation()}>
        <header className={styles.agencyHeader}>
          <div className={styles.agencyHeading}><span>CONTROL STATION · AGENCY HUB</span><h2>Operations overview</h2></div>
          <nav className={styles.agencyActions} aria-label="Agency Hub destinations">
            <button type="button" className="ln-btn ln-btn--secondary" onClick={() => { setAgencyOverviewOpen(false); onOpenScene('mission-history') }}>Mission log</button>
            <button type="button" className="ln-btn ln-btn--primary" onClick={() => { setAgencyOverviewOpen(false); onOpenScene('missions') }}>Plan a mission</button>
            <button type="button" className="ln-btn ln-btn--ghost" onClick={() => setAgencyOverviewOpen(false)} aria-label="Close Agency Hub">Close</button>
          </nav>
        </header>
        <div className={styles.agencyBody}>
          <section className={styles.agencyFleet} aria-label="Spacecraft and orbital equipment">
            <div className={styles.agencySectionHeading}><h3>Orbit &amp; transit</h3><span>{agencyOrbitUnits.length} deployed</span></div>
            <div className={styles.agencyOrbitView} data-empty={agencyOrbitUnits.length === 0} aria-label="Orbital fleet display">
              <span className={styles.agencyOrbitRing} />
              <span className={styles.agencyOrbitRing} data-orbit="far" />
              <AgencyEarth />
              {agencyOrbitUnits.slice(0, 5).map((unit, index) => {
                const points = [[18, 28, 26], [78, 24, 110], [87, 68, 188], [47, 82, 256], [12, 69, 330]]
                const [left, top, heading] = points[index]
                return <span key={unit.id} className={styles.agencyCraftMark} style={{ left: left + '%', top: top + '%', '--orbit-heading': `${heading}deg` } as React.CSSProperties} aria-label={unit.name + ' · ' + unit.destination + ' · ' + unit.status}>
                  {unit.image ? <img src={unit.image} alt="" /> : <span aria-hidden="true">◇</span>}
                </span>
              })}
              {agencyOrbitUnits.length === 0 && <div className={styles.agencyFleetReady}><span className={styles.agencyFleetEmptyIcon}><Orbit size={28} aria-hidden="true" /></span><span>No active deployments<br /><small>Craft appear here after launch.</small></span></div>}
            </div>
            {agencyOrbitUnits.length > 0 && <div className={styles.agencyUnitList}>
              {agencyOrbitUnits.map(unit => <div key={unit.id} className={styles.agencyUnitRow}>
                {unit.image ? <img src={unit.image} alt="" /> : <span className={styles.agencyInstrumentMark} aria-hidden="true">◇</span>}
                <span><strong>{unit.name}</strong><small>{unit.destination}</small></span>
                {unit.runKey && onResumeRun
                  ? <button type="button" className={`ln-btn ln-btn--secondary ${styles.agencyResume}`} data-testid={`agency-resume-run-${unit.runKey}`} aria-label={`Resume paused flight to ${unit.destination}`} disabled={unit.runLocked} onClick={() => { setAgencyOverviewOpen(false); onResumeRun(unit.runKey!) }}>{unit.runLocked ? 'Locked this release' : 'Resume'}</button>
                  : <b>{unit.status}</b>}
              </div>)}
            </div>}
          </section>
          <section className={styles.agencyClients} aria-label="Client affinity" data-testid="agency-client-network" data-locked={!outpostBuilt}>
            <div className={styles.agencySectionHeading}><h3>Client network</h3><span>{outpostBuilt ? `${clientRoster.length} clients` : 'Locked'}</span></div>
            {outpostBuilt ? <div className={styles.agencyClientList}>
              {clientRoster.map(client => {
                const value = affinityValue(client.id)
                const level = 1 + Math.floor(value / CLIENT_AFFINITY_MISSION_THRESHOLD)
                const withinLevel = value % CLIENT_AFFINITY_MISSION_THRESHOLD
                const ClientIcon = clientIcons[client.id] ?? Building2
                const expanded = expandedClientId === client.id
                return <article key={client.id} className={styles.agencyClientRow} data-expanded={expanded} style={{ '--client-color': client.color } as React.CSSProperties}>
                  <button type="button" className={styles.agencyClientToggle} aria-expanded={expanded} aria-controls={`client-details-${client.id}`} onClick={() => setExpandedClientId(expanded ? null : client.id)}>
                    <span className={styles.agencyClientMark}><ClientIcon size={21} strokeWidth={2.2} aria-hidden="true" /></span>
                    <span className={styles.agencyClientData}><strong>{client.name}</strong><span className={styles.agencyAffinity}>Affinity {level}<span>{withinLevel}/{CLIENT_AFFINITY_MISSION_THRESHOLD} to next</span></span><span className={styles.agencyAffinityTrack}><span style={{ width: (withinLevel / CLIENT_AFFINITY_MISSION_THRESHOLD * 100) + '%' }} /></span></span>
                    <span className={styles.agencyClientChevron} aria-hidden="true">{expanded ? '−' : '+'}</span>
                  </button>
                  {expanded && <div className={styles.agencyClientDetails} id={`client-details-${client.id}`}>
                    <p><strong>Current project</strong>{client.projectType}</p>
                    <p><strong>Preferred cargo</strong>{client.mineralPreferences.join(' · ')}</p>
                    <p><strong>Contract bonus</strong>{client.payoutNotes ?? `${Math.round(client.payoutPremium * 100)}% payout premium`} · {client.affinityNotes ?? `+${Math.round(client.affinityBonusPerMission * 100)}% affinity per completed job`}</p>
                  </div>}
                </article>
              })}
            </div> : <p>Client work unlocks after your first outpost. Complete a habitat at a landing site to open client contracts.</p>}
          </section>
        </div>
        <footer className={styles.agencyResearch} aria-label="Community research progress">
          <span className={styles.agencyResearchIcon}><img src={currentRocketPart?.img ?? '/game/assets/rooms/booster_t1_icon.png'} alt="" /></span>
          <span className={styles.agencyResearchCopy}><strong>Community research{currentRocketPart ? ' · ' + currentRocketPart.name.split(' · ')[0] : ''}</strong><small>{currentPassport ? currentPassport.total + '/' + currentPassportGoal + ' player-days · your contribution ' + currentPassport.mine + '/7 days' : passportStatus === 'offline' ? 'Connection lost · research total unavailable' : 'Weekly research tally loading'}</small></span>
          <span className={styles.agencyResearchTrack} aria-label={currentPassport ? currentPassport.total + ' of ' + currentPassportGoal + ' player-days' : 'Community progress unavailable'}><span style={{ width: currentPassportPct + '%' }} /></span>
        </footer>
      </section>
    </div>}
    {launchpadOpen && <section className={styles.launchpadDetail} aria-label="Launchpad details" data-testid="launchpad-detail">
      <div className={styles.launchpadCopy}>
        <div className={styles.launchpadEyebrow}>Launchpad · Level {launchpadLevel}</div>
        <h2>Launch site</h2>
        <p className={styles.launchpadStatus} data-state={padWorn ? 'service' : player.pendingLaunch ? 'preparing' : player.activeMission ? 'flight' : 'ready'}>
          <span aria-hidden="true" />{padWorn ? 'Service needed' : player.pendingLaunch ? 'Rocket preparation in progress' : player.activeMission ? 'Flight in progress' : padRocketName ? `${padRocketName} on the pad` : 'Ready for mission preparation'}
        </p>
        {nextRocket && <p className={styles.launchpadNext}>Next rocket: <strong>{nextRocket.name}</strong> · requires {nextRocket.missionsRequired} missions and level {rocketPadLevel(nextRocket)} launchpad</p>}
        <div className={styles.launchpadUpgrade} aria-label="Launchpad upgrade outlook">
          <strong>Upgrade outlook</strong>
          {nextPadUpgrade
            ? <p>Level {nextPadUpgrade.level} · {nextPadUpgrade.title} · {formatCurrency(nextPadUpgrade.cost, { compact: true })}<br /><span>{nextPadUpgrade.effects}</span></p>
            : <p>Level 3 · Maximum launchpad level reached.</p>}
        </div>
        {(player.pausedMissionRuns ?? []).length > 0 && <div className={styles.launchpadPaused} data-testid="launchpad-paused-runs">
          <strong>Paused flights</strong>
          <div className={styles.launchpadPausedActions}>
            {(player.pausedMissionRuns ?? []).map(run => {
              const destination = targets.find(target => target.id === run.targetId)?.name ?? run.targetId
              const label = run.activeMission?.label ?? `flight to ${destination}`
              return <button key={run.key} type="button" className="ln-btn ln-btn--secondary" data-testid={`launchpad-resume-run-${run.key}`} aria-label={`Resume paused flight: ${label}`} onClick={() => { if (!onResumeRun) return; setLaunchpadOpen(false); onResumeRun(run.key) }} disabled={!onResumeRun || isLegacyClientRun(run.activeMission) || !releaseRouteAllowed(run.targetId, run.deliveryTargetId, run.activeMission?.mission?.deliveryTargetId, run.activeMission?.mission?.targetId, run.activeMission?.target?.id, run.activeMission?.mission?.customPlan?.targetId)}>{isLegacyClientRun(run.activeMission) ? `Legacy client flight parked · ${label}` : releaseRouteAllowed(run.targetId, run.deliveryTargetId, run.activeMission?.mission?.deliveryTargetId, run.activeMission?.mission?.targetId, run.activeMission?.target?.id, run.activeMission?.mission?.customPlan?.targetId) ? `Resume ${label}` : `Locked this release · ${label}`}</button>
            })}
          </div>
        </div>}
      </div>
      <div className={styles.launchpadActions}>
        <button className="ln-btn ln-btn--ghost" type="button" onClick={() => setLaunchpadOpen(false)} aria-label="Close launchpad details">Close</button>
        {player.pendingLaunch && !padWorn && <button className="ln-btn ln-btn--secondary" type="button" data-testid="launchpad-new-mission" onClick={() => { setLaunchpadOpen(false); onOpenScene('missions') }}>New mission</button>}
        {padWorn && onServiceLaunchpad
          ? <button className="ln-btn ln-btn--primary" type="button" onClick={() => { setLaunchpadOpen(false); setServicingPad(true) }}>Service launchpad</button>
          : <button className="ln-btn ln-btn--primary" type="button" onClick={() => { setLaunchpadOpen(false); launchAction() }}>{player.pendingLaunch ? 'Continue preparation' : player.activeMission ? 'Resume flight' : 'Plan a launch'}</button>}
        {player.activeMission && onAbandonMission && <button className="ln-btn ln-btn--danger" type="button" data-testid="launchpad-abort-mission" onClick={() => { setLaunchpadOpen(false); setAbortingMission(true) }}>Abort mission</button>}
      </div>
    </section>}
    {menuOpen && <BaseMenuSheet onClose={() => setMenuOpen(false)} items={menuItems} />}
    {agencyTray && onUpdatePlayer && <div className={styles.choiceBackdrop}><section className={styles.choiceTray} role="dialog" aria-modal="true" aria-label="Your agency">
      <header><h2>Your agency</h2><button type="button" className="ln-btn ln-btn--ghost" onClick={() => setAgencyTray(false)}>Close</button></header>
      <nav aria-label="Agency choices"><button type="button" className="ln-btn ln-btn--secondary" aria-pressed={choiceTab === 'colour'} onClick={() => setChoiceTab('colour')}>Colours</button><button type="button" className="ln-btn ln-btn--secondary" aria-pressed={choiceTab === 'landscape'} onClick={() => setChoiceTab('landscape')}>Base landscape</button></nav>
      {choiceTab === 'colour' ? <AgencyColourPicker value={accent} onChange={setAccent} player={player} targets={targets} /> : <div className={styles.biomeChoices}>{EARTH_BIOMES.map(id => <button key={id} type="button" className="ln-btn ln-btn--secondary" style={{ flexDirection: 'column' }} aria-pressed={baseBiome === id} onClick={() => setBaseBiome(id)}>{BIOME_PITCH[id].label}<small>{BIOME_PITCH[id].tagline}</small></button>)}<p>{BIOME_PITCH[baseBiome].trait} · Your first choice is free.</p></div>}
      <button type="button" className="ln-btn ln-btn--primary ln-btn--block" onClick={() => { onUpdatePlayer(current => choiceTab === 'colour' ? { ...current, agencyAccent: { id: accent, updatedAt: Date.now() } } : { ...current, earthBiome: baseBiome, earthBiomeChosenAt: Date.now() }); setAgencyTray(false) }}>Save {choiceTab === 'colour' ? 'agency colour' : 'base landscape'}</button>
    </section></div>}
    {servicingPad && onServiceLaunchpad && <ActionConfirmBar eyebrow={`Level ${agencyTier(player, 'launch')} launchpad`} title="Service the launchpad" description={`It has flown ${PAD_LAUNCHES_BETWEEN_SERVICE[agencyTier(player, 'launch') - 1]} launches since its last service and holds new ones until it is serviced. ${player.francs < PAD_SERVICE_COST ? `Needs ${formatCurrency(PAD_SERVICE_COST - player.francs)} more. ` : ''}`} confirmLabel={`Service (${formatCurrency(PAD_SERVICE_COST, { compact: true })})`} confirmDisabled={player.francs < PAD_SERVICE_COST} onConfirm={() => { onServiceLaunchpad(); setServicingPad(false) }} onDismiss={() => setServicingPad(false)} />}
    {abortingMission && player.activeMission && onAbandonMission && <ActionConfirmBar eyebrow="Active flight" title="Abort mission" description={abortDescription} confirmLabel="Abort mission" onConfirm={() => { setAbortingMission(false); onAbandonMission({ confirmed: true }) }} onDismiss={() => setAbortingMission(false)} />}
  </main>
}
