'use client'

import type { ReactNode } from 'react'
import type { Catalog } from '@/lib/catalog'
import type { Player } from '@/lib/game-types'
import type { MissionRelayCardModel } from '@/lib/hooks/useMissionRelayModels'
import type { ProgramStep } from '@/lib/mission-board-view'
import { contractGroup } from '@/lib/contract-groups'
import { formatCurrency } from '@/lib/format'
import { contractWswMark } from '@/lib/mission-board-view'
import { hasFlybyMission, missionLocationGate, orbiterComplete } from '@/lib/mission-order'
import { flybyComplete, locationScanned } from '@/lib/systems/SurveyScanSystem'
import { hasOutpostAtTarget, outpostsForPlayer } from '@/lib/systems/MiningSettlementSystem'
import { workshopPartPrice } from '@/lib/launchpad/workshop'
import { moonParent } from '@/lib/solar-moons'
import { formatCompletedRunDate, type CompletedRunKind, type LocationCompletedRun } from '@/lib/location-missions'
import { MapGlobe, MissionGlyph, ProgramStepFallback, STEP_STATE_LABEL, StepGlyph, shortName, remaining } from './mission-board-bits'
import panel from './LocationPanel.module.css'

type Target = Catalog['targets'][number]
type BlockedOffer = ReturnType<typeof import('@/lib/mission-board-view').blockedBoardOffers>[number]
type StructureRow = {
  record: ReturnType<typeof import('@/lib/systems/ConstructionSystem').resolveConstructionState>
  blueprint: ReturnType<typeof import('@/lib/data').findTargetStructure>
}
type PanelQuote = ReturnType<typeof import('@/lib/mission-planner').planQuote>
type StageKind = 'scan' | 'flyby' | 'orbiter' | 'lander' | 'outpost'

const TYPE_LABEL: Record<string, string> = { planet: 'Planet', moon: 'Moon', asteroid: 'Asteroid', dwarf: 'Dwarf planet', 'dwarf-planet': 'Dwarf planet', comet: 'Comet' }

function StageGlyph({ kind }: { kind: StageKind }) {
  if (kind === 'scan') return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="5.5" /><path d="m15.2 15.2 4.8 4.8M11 8.5v5M8.5 11h5" /></svg>
  if (kind === 'flyby') return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="2.6" /><path d="M4 17c4-1 7.5-4.5 9.5-10.5M13.5 6.5h3v3" /></svg>
  if (kind === 'orbiter') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 9 6 6-3 3-6-6zM6 12 3 9l3-3 3 3M15 15l3 3 3-3-3-3M14 5c3 0 5.5 2 5.5 5.5" /></svg>
  if (kind === 'lander') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v7M8 10h8l2 6H6zM8 16l-3 4M16 16l3 4M9 21h6" /></svg>
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20h18M5 20V9h7v11M12 13h7v7M8 12h.5M8 16h.5M15.5 16h.5" /></svg>
}

function CoinGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M12 8v8M9 10h6M9 14h6" /></svg>
}

function OrbitGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><ellipse cx="12" cy="12" rx="9" ry="4.5" transform="rotate(-28 12 12)" /></svg>
}

function RocketGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c3 2 4 5 4 8l2 3-3 1-1 3-2-2-2 2-1-3-3-1 2-3c0-3 1-6 4-8Z" /><circle cx="12" cy="10" r="1.4" /></svg>
}

function PlanetGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><path d="M5 12h14M12 5c2.5 2 2.5 10 0 14M12 5c-2.5 2-2.5 10 0 14" /></svg>
}

const shortBlockReason = (reason: string) => {
  const trimmed = reason.replace(/^This contract\s+/i, '')
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
}

