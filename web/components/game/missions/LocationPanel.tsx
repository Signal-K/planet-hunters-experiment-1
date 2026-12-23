'use client'

import { useEffect, useState } from 'react'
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
import { ROCKET_PRICES } from '@/lib/data/economy'
import { workshopPartPrice } from '@/lib/launchpad/workshop'
import { agencyRocket } from '@/lib/rockets'
import { moonParent } from '@/lib/solar-moons'
import { formatCompletedRunDate, type CompletedRunKind, type LocationCompletedRun } from '@/lib/location-missions'
import { MapGlobe, MissionGlyph, ProgramStepFallback, STEP_STATE_LABEL, StepGlyph, shortName, remaining } from './mission-board-bits'
import panel from './LocationPanel.module.css'

type Target = Catalog['targets'][number]
type StructureRow = {
  record: ReturnType<typeof import('@/lib/systems/ConstructionSystem').resolveConstructionState>
  blueprint: ReturnType<typeof import('@/lib/data').findTargetStructure>
}
type PanelQuote = ReturnType<typeof import('@/lib/mission-planner').planQuote>
type StageKind = 'scan' | 'flyby' | 'orbiter' | 'lander' | 'outpost'
type PanelTab = 'overview' | 'outpost' | 'moons' | 'history'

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
  structuresHere: StructureRow[]
  canPlanFreeFlight: boolean
  telescopeLaunchAvailable: boolean
  tutorialBlocked: boolean
  outpostQuote: PanelQuote | null
  now: number
  anomalyNow: number
  constructionPanel: ReactNode
  miningSettlementPanel: ReactNode
  outpostPanel: ReactNode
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
  onPlanMiningFlight: () => void
  onLaunchTelescope?: () => void
  onChooseTab: (tab: 'contracts') => void
}

