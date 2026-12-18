'use client'

import type { ReactNode } from 'react'
import type { Catalog } from '@/lib/catalog'
import type { Player } from '@/lib/game-types'
import type { MissionPlan } from '@/lib/mission-planner'
import type { MissionRelayCardModel } from '@/lib/hooks/useMissionRelayModels'
import type { ProgramStep } from '@/lib/mission-board-view'
import type { Mission } from '@/lib/data/types'
import { formatCurrency } from '@/lib/format'
import { contractWswMark } from '@/lib/mission-board-view'
import { hasFlybyMission, missionLocationGate, orbiterComplete } from '@/lib/mission-order'
import { flybyComplete, locationScanned } from '@/lib/systems/SurveyScanSystem'
import { workshopPartPrice } from '@/lib/launchpad/workshop'
import { contractGroup } from '@/lib/contract-groups'
import { MissionAtAGlance, MissionGlyph, ProgramStepFallback, STEP_STATE_LABEL, MapGlobe, shortName, remaining } from './mission-board-bits'
import styles from '../MissionBoard.module.css'

type Target = Catalog['targets'][number]
type BlockedOffer = ReturnType<typeof import('@/lib/mission-board-view').blockedBoardOffers>[number]
type StructureRow = {
  record: ReturnType<typeof import('@/lib/systems/ConstructionSystem').resolveConstructionState>
  blueprint: ReturnType<typeof import('@/lib/data').findTargetStructure>
}
type PanelQuote = ReturnType<typeof import('@/lib/mission-planner').planQuote>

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
  selectedFlybyStep?: ProgramStep
  selectedOrbiterStep?: ProgramStep
  selectedLanderStep?: ProgramStep
  programSteps: ProgramStep[]
  completedProgramSteps: ProgramStep[]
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
  onClose: () => void
  onOpenLanderWorkshop: () => void
  onOpenOutpostPlan: () => void
  onPlanFreeFlight: () => void
  onPlanAnotherMission: () => void
  onChooseTab: (tab: 'contracts') => void
}