function MissionTile({ testId, icon, iconKind, title, count, client, stats, actions, details, locked = false }: {
  testId?: string
  icon: ReactNode
  iconKind: string
  title: string
  count?: number
  client?: string | null
  stats?: ReactNode
  actions: ReactNode
  details: ReactNode
  locked?: boolean
}) {
  return <article className={panel.mission} data-testid={testId} data-locked={locked ? 'true' : undefined}>
    <span className={panel.missionIcon} data-kind={iconKind} aria-hidden="true">{icon}</span>
    <div className={panel.missionBody}>
      <strong>{title}{(count ?? 0) > 1 && <span className={panel.countBadge} title={`${count} identical offers`}>×{count}</span>}</strong>
      {client && <small className={panel.missionClient}>{client}</small>}
      {stats && <div className={panel.missionStats}>{stats}</div>}
    </div>
    <div className={panel.missionAction}>{actions}</div>
    <details className={panel.missionDetails}><summary>Details</summary>{details}</details>
  </article>
}

export interface LocationPanelProps {
  player: Player
  catalog: Catalog
  picked: Target | null
  pickedId: string
  locationName: string
  locationMoons: Target[]
  sourceMineralName: string | null
  explorationStatus: string
  selectedLocationScanned: boolean
  selectedLocationSurveyed: boolean
  surfaceReady: boolean
  surfaceUnsupported: boolean
  unsupportedReason: string | null
  landerUnlocked: boolean
  landerFitted: boolean
  landedAtLocation: boolean
  landingRecorded: boolean
  standaloneLandingRecorded: boolean
  legacyLandingRecorded: boolean
  siteLanding: boolean
  partsDelivered: boolean
  outpostBuilt: boolean
  pickedReachable: boolean
  scanInProgressHere: boolean
  scanLaunched: boolean
  agencyRocketName: string
  agencyOrbitReach: number
  resumeOtherMission: boolean
  alternateLandingTarget?: Target
  alternateLandingCharted?: boolean
  selectedFlybyStep?: ProgramStep
  selectedOrbiterStep?: ProgramStep
  selectedLanderStep?: ProgramStep
  programSteps: ProgramStep[]
  completedRuns: LocationCompletedRun[]
  orbitalProbe: { deployedAt: number | null; rewardXp: number } | null
  agencyCards: MissionRelayCardModel[]
  displayedClientCards: Array<{ item: MissionRelayCardModel; count: number }>
  blockedHere: BlockedOffer[]
  structuresHere: StructureRow[]
  canPlanFreeFlight: boolean
  tutorialBlocked: boolean
  outpostQuote: PanelQuote | null
  now: number
  anomalyNow: number
  constructionPanel: ReactNode
  miningSettlementPanel: ReactNode
  planner: ReactNode
  onBackToMap: () => void
  onChooseLocationTarget: (target: Target) => void
  onClearSourceMineral: () => void
  onAccept: (id: string, destinationId?: string) => void
  onPickTarget?: (id: string) => void
  onScanTarget: (id: string) => void
  onResumeCurrentMission?: () => void
  onAbandonCurrentMission?: () => void
  onClose: () => void
  onOpenLanderWorkshop: () => void
  onOpenOutpostPlan: () => void
  onPlanFreeFlight: () => void
  onChooseTab: (tab: 'contracts') => void
}