export function LocationPanel({
  player, catalog, picked, pickedId, locationName, locationMoons, sourceMineralName,
  selectedLocationScanned, selectedLocationSurveyed, surfaceReady, surfaceUnsupported, unsupportedReason,
  landerUnlocked, landerFitted, landedAtLocation, landingRecorded, standaloneLandingRecorded, legacyLandingRecorded,
  siteLanding, partsDelivered, outpostBuilt, pickedReachable, scanInProgressHere, scanLaunched,
  resumeOtherMission, alternateLandingTarget, alternateLandingCharted,
  selectedFlybyStep, selectedOrbiterStep, selectedLanderStep, programSteps, completedRuns, orbitalProbe,
  agencyCards, displayedClientCards, structuresHere, canPlanFreeFlight, telescopeLaunchAvailable, tutorialBlocked,
  outpostQuote, now, anomalyNow, constructionPanel, miningSettlementPanel, outpostPanel, planner,
  onBackToMap, onChooseLocationTarget, onClearSourceMineral, onAccept, onPickTarget, onScanTarget,
  onResumeCurrentMission, onAbandonCurrentMission, onClose, onOpenLanderWorkshop, onOpenOutpostPlan, onPlanMiningFlight, onLaunchTelescope, onChooseTab,
}: LocationPanelProps) {
  const [tab, setTab] = useState<PanelTab>('overview')
  const [focusAnchor, setFocusAnchor] = useState<string | null>(null)
  const startStep = (step: ProgramStep) => {
    if (step.state === 'locked' || step.state === 'done') return
    onAccept(step.id)
  }
  const outposts = picked ? outpostsForPlayer(player.outposts, player.firstOutpostPlacedAt, player.landedSites) : {}
  const outpostHere = outpostBuilt && !!picked && (Object.keys(outposts).length > 0 ? hasOutpostAtTarget({ outposts }, picked.id) : landingRecorded)
  const hasOutpostTab = outpostHere || !!outpostPanel || structuresHere.length > 0 || !!miningSettlementPanel
  const flybyDone = !!picked && flybyComplete(player, picked.id)
  const orbitDone = !!picked && orbiterComplete(player, picked.id)

  // Returning to a moon or another location always lands on its overview.
  useEffect(() => {
    setTab('overview')
    setFocusAnchor(null)
  }, [pickedId])

  // A history link can point at another tab (probe readout, outpost site): switch, then focus that object.
  useEffect(() => {
    if (!focusAnchor) return
    const node = typeof document === 'undefined' ? null : document.getElementById(focusAnchor)
    if (!node) return
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    node.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
    node.focus?.({ preventScroll: true })
    setFocusAnchor(null)
  }, [focusAnchor, tab])

  const tabs: Array<{ id: PanelTab; label: string }> = [{ id: 'overview', label: 'Overview' }]
  if (hasOutpostTab) tabs.push({ id: 'outpost', label: 'Outpost' })
  if (locationMoons.length > 0) tabs.push({ id: 'moons', label: `Moons · ${locationMoons.length}` })
  if (completedRuns.length > 0 || orbitalProbe) tabs.push({ id: 'history', label: completedRuns.length > 0 ? `History · ${completedRuns.length}` : 'History' })
  const activeTab: PanelTab = tabs.some(item => item.id === tab) ? tab : 'overview'

  const nextStageKind: StageKind = resumeOtherMission ? 'flyby'
    : !selectedLocationScanned ? 'scan'
      : !surfaceReady ? (selectedFlybyStep && !flybyDone ? 'flyby' : 'orbiter')
        : outpostHere || siteLanding || landedAtLocation || standaloneLandingRecorded ? 'outpost'
          : 'lander'
  const runStage = (kind: CompletedRunKind): StageKind => kind === 'flyby' ? 'flyby' : kind === 'orbiter' ? 'orbiter' : kind === 'lander' ? 'lander' : 'scan'
  const revisit = (anchor: string, nextTab: PanelTab) => {
    setTab(nextTab)
    setFocusAnchor(anchor)
  }
  const workshopPrice = formatCurrency(workshopPartPrice('lander-module-t1', player), { compact: true })
  const workshopCostDue = !!picked && !resumeOtherMission && selectedLocationScanned && surfaceReady && !surfaceUnsupported
    && landerUnlocked && !landerFitted && !outpostHere && !landedAtLocation && !standaloneLandingRecorded && !siteLanding
  const optionalSurvey = selectedLocationScanned && !selectedLocationSurveyed
  const otherMissionCount = programSteps.length + agencyCards.length + displayedClientCards.length + (optionalSurvey ? 1 : 0) + (canPlanFreeFlight ? 1 : 0)
  const showOtherMissions = otherMissionCount > 0
  const nextSummary = resumeOtherMission ? 'Finish your current flight first.'
    : landedAtLocation && !outpostHere ? 'Touchdown complete.'
    : outpostHere ? 'Outpost built.'
    : standaloneLandingRecorded ? partsDelivered ? 'Parts are on site.' : 'Send construction parts here.'
    : !selectedLocationScanned ? player.activeScan && player.activeScan.targetId !== picked?.id
      ? `Finish the scan at ${catalog.targets.find(target => target.id === player.activeScan?.targetId)?.name ?? player.activeScan.targetId} first.`
      : !pickedReachable && !scanInProgressHere ? `Out of reach for your ${agencyRocket(player).name}.`
      : 'Chart this location.'
    : !surfaceReady ? selectedFlybyStep && !flybyDone ? selectedFlybyStep.lockLine ?? `Fly by ${locationName} first.`
      : selectedOrbiterStep?.lockLine ?? `Deploy the orbital probe at ${locationName} first.`
    : surfaceUnsupported ? unsupportedReason
    : !landerUnlocked ? 'Lander locked.'
    : !landerFitted ? 'Lander not fitted.'
    : legacyLandingRecorded ? 'Site saved with its saved foundation and structures.'
    : 'Plan the lander flight.'

  return <article className={panel.panel} data-exploration={selectedLocationScanned ? 'charted' : 'uncharted'} data-testid="mission-board-solar">
    <header className={panel.heroHeader}>
      <span className={panel.heroStars} aria-hidden="true" />
      <div className={panel.heroTop}>
        {locationName && picked && <span className={panel.globe} aria-hidden="true"><MapGlobe target={picked} /></span>}
        <div className={panel.heading}>
          <h2>{locationName ?? 'Choose a location'}</h2>
        </div>
        {locationName && <button type="button" className={`ln-btn ln-btn--ghost ${panel.back}`} aria-label="Back to map" onClick={onBackToMap}>← Map</button>}
      </div>
    </header>
    {sourceMineralName && <p className={panel.filterNote}>Showing locations with {sourceMineralName}. <button type="button" className="ln-btn ln-btn--ghost" onClick={onClearSourceMineral}>Show all locations</button></p>}

    {planner ? <div className={panel.planner}>{planner}</div> : locationName && picked && <div className={panel.body}>
      {tabs.length > 1 && <nav className={panel.tabs} aria-label={`${locationName} views`} data-testid="location-tabs">
        {tabs.map(item => <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={activeTab === item.id}
          className={panel.tab}
          data-testid={`location-tab-${item.id}`}
          onClick={() => setTab(item.id)}
        >{item.label}</button>)}
      </nav>}

      {activeTab === 'overview' && <>
        <section className={panel.hero} aria-label={`${locationName} next action`} data-testid="location-next-action">
          <h3 className={`${panel.heroKicker} ${panel.srOnly}`}>Scan · flyby · orbiter · lander · outpost</h3>
          {!outpostHere && <ol className={panel.steps} aria-label="Outpost progression">
            <li data-state={selectedLocationScanned ? 'done' : 'current'}><span className={panel.stageIcon} aria-hidden="true"><StageGlyph kind="scan" /></span><span>Scan</span><small>{selectedLocationScanned ? 'Charted' : 'Next'}</small></li>
            <li data-state={flybyDone ? 'done' : selectedLocationScanned ? 'current' : 'locked'}><span className={panel.stageIcon} aria-hidden="true"><StageGlyph kind="flyby" /></span><span>Flyby</span><small>{flybyDone ? 'Complete' : selectedLocationScanned ? 'Next' : 'After scan'}</small></li>
            <li data-state={orbitDone ? 'done' : flybyDone ? 'current' : 'locked'}><span className={panel.stageIcon} aria-hidden="true"><StageGlyph kind="orbiter" /></span><span>Orbiter</span><small>{orbitDone ? 'Stable orbit' : flybyDone ? 'Next' : 'After flyby'}</small></li>
            <li data-state={surfaceUnsupported ? 'unsupported' : landedAtLocation || landingRecorded ? 'done' : surfaceReady ? 'current' : 'locked'}><span className={panel.stageIcon} aria-hidden="true"><StageGlyph kind="lander" /></span><span>Lander</span><small>{surfaceUnsupported ? 'Unsupported' : landedAtLocation || landingRecorded ? 'Landed' : !surfaceReady ? 'After orbit' : !landerUnlocked ? `Locked · ${Math.min(2, player.missionsDone)}/2 missions` : !landerFitted ? 'Unlocked · not fitted' : 'Lander fitted'}</small></li>
            <li data-state={surfaceUnsupported ? 'unsupported' : outpostHere ? 'done' : standaloneLandingRecorded ? 'current' : landedAtLocation ? 'current' : 'locked'}><span className={panel.stageIcon} aria-hidden="true"><StageGlyph kind="outpost" /></span><span>Outpost</span><small>{surfaceUnsupported ? 'Unsupported' : outpostHere ? 'Built' : siteLanding ? 'See site stock' : standaloneLandingRecorded ? partsDelivered ? 'Parts delivered' : 'Send parts' : landedAtLocation ? 'Build at site' : 'After touchdown'}</small></li>
          </ol>}
          <div className={panel.nextCard}>
            <div className={panel.nextHead}>
              <span className={panel.nextIcon} aria-hidden="true"><StageGlyph kind={nextStageKind} /></span>
              <div className={panel.nextCopy}>
                <span className={panel.nextKicker}>{outpostHere ? 'Outpost' : 'Next step'}</span>
                <p role="status" className={panel.summary} data-testid="location-next-summary">{nextSummary}</p>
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
              </> : !selectedLocationScanned ? player.activeScan && player.activeScan.targetId !== picked.id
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
                : outpostHere ? <>
                  <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-outpost" onClick={() => setTab('outpost')}>Revisit outpost</button>
                  {telescopeLaunchAvailable && onLaunchTelescope && <button type="button" className="ln-btn ln-btn--secondary" data-testid="location-next-telescope" onClick={onLaunchTelescope}>Launch Planet Hunters telescope</button>}
                  <button type="button" className="ln-btn ln-btn--secondary" data-testid="location-next-clients" onClick={() => onChooseTab('contracts')}>View client missions</button>
                </>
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
        {!outpostHere && constructionPanel}
        {showOtherMissions && <section className={panel.more} data-testid="location-other-missions">
          <h3 className={panel.moreTitle}>Other missions <span className={panel.countPill}>{otherMissionCount}</span></h3>
          <div className={panel.moreBody}>
            {selectedLocationScanned && !selectedLocationSurveyed && <section className={panel.section} aria-label="Optional survey research">
              <span className={panel.sectionIcon} aria-hidden="true"><StageGlyph kind="scan" /></span>
              <h3>Research scan</h3>
              <button type="button" className="ln-btn ln-btn--secondary" onClick={() => onScanTarget(picked.id)}>Run survey scan</button>
            </section>}
            {(programSteps.length > 0 || agencyCards.length > 0 || displayedClientCards.length > 0) && <div className={panel.missionList}>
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
                return <MissionTile key={step.id} testId={`location-step-${step.id}`} locked={step.state === 'locked'} icon={<StepGlyph kind={step.kind} />} iconKind={iconKind} title={step.title}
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
            </div>}
            {canPlanFreeFlight && <section className={panel.planning} aria-label="Self-directed flight" data-testid="location-self-directed">
              <div className={panel.planningCopy}>
                <strong>Self-directed mining flight</strong>
                <small>No client payout. Uses a rocket (Explorer from {formatCurrency(ROCKET_PRICES.explorerAfterTraining, { compact: true })}) and the launchpad.</small>
              </div>
              <button type="button" className="ln-btn ln-btn--secondary" data-testid="location-plan-mining-flight" onClick={onPlanMiningFlight}>Plan a mining flight</button>
            </section>}
          </div>
        </section>}
      </>}

      {activeTab === 'outpost' && <>
        {outpostPanel ?? (outpostHere ? <section className={panel.subpanel} data-testid="location-outpost-summary">
          <span className={panel.tabNote}>Outpost · {locationName}</span>
          <h3>Outpost built at {locationName}.</h3>
          <p className={panel.tabNote}>The site stays yours. Open the Mission Board contracts for a follow-up mission.</p>
          <button type="button" className="ln-btn ln-btn--primary" data-testid="location-outpost-follow-up" onClick={() => onChooseTab('contracts')}>Choose a follow-up mission</button>
        </section> : null)}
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
      </>}

      {activeTab === 'moons' && <section className={panel.tabPanel} data-testid="location-moons" aria-label={`Moons of ${locationName}`}>
        <h3 className={panel.moreTitle}>Moons of {locationName}</h3>
        <p className={panel.tabNote}>Pick a moon to open its missions and progression.</p>
        <div className={panel.moonList}>
          {locationMoons.map(moon => <button type="button" className="ln-btn ln-btn--secondary" key={moon.id} data-testid={`location-moon-${moon.id}`} onClick={() => onChooseLocationTarget(moon)}>{shortName(moon.name)}</button>)}
        </div>
      </section>}

      {activeTab === 'history' && <>
        {completedRuns.length > 0 && <section className={panel.completedHistory} data-testid="location-mission-history" aria-label={`Completed at ${locationName}`}>
          <h3 className={panel.moreTitle}>Completed here · <span className={panel.countPill}>{completedRuns.length}</span></h3>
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
              {run.object && <button type="button" className="ln-btn ln-btn--secondary" data-testid={`location-revisit-${run.object.kind}-${run.id}`} onClick={() => revisit(run.object!.anchor, run.object!.anchor === 'location-outpost-site' ? (hasOutpostTab ? 'outpost' : 'overview') : 'history')}>{run.object.label}</button>}
            </li>)}
          </ol>
        </section>}
        {orbitalProbe && <section id="location-orbital-probe" tabIndex={-1} className={panel.subpanel} aria-label="Orbital probe" data-testid="location-orbital-probe">
          <h3>Orbital probe · {locationName}</h3>
          <p>Orbital insertion probe in stable orbit{orbitalProbe.deployedAt != null ? ` since ${formatCompletedRunDate(orbitalProbe.deployedAt)}` : ''}.</p>
          {orbitalProbe.rewardXp > 0 && <p className={panel.probeXp}>Research +{orbitalProbe.rewardXp} XP</p>}
        </section>}
      </>}
    </div>}
  </article>
}