export function LocationPanel({
  player, catalog, picked, pickedId, locationName, locationMoons, sourceMineralName, explorationStatus,
  selectedLocationScanned, selectedLocationSurveyed, surfaceReady, surfaceUnsupported, unsupportedReason,
  landerUnlocked, landerFitted, landedAtLocation, landingRecorded, standaloneLandingRecorded, legacyLandingRecorded,
  siteLanding, partsDelivered, outpostBuilt, pickedReachable, scanInProgressHere, scanLaunched,
  agencyRocketName, agencyOrbitReach, resumeOtherMission, alternateLandingTarget,
  selectedFlybyStep, selectedOrbiterStep, selectedLanderStep, programSteps, completedProgramSteps,
  agencyCards, displayedClientCards, blockedHere, structuresHere, canPlanFreeFlight, tutorialBlocked,
  outpostQuote, now, anomalyNow, constructionPanel, miningSettlementPanel, planner,
  onBackToMap, onChooseLocationTarget, onClearSourceMineral, onAccept, onPickTarget, onScanTarget,
  onResumeCurrentMission, onClose, onOpenLanderWorkshop, onOpenOutpostPlan, onPlanFreeFlight,
  onPlanAnotherMission, onChooseTab,
}: LocationPanelProps) {
  const isTrackedScan = (targetId: string | null | undefined) => !!targetId
  const startStep = (step: ProgramStep) => {
    if (step.state === 'locked' || step.state === 'done') return
    onAccept(step.id)
  }

  return <article className={styles.locationPanel} data-exploration={selectedLocationScanned ? 'charted' : 'uncharted'} data-testid="mission-board-solar">
    <header className={styles.dockHead}>{locationName && <div className={styles.locationWorld}><MapGlobe target={picked ?? undefined} /></div>}<div className={styles.dockWho}>
      <span className={styles.explorationLabel} data-testid="location-progress-label">EXPLORATION · {explorationStatus}</span><h2>{locationName ?? 'Choose a location'}</h2>
    </div>{locationName && <button type="button" className={styles.clearFilter} aria-label="Back to map" onClick={onBackToMap}>Back to map</button>}</header>
    {locationMoons.length > 0 && <div className={styles.locationMoons} data-testid="location-moons">
      <span>Moons</span>
      {locationMoons.map(moon => <button type="button" key={moon.id} data-testid={`location-moon-${moon.id}`} onClick={() => onChooseLocationTarget(moon)}>{shortName(moon.name)}</button>)}
    </div>}
    {sourceMineralName && <p className={styles.dockBrief}>Showing locations with {sourceMineralName}. <button type="button" onClick={onClearSourceMineral}>Show all locations</button></p>}

    {planner ? planner : locationName && picked && <div className={styles.locationMissions}>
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
            ? <button type="button" data-testid="location-next-scan" onClick={() => onScanTarget(player.activeScan!.targetId)}>Resume scan · {catalog.targets.find(target => target.id === player.activeScan?.targetId)?.name ?? 'current location'}</button>
            : scanLaunched
              ? <button type="button" data-testid="location-next-scan" disabled={!pickedReachable && !scanInProgressHere} aria-describedby="location-next-summary" onClick={() => onScanTarget(picked.id)}>{player.activeScan ? 'Resume location scan' : 'Scan location'}</button>
              : <button type="button" data-testid="location-next-scan-launch" disabled={!pickedReachable} aria-describedby="location-next-summary" onClick={() => onAccept('story-planet-scan-satellite-launch', picked.id)}>Launch scanning satellite</button>
          : !surfaceReady ? selectedFlybyStep && !flybyComplete(player, picked.id)
            ? <button type="button" data-testid="location-next-flyby" onClick={() => onAccept(selectedFlybyStep.id)}>{selectedFlybyStep.state === 'locked' ? 'Review flyby flight' : `Fly by ${locationName}`}</button>
            : selectedOrbiterStep
              ? <button type="button" data-testid="location-next-orbiter" onClick={() => onAccept(selectedOrbiterStep.id)}>{selectedOrbiterStep.state === 'locked' ? 'Review orbital insertion' : `Insert orbiter · ${locationName}`}</button>
              : <span role="status">No orbital insertion mission is available here yet.</span>
          : surfaceUnsupported ? alternateLandingTarget
            ? <button type="button" data-testid="location-next-alternate" onClick={() => onChooseLocationTarget(alternateLandingTarget)}>Next supported landing site · {alternateLandingTarget.name}</button>
            : <span role="status">No reachable supported landing site is available with the current rocket.</span>
          : outpostBuilt ? <button type="button" data-testid="location-next-clients" onClick={() => onChooseTab('contracts')}>View client missions</button>
          : siteLanding ? null
          : !landerUnlocked ? <button type="button" data-testid="location-next-unlock" disabled>{`Complete flyby and orbital insertion · ${Math.min(2, player.missionsDone)}/2`}</button>
          : !landerFitted ? <button type="button" data-testid="location-next-workshop" onClick={onOpenLanderWorkshop}>Fit lander for {locationName}</button>
          : landedAtLocation ? <button type="button" data-testid="location-next-outpost" onClick={onResumeCurrentMission ?? onClose}>Resume rover field</button>
          : <button type="button" data-testid="location-next-lander" onClick={() => selectedLanderStep ? onAccept(selectedLanderStep.id, picked.id) : onClose()}>Plan lander · {locationName}</button>}
        {legacyLandingRecorded && surfaceReady && !surfaceUnsupported && landerUnlocked && landerFitted && !standaloneLandingRecorded && !landedAtLocation && !outpostBuilt && <button type="button" data-testid="location-next-outpost" onClick={onOpenOutpostPlan}>Reopen rover outpost site</button>}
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
      {canPlanFreeFlight && <button type="button" className={styles.locationPlanFree} data-testid="location-plan-free-flight" onClick={onPlanFreeFlight}>Plan a free flight</button>}
      {completedProgramSteps.length > 0 && <details className={styles.locationHistory} data-testid="location-mission-history"><summary>Completed here · {completedProgramSteps.length}</summary><ul>{completedProgramSteps.map(step => <li key={step.id}>{step.title}</li>)}</ul></details>}
      {(programSteps.length + agencyCards.length + displayedClientCards.length + blockedHere.length) > 0 && <details open className={styles.locationOtherMissions} data-testid="location-other-missions">
        <summary>Other missions here · {programSteps.length + agencyCards.length + displayedClientCards.length}</summary>
        <div>
          {selectedLocationScanned && !selectedLocationSurveyed && <section aria-label="Optional survey research"><h3>Research scan</h3><p>This optional survey earns research XP; it does not block a flyby or landing.</p><button type="button" onClick={() => onScanTarget(picked.id)}>Run survey scan</button></section>}
          {(selectedLocationScanned || player.explorationUnlocked) && programSteps.map(step => { const mission = catalog.missions.find(item => item.id === step.id); return <article className={styles.locationMission} key={step.id} data-testid={`location-step-${step.id}`}>
            {mission ? <><span className={styles.locationIcon} data-kind={contractGroup(mission)}><MissionGlyph mission={mission} /></span><div><strong>{step.title}</strong><small>{STEP_STATE_LABEL[step.state]}</small><MissionAtAGlance mission={mission} /></div></> : <ProgramStepFallback step={step} />}
            <button type="button" disabled={step.state === 'locked' || tutorialBlocked} onClick={() => startStep(step)}>{step.state === 'locked' ? 'Locked' : 'Select'}</button>
            <details><summary>Mission details</summary><p>{step.brief}</p><p>{step.state === 'locked' ? step.lockLine : step.detail}</p></details>
          </article> })}
          {agencyCards.map(item => {
            const gate = missionLocationGate(player, item.mission, pickedId, hasFlybyMission(catalog, pickedId), locationName)
            const wswMark = contractWswMark(item.mission, player.badges, now)
            return <article className={styles.locationMission} key={item.mission.id}>
              <span className={styles.locationIcon} data-kind={contractGroup(item.mission)}><MissionGlyph mission={item.mission} /></span><div><strong>{item.mission.title}</strong>{wswMark && <small data-testid={`wsw-mark-${item.mission.id}`} title={wswMark.title}>{wswMark.label}</small>}<MissionAtAGlance mission={item.mission} /></div>
              <button type="button" disabled={!item.unlocked || tutorialBlocked || !!gate} onClick={() => { onAccept(item.mission.id); if (pickedId) onPickTarget?.(pickedId) }}>Select</button>
              <details><summary>Mission details</summary><p>{item.mission.brief}</p>{!item.unlocked && <p>{item.lockedDetail}</p>}{gate && <p>{gate.line}</p>}</details>
            </article>
          })}
          {displayedClientCards.map(({ item, count }) => {
            const gate = missionLocationGate(player, item.mission, pickedId, hasFlybyMission(catalog, pickedId), locationName)
            const requestedCargo = Object.entries(item.mission.requires.minerals).map(([id, amount]) => `${amount} ${catalog.minerals[id]?.name ?? id}`).join(' + ') || 'No cargo'
            const wswMark = contractWswMark(item.mission, player.badges, now)
            return <article className={styles.locationMission} key={item.mission.id}>
              <span className={styles.locationIcon} data-kind={contractGroup(item.mission)}><MissionGlyph mission={item.mission} /></span><div><strong>{item.mission.title}</strong><small>{requestedCargo} · {item.client?.name} · {formatCurrency(item.displayPayout, { compact: true })}{count > 1 ? ` · ${count} identical offers` : ''}</small>{wswMark && <small data-testid={`wsw-mark-${item.mission.id}`} title={wswMark.title}>{wswMark.label}</small>}<MissionAtAGlance mission={item.mission} /></div>
              <button type="button" disabled={!item.unlocked || tutorialBlocked || !!gate} data-testid={`location-accept-${item.mission.id}`} onClick={() => { onAccept(item.mission.id); if (pickedId) onPickTarget?.(pickedId) }}>Select</button>
              {item.mission.deliveryTargetId && !locationScanned(player, item.mission.deliveryTargetId) && <button type="button" onClick={() => onScanTarget(item.mission.deliveryTargetId!)}>Scan delivery location →</button>}
              <details><summary>Mission details</summary><p>{item.mission.brief}</p>{!item.unlocked && <p>{item.lockedDetail}</p>}{gate && <p>{gate.line}</p>}</details>
            </article>
          })}
          {canPlanFreeFlight && <button type="button" onClick={onPlanAnotherMission}>Plan another mission</button>}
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
  </article>
}