export function LocationPanel({
  player, catalog, picked, pickedId, locationName, locationMoons, sourceMineralName, explorationStatus,
  selectedLocationScanned, selectedLocationSurveyed, surfaceReady, surfaceUnsupported, unsupportedReason,
  landerUnlocked, landerFitted, landedAtLocation, landingRecorded, standaloneLandingRecorded, legacyLandingRecorded,
  siteLanding, partsDelivered, outpostBuilt, pickedReachable, scanInProgressHere, scanLaunched,
  agencyRocketName, agencyOrbitReach, resumeOtherMission, alternateLandingTarget, alternateLandingCharted,
  selectedFlybyStep, selectedOrbiterStep, selectedLanderStep, programSteps, completedRuns, orbitalProbe,
  agencyCards, displayedClientCards, blockedHere, structuresHere, canPlanFreeFlight, tutorialBlocked,
  outpostQuote, now, anomalyNow, constructionPanel, miningSettlementPanel, planner,
  onBackToMap, onChooseLocationTarget, onClearSourceMineral, onAccept, onPickTarget, onScanTarget,
  onResumeCurrentMission, onAbandonCurrentMission, onClose, onOpenLanderWorkshop, onOpenOutpostPlan, onPlanFreeFlight, onChooseTab,
}: LocationPanelProps) {
  const isTrackedScan = (targetId: string | null | undefined) => !!targetId
  const startStep = (step: ProgramStep) => {
    if (step.state === 'locked' || step.state === 'done') return
    onAccept(step.id)
  }
  const otherMissionCount = programSteps.length + agencyCards.length + displayedClientCards.length
  const outposts = picked ? outpostsForPlayer(player.outposts, player.firstOutpostPlacedAt, player.landedSites) : {}
  const outpostHere = outpostBuilt && !!picked && (Object.keys(outposts).length > 0 ? hasOutpostAtTarget({ outposts }, picked.id) : landingRecorded)
  const flybyDone = !!picked && flybyComplete(player, picked.id)
  const orbitDone = !!picked && orbiterComplete(player, picked.id)
  const typeLabel = picked ? (moonParent(picked.id) ? 'Moon' : TYPE_LABEL[picked.type] ?? picked.type.replace(/[-_]/g, ' ').replace(/^./, char => char.toUpperCase())) : ''
  const nextStageKind: StageKind = resumeOtherMission ? 'flyby'
    : !selectedLocationScanned ? 'scan'
      : !surfaceReady ? (selectedFlybyStep && !flybyDone ? 'flyby' : 'orbiter')
        : outpostHere || siteLanding || landedAtLocation || standaloneLandingRecorded ? 'outpost'
          : 'lander'
  const runStage = (kind: CompletedRunKind): StageKind => kind === 'flyby' ? 'flyby' : kind === 'orbiter' ? 'orbiter' : kind === 'lander' ? 'lander' : 'scan'
  const focusObject = (anchor: string) => {
    const node = typeof document === 'undefined' ? null : document.getElementById(anchor)
    if (!node) return
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    node.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
    node.focus?.({ preventScroll: true })
  }
  const workshopPrice = formatCurrency(workshopPartPrice('lander-module-t1', player), { compact: true })
  const workshopCostDue = !!picked && !resumeOtherMission && selectedLocationScanned && surfaceReady && !surfaceUnsupported
    && landerUnlocked && !landerFitted && !outpostHere && !landedAtLocation && !standaloneLandingRecorded && !siteLanding

  return <article className={panel.panel} data-exploration={selectedLocationScanned ? 'charted' : 'uncharted'} data-testid="mission-board-solar">
    <header className={panel.heroHeader}>
      <span className={panel.heroStars} aria-hidden="true" />
      <div className={panel.heroTop}>
        {locationName && picked && <span className={panel.globe} aria-hidden="true"><MapGlobe target={picked} /></span>}
        <div className={panel.heading}>
          <span className={panel.statusPill} data-state={!selectedLocationScanned ? 'uncharted' : landingRecorded ? 'landed' : 'charted'} data-testid="location-progress-label">{explorationStatus}</span>
          <h2>{locationName ?? 'Choose a location'}</h2>
        </div>
        {locationName && <button type="button" className={`ln-btn ln-btn--ghost ${panel.back}`} aria-label="Back to map" onClick={onBackToMap}>← Map</button>}
      </div>
      {locationName && picked && <div className={panel.telemetry} aria-label="Location data">
        <span className={panel.telemetryChip}><OrbitGlyph /><span>Orbit <b>{picked.orbit}</b></span></span>
        <span className={panel.telemetryChip} data-tone={pickedReachable ? 'ok' : 'warn'}><RocketGlyph /><span>{agencyRocketName} reach <b>{agencyOrbitReach}</b></span></span>
        <span className={panel.telemetryChip}><PlanetGlyph /><span>{typeLabel}</span></span>
      </div>}
    </header>
    {locationMoons.length > 0 && <div className={panel.moons} data-testid="location-moons">
      <span>Moons</span>
      {locationMoons.map(moon => <button type="button" className="ln-btn ln-btn--secondary" key={moon.id} data-testid={`location-moon-${moon.id}`} onClick={() => onChooseLocationTarget(moon)}>{shortName(moon.name)}</button>)}
    </div>}
    {sourceMineralName && <p className={panel.filterNote}>Showing locations with {sourceMineralName}. <button type="button" className="ln-btn ln-btn--ghost" onClick={onClearSourceMineral}>Show all locations</button></p>}

    {planner ? <div className={panel.planner}>{planner}</div> : locationName && picked && <div className={panel.body}>
      <section className={panel.hero} aria-label={`${locationName} progress`} data-testid="location-next-action">
        <h3 className={`${panel.heroKicker} ${panel.srOnly}`}>Scan · flyby · orbiter · lander · outpost</h3>
        <ol className={panel.steps} aria-label="Outpost progression">
          <li data-state={selectedLocationScanned ? 'done' : 'current'}><span className={panel.stageIcon} aria-hidden="true"><StageGlyph kind="scan" /></span><span>Scan</span><small>{selectedLocationScanned ? 'Charted' : 'Next'}</small></li>
          <li data-state={flybyDone ? 'done' : selectedLocationScanned ? 'current' : 'locked'}><span className={panel.stageIcon} aria-hidden="true"><StageGlyph kind="flyby" /></span><span>Flyby</span><small>{flybyDone ? 'Complete' : selectedLocationScanned ? 'Next' : 'After scan'}</small></li>
          <li data-state={orbitDone ? 'done' : flybyDone ? 'current' : 'locked'}><span className={panel.stageIcon} aria-hidden="true"><StageGlyph kind="orbiter" /></span><span>Orbiter</span><small>{orbitDone ? 'Stable orbit' : flybyDone ? 'Next' : 'After flyby'}</small></li>
          <li data-state={surfaceUnsupported ? 'unsupported' : landedAtLocation || landingRecorded ? 'done' : surfaceReady ? 'current' : 'locked'}><span className={panel.stageIcon} aria-hidden="true"><StageGlyph kind="lander" /></span><span>Lander</span><small>{surfaceUnsupported ? 'Unsupported' : landedAtLocation || landingRecorded ? 'Landed' : !surfaceReady ? 'After orbit' : !landerUnlocked ? `Locked · ${Math.min(2, player.missionsDone)}/2 missions` : !landerFitted ? 'Unlocked · not fitted' : 'Lander fitted'}</small></li>
          <li data-state={surfaceUnsupported ? 'unsupported' : outpostHere ? 'done' : standaloneLandingRecorded ? 'current' : landedAtLocation ? 'current' : 'locked'}><span className={panel.stageIcon} aria-hidden="true"><StageGlyph kind="outpost" /></span><span>Outpost</span><small>{surfaceUnsupported ? 'Unsupported' : outpostHere ? 'Built' : siteLanding ? 'See site stock' : standaloneLandingRecorded ? partsDelivered ? 'Parts delivered' : 'Send parts' : landedAtLocation ? 'Build at site' : 'After touchdown'}</small></li>
        </ol>
        <div className={panel.nextCard}>
          <div className={panel.nextHead}>
            <span className={panel.nextIcon} aria-hidden="true"><StageGlyph kind={nextStageKind} /></span>
            <div className={panel.nextCopy}>
              <span className={panel.nextKicker}>Next step</span>
              <p role="status" className={panel.summary} data-testid="location-next-summary">
                {resumeOtherMission ? 'Finish your current flight first.'
                  : landedAtLocation && !outpostHere ? 'Touchdown complete.'
                  : outpostHere ? 'Outpost built.'
                  : standaloneLandingRecorded ? partsDelivered ? 'Parts are on site.' : 'Send construction parts here.'
                  : !selectedLocationScanned ? player.activeScan && isTrackedScan(player.activeScan.targetId) && player.activeScan.targetId !== picked.id
                    ? `Finish the scan at ${catalog.targets.find(target => target.id === player.activeScan?.targetId)?.name ?? player.activeScan.targetId} first.`
                    : !pickedReachable && !scanInProgressHere ? `Out of reach for your ${agencyRocketName}.`
                    : 'Chart this location.'
                  : !surfaceReady ? selectedFlybyStep && !flybyDone ? selectedFlybyStep.lockLine ?? `Fly by ${locationName} first.`
                    : selectedOrbiterStep?.lockLine ?? `Deploy the orbital probe at ${locationName} first.`
                  : surfaceUnsupported ? unsupportedReason
                  : !landerUnlocked ? 'Lander locked.'
                  : !landerFitted ? 'Lander not fitted.'
                  : legacyLandingRecorded ? 'Site saved with its saved foundation and structures.'
                  : 'Plan the lander flight.'}
              </p>
            </div>
          </div>
          {workshopCostDue && <div className={panel.priceRow} data-testid="location-next-cost">
            <span className={panel.priceIcon} aria-hidden="true"><CoinGlyph /></span>
            <span className={panel.priceCopy}><span className={panel.priceLabel}>Lander module</span><small className={panel.priceMeta}>Workshop price</small></span>
            <strong className={panel.priceValue}>{workshopPrice}</strong>
          </div>}
          <div className={panel.actions}>
            {resumeOtherMission ? <>
              <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-resume" onClick={onResumeCurrentMission ?? onClose}>{onResumeCurrentMission ? 'Resume current flight' : 'Return to Base'}</button>
              {onAbandonCurrentMission && <button type="button" className="ln-btn ln-btn--danger" data-testid="location-next-abort" onClick={onAbandonCurrentMission}>Abort current flight</button>}
            </> : !selectedLocationScanned ? player.activeScan && isTrackedScan(player.activeScan.targetId) && player.activeScan.targetId !== picked.id
                ? <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-scan" onClick={() => onScanTarget(player.activeScan!.targetId)}>Resume scan · {catalog.targets.find(target => target.id === player.activeScan?.targetId)?.name ?? 'current location'}</button>
                : scanLaunched
                  ? <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-scan" disabled={!pickedReachable && !scanInProgressHere} aria-describedby="location-next-summary" onClick={() => onScanTarget(picked.id)}>{player.activeScan ? 'Resume location scan' : 'Scan location'}</button>
                  : <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-scan-launch" disabled={!pickedReachable} aria-describedby="location-next-summary" onClick={() => onAccept('story-planet-scan-satellite-launch', picked.id)}>Launch scanning satellite</button>
              : !surfaceReady ? selectedFlybyStep && !flybyDone
                ? <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-flyby" disabled={selectedFlybyStep.state === 'locked'} onClick={() => onAccept(selectedFlybyStep.id)}>{selectedFlybyStep.state === 'locked' ? 'Flyby locked' : `Fly by ${locationName}`}</button>
                : selectedOrbiterStep
                  ? <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-orbiter" disabled={selectedOrbiterStep.state === 'locked'} onClick={() => onAccept(selectedOrbiterStep.id)}>{selectedOrbiterStep.state === 'locked' ? 'Orbiter locked' : `Insert orbiter · ${locationName}`}</button>
                  : <span role="status">No orbital insertion mission is available here yet.</span>
              : surfaceUnsupported ? alternateLandingTarget
                ? <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-alternate" onClick={() => onChooseLocationTarget(alternateLandingTarget)}>{alternateLandingCharted ? `Next supported landing site · ${alternateLandingTarget.name}` : `Chart the next landing site · ${alternateLandingTarget.name}`}</button>
                : <span role="status">No reachable supported landing site is available with the current rocket.</span>
              : outpostHere ? <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-clients" onClick={() => onChooseTab('contracts')}>View client missions</button>
              : siteLanding ? null
              : !landerUnlocked ? <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-unlock" disabled>{`Complete flyby and orbital insertion · ${Math.min(2, player.missionsDone)}/2`}</button>
              : !landerFitted ? <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-workshop" onClick={onOpenLanderWorkshop}>Fit lander</button>
              : landedAtLocation ? <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-outpost" onClick={onResumeCurrentMission ?? onClose}>Resume rover field</button>
              : <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-lander" onClick={() => selectedLanderStep ? onAccept(selectedLanderStep.id, picked.id) : onClose()}>Plan lander</button>}
            {legacyLandingRecorded && surfaceReady && !surfaceUnsupported && landerUnlocked && landerFitted && !standaloneLandingRecorded && !landedAtLocation && !outpostBuilt && <button type="button" className="ln-btn ln-btn--secondary" data-testid="location-next-outpost" onClick={onOpenOutpostPlan}>Reopen rover outpost site</button>}
          </div>
          {outpostQuote?.issues.length && surfaceReady && !surfaceUnsupported && landerFitted ? <p className={panel.requirement} data-testid="location-plan-requirement">Flight check: {outpostQuote.issues[0]}</p> : null}
        </div>
      </section>
      {orbitalProbe && <section id="location-orbital-probe" tabIndex={-1} className={panel.subpanel} aria-label="Orbital probe" data-testid="location-orbital-probe">
        <h3>Orbital probe · {locationName}</h3>
        <p>Orbital insertion probe in stable orbit{orbitalProbe.deployedAt != null ? ` since ${formatCompletedRunDate(orbitalProbe.deployedAt)}` : ''}.</p>
        {orbitalProbe.rewardXp > 0 && <p className={panel.probeXp}>Research +{orbitalProbe.rewardXp} XP</p>}
      </section>}
      {constructionPanel}
      {miningSettlementPanel}
      {structuresHere.length > 0 && <section className={panel.subpanel} data-testid="location-structures">
        <h3>Outpost structures</h3>
        <ul className={panel.structureList}>
          {structuresHere.map(({ record, blueprint }) => {
            const client = catalog.clients[record.clientId]
            const timeLeft = record.state === 'under-construction' && record.startedAt
              ? Math.max(0, record.startedAt + (blueprint?.buildTimeMs ?? 0) - anomalyNow) : 0
            const status = record.state === 'under-construction'
              ? timeLeft > 0 ? `Under construction · ready in ${remaining(timeLeft)}` : 'Under construction · ready to open'
              : record.state === 'operational' ? 'Operational' : record.state
            return <li key={`${record.structureKind}-${record.clientId}`} data-testid={`location-structure-${record.structureKind}`}>
              <span className={panel.structureIcon} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 20h18M5 20V9h7v11M12 13h7v7" /><circle cx="8" cy="12" r=".6" /><circle cx="8" cy="16" r=".6" /><circle cx="15.5" cy="16" r=".6" /></svg></span>
              <div><strong>{blueprint?.name ?? record.structureKind}</strong><small>{client?.name ?? record.clientId} · {status}</small></div>
            </li>
          })}
        </ul>
      </section>}
      {canPlanFreeFlight && <button type="button" className={`ln-btn ln-btn--secondary ln-btn--block ${panel.planFree}`} data-testid="location-plan-free-flight" onClick={onPlanFreeFlight}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left' }}>
          <span className={panel.freeIcon} aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18c6 0 4-12 8-12" /></svg></span>
          <span>Plan a free flight</span>
          <span className={panel.freeArrow} aria-hidden="true">→</span>
        </span>
      </button>}
      {completedRuns.length > 0 && <details className={panel.more} data-testid="location-mission-history"><summary>Completed here · {completedRuns.length}</summary>
        <ol className={panel.completedRuns}>
          {completedRuns.map(run => <li key={run.key} className={panel.completedRun} data-testid={`location-completed-run-${run.id}`} data-kind={run.kind}>
            <span className={panel.runBadge} data-kind={run.kind}><StageGlyph kind={runStage(run.kind)} /><span>{run.kindLabel}</span></span>
            <div className={panel.runBody}>
              <strong>{run.title}</strong>
              <span className={panel.runMeta}>
                {run.completedAt != null
                  ? <time dateTime={new Date(run.completedAt).toISOString()}>{formatCompletedRunDate(run.completedAt)}</time>
                  : <span>Date not recorded</span>}
                {run.rewardXp > 0 && <span className={panel.runXp}>Research +{run.rewardXp} XP</span>}
              </span>
              {run.outcome && <small>{run.outcome}</small>}
            </div>
            {run.object && <button type="button" className="ln-btn ln-btn--secondary" data-testid={`location-revisit-${run.object.kind}-${run.id}`} onClick={() => focusObject(run.object!.anchor)}>{run.object.label}</button>}
          </li>)}
        </ol>
      </details>}
      {(otherMissionCount + blockedHere.length) > 0 && <section className={panel.more} data-testid="location-other-missions">
        <h3 className={panel.moreTitle}>Other missions <span className={panel.countPill}>{otherMissionCount}</span></h3>
        <div className={panel.moreBody}>
          {selectedLocationScanned && !selectedLocationSurveyed && <section className={panel.section} aria-label="Optional survey research">
            <span className={panel.sectionIcon} aria-hidden="true"><StageGlyph kind="scan" /></span>
            <h3>Research scan</h3>
            <button type="button" className="ln-btn ln-btn--secondary" onClick={() => onScanTarget(picked.id)}>Run survey scan</button>
          </section>}
          <div className={panel.missionList}>
            {(selectedLocationScanned || player.explorationUnlocked) && programSteps.map(step => {
              const mission = catalog.missions.find(item => item.id === step.id)
              const iconKind = step.kind === 'instrument' ? 'exploration' : 'mining'
              const actions = <button type="button" className="ln-btn ln-btn--primary" disabled={step.state === 'locked' || tutorialBlocked} onClick={() => startStep(step)}>{step.state === 'locked' ? 'Locked' : 'Select'}</button>
              const details = <><p>{step.brief}</p><p>{step.state === 'locked' ? step.lockLine : step.detail}</p></>
              if (!mission) return <article className={panel.mission} key={step.id} data-testid={`location-step-${step.id}`}>
                <div className={panel.missionFallback}><ProgramStepFallback step={step} /></div>
                <div className={panel.missionAction}>{actions}</div>
                <details className={panel.missionDetails}><summary>Details</summary>{details}</details>
              </article>
              return <MissionTile key={step.id} testId={`location-step-${step.id}`} icon={<StepGlyph kind={step.kind} />} iconKind={iconKind} title={step.title}
                stats={step.state === 'locked' ? undefined : <span className={panel.stateChip} data-state={step.state}>{STEP_STATE_LABEL[step.state]}</span>}
                actions={actions} details={details} />
            })}
            {agencyCards.map(item => {
              const gate = missionLocationGate(player, item.mission, pickedId, hasFlybyMission(catalog, pickedId), locationName)
              const wswMark = contractWswMark(item.mission, player.badges, now)
              const cargo = Object.entries(item.mission.requires.minerals).map(([id, amount]) => ({ id, text: `${amount} ${catalog.minerals[id]?.name ?? id}` }))
              return <MissionTile key={item.mission.id} icon={<MissionGlyph mission={item.mission} />} iconKind={contractGroup(item.mission)} title={item.mission.title} client={item.client?.name}
                stats={<>
                  {item.displayPayout > 0 && <span className={panel.statChip} data-kind="reward"><span>Reward</span><b>{formatCurrency(item.displayPayout, { compact: true })}</b></span>}
                  {cargo.map(part => <span key={part.id} className={panel.statChip} data-kind="cargo"><span>Cargo</span><b>{part.text}</b></span>)}
                  {wswMark && <span className={panel.badgeChip} data-testid={`wsw-mark-${item.mission.id}`} title={wswMark.title}>{wswMark.label}</span>}
                </>}
                actions={<button type="button" className="ln-btn ln-btn--primary" disabled={!item.unlocked || tutorialBlocked || !!gate} onClick={() => { onAccept(item.mission.id); if (pickedId) onPickTarget?.(pickedId) }}>Select</button>}
                details={<><p>{item.mission.brief}</p>{!item.unlocked && <p>{item.lockedDetail}</p>}{gate && <p>{gate.line}</p>}</>} />
            })}
            {displayedClientCards.map(({ item, count }) => {
              const gate = missionLocationGate(player, item.mission, pickedId, hasFlybyMission(catalog, pickedId), locationName)
              const wswMark = contractWswMark(item.mission, player.badges, now)
              const cargo = Object.entries(item.mission.requires.minerals).map(([id, amount]) => ({ id, text: `${amount} ${catalog.minerals[id]?.name ?? id}` }))
              return <MissionTile key={item.mission.id} count={count} icon={<MissionGlyph mission={item.mission} />} iconKind={contractGroup(item.mission)} title={item.mission.title} client={item.client?.name}
                stats={<>
                  {item.displayPayout > 0 && <span className={panel.statChip} data-kind="reward"><span>Reward</span><b>{formatCurrency(item.displayPayout, { compact: true })}</b></span>}
                  {cargo.map(part => <span key={part.id} className={panel.statChip} data-kind="cargo"><span>Cargo</span><b>{part.text}</b></span>)}
                  {wswMark && <span className={panel.badgeChip} data-testid={`wsw-mark-${item.mission.id}`} title={wswMark.title}>{wswMark.label}</span>}
                </>}
                actions={<>
                  <button type="button" className="ln-btn ln-btn--primary" disabled={!item.unlocked || tutorialBlocked || !!gate} data-testid={`location-accept-${item.mission.id}`} onClick={() => { onAccept(item.mission.id); if (pickedId) onPickTarget?.(pickedId) }}>Select</button>
                  {item.mission.deliveryTargetId && !locationScanned(player, item.mission.deliveryTargetId) && <button type="button" className="ln-btn ln-btn--secondary" onClick={() => onScanTarget(item.mission.deliveryTargetId!)}>Scan delivery site</button>}
                </>}
                details={<><p>{item.mission.brief}</p>{!item.unlocked && <p>{item.lockedDetail}</p>}{gate && <p>{gate.line}</p>}</>} />
            })}
          </div>
        </div>
      </section>}
      {blockedHere.length > 0 && <section className={panel.blocked} data-testid="location-blocked-missions">
        <h3>Not flyable <span className={panel.countPill}>{blockedHere.length}</span></h3>
        <div className={panel.missionList}>
          {blockedHere.map(offer => <MissionTile key={offer.mission.id} testId={`blocked-offer-${offer.mission.id}`} locked icon={<MissionGlyph mission={offer.mission} />} iconKind={contractGroup(offer.mission)} title={offer.mission.title}
            client={catalog.clients[offer.mission.client ?? '']?.name ?? offer.mission.client ?? 'Client'}
            stats={<span className={panel.warningChip}>{shortBlockReason(offer.reason)}</span>}
            actions={<button type="button" className="ln-btn ln-btn--secondary" disabled>Unavailable</button>}
            details={<><p>{offer.mission.brief}</p><p>{offer.reason}</p></>} />)}
        </div>
      </section>}
    </div>}
  </article>
}
