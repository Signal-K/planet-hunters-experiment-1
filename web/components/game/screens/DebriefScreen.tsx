'use client'

import BoardFrame from '@/components/layout/frame/BoardFrame'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Mission, Target, MineralMeta, Client, RocketConfig } from '@/lib/data'
import { ORIONIDS_NIGHT_RUN_ID } from '@/lib/data/missions'
import { showerForRunMission } from '@/lib/data/showers'
import { PROBE_SECTOR_HOURS } from '@/lib/probes/survey-probe'
import { calibrateOnboardingPayout, isOwnProgramMission, isFreeHaulMission, rocketDisplayForConfig, rocketModelForConfig } from '@/lib/data'
import { GhostBtn, PrimaryBtn } from '@/components/ui/Button'
import { HubClockWidget } from '@/components/game/hub/HubClockWidget'
import { openSettings } from '@/lib/mining/openChrome'
import { Settings } from 'lucide-react'
import styles from './DebriefScreen.module.css'
import { useHelp } from '@/components/ui/useHelp'
import { UI_ZONES } from '@/lib/ui-zones'
import { ScrapSequenceCanvas } from '@/components/game/ScrapSequenceCanvas'
import { formatCurrency } from '@/lib/format'
import type { HomeSettlement } from '@/lib/game-types'
import type { RocketTravelSceneParameters } from '@/lib/game-scenes'
import type { DebriefExit, DebriefExitId } from '@/lib/debrief-exits'
import { debriefStatus } from '@/lib/debrief-status'
import SolarOrbitGlobe from './SolarOrbitGlobe'
import TakeonBodyPlaceholder from './TakeonBodyPlaceholder'
import { terrainLookForTarget } from '@/lib/takeon/terrainColour'
import { supportsSolarField } from '@/lib/takeon/solarField'
import { withoutShowerFragments } from '@/lib/orionids/shower-run'
import { chainInstrument, getShowerChain, ORIONIDS_CHAIN } from '@/lib/orionids/chain'
import { missionResearchXPReward } from '@/lib/systems/MissionCompletionSystem'

export default function DebriefScreen({ mission, target, cargo, onDone, minerals: _minerals, clients, clientMissions: _clientMissions, explorationUnlocked: _explorationUnlocked, annotations: _annotations, missionsDone, shipDestroyed, rocket, rocketSource, deliveryTargetName, originTargetName, storageCapacity, storageUsed, stashUnits = 0, showerRun, homeSettlement, exits = [], scene }: {
  mission: Mission
  target: Target
  cargo: Record<string, number>
  onDone: (total: number, affinity: number, consumed?: Record<string, number>, next?: DebriefExitId) => void
  minerals: Record<string, MineralMeta>
  clients: Record<string, Client>
  clientMissions?: Record<string, number>
  explorationUnlocked?: boolean
  annotations?: number
  missionsDone?: number
  shipDestroyed?: boolean
  rocket?: Pick<RocketConfig, 'chassis'>
  rocketSource?: 'company' | 'fabricated'
  deliveryTargetName?: string
  originTargetName?: string
  hasEarthStorage?: boolean
  storageCapacity?: number
  storageUsed?: number
  stashUnits?: number
  scene: RocketTravelSceneParameters
  /** SSL-651: a filled Orionids shower run. Its francs are paid and its fragments kept, not sold. */
  showerRun?: { francs: number; fragments: number } | null
  /** SSL-751: the Homecoming sheet's split, already settled for market and silo. The debrief shows it and closes the run. */
  homeSettlement?: HomeSettlement | null
  /** SSL-818: the other places this run can end. The primary button explicitly returns to Base. */
  exits?: DebriefExit[]
}) {
  const settled = homeSettlement ?? null
  // A haul settled on the delivery sheet has no store/sell choice left to make here.
  const isFreeHaul = !settled && isFreeHaulMission(mission, cargo)
  // Collecting settles the run, which clears the count. Keep showing what was paid until the screen leaves.
  const shownRunRef = useRef(showerRun ?? null)
  if (showerRun) shownRunRef.current = showerRun
  const shownRun = shownRunRef.current
  const isOrionidsRun = mission.id === ORIONIDS_NIGHT_RUN_ID
  // SSL-714: each Orionids mission hands over the story item that lets the next one start.
  // SSL-831: a chained shower's run (Leonids) hands over its own fragment sample and launches its receiver.
  const runShower = showerForRunMission(mission.id)
  const runChain = getShowerChain(runShower?.id)
  const showerName = runShower?.name ?? 'Orionids'
  const storyStep = mission.id === ORIONIDS_NIGHT_RUN_ID || runChain ? 1 : 0
  const storyItem = storyStep ? (runChain ?? ORIONIDS_CHAIN).items[storyStep - 1] : null
  const instrument = chainInstrument(runChain ?? ORIONIDS_CHAIN)
  const isOrbitalInstrumentDeployment = mission.payload?.type === 'satellite'
  const help = useHelp('debrief')
  const [collecting, setCollecting] = useState(false)
  const collectingRef = useRef(false)
  const haulUnits = Object.values(cargo).reduce((sum, n) => sum + Math.max(0, n), 0)
  // A filled shower run keeps its fragments, so only the rest of the haul is stored.
  const settledCargo = shownRun ? withoutShowerFragments(cargo, showerForRunMission(mission.id)?.id) : cargo
  const overflowUnits = Math.max(0, (storageUsed ?? 0) - (storageCapacity ?? 0))
  const [scrapping, setScrapping] = useState(false)
  const [dismantled, setDismantled] = useState(false)
  const [, setObjectReady] = useState(false)
  const [objectFailed, setObjectFailed] = useState(false)
  const onObjectReady = useCallback((ready: boolean) => setObjectReady(ready), [])
  const onObjectError = useCallback(() => setObjectFailed(true), [])
  useEffect(() => { setObjectFailed(false) }, [target.id])
  const objectColours = terrainLookForTarget(target).ground
  const hasSurfaceTerrain = supportsSolarField(target.id)
  const isPlanetScanMission = mission.id === 'story-planet-scan-satellite-launch'
  const rocketDisplay = rocketDisplayForConfig(rocket)
  const starterRocket = rocketModelForConfig(rocket)
  const vehicleCost = rocketSource === 'fabricated' ? 0 : starterRocket.costFrancs

  const requiredMaterials = mission.construction?.requiredMaterials ?? mission.requires.minerals
  const delivered = settled
    ? settled.payout > 0 || isFreeHaulMission(mission, cargo)
    : Object.entries(requiredMaterials).every(([id, amount]) => (cargo[id] ?? 0) >= amount)
  const client = mission.client ? clients[mission.client] : undefined
  const isStoryMission = !mission.deliveryTargetId && (mission.tag === 'STORY' || mission.payload?.type === 'satellite')
  const isProgramOperation = isOwnProgramMission(mission)
  const affinityEarned = delivered && client && !isStoryMission ? Math.max(0, mission.payout.affinity) : 0
  const contractPayout = delivered ? mission.payout.francs : 0
  const rawTotal = contractPayout
  const calibratedTotal = calibrateOnboardingPayout(rawTotal, missionsDone ?? 0)
  const total = settled ? settled.payout : calibratedTotal
  const isTwoLegJob = !!mission.deliveryTargetId
  const miningFee = isTwoLegJob ? Math.round(mission.payout.francs * 0.5) : 0
  const transportFee = isTwoLegJob ? mission.payout.francs - miningFee : 0
  const netTotal = total - vehicleCost
  const cargoEntries = Object.entries(cargo).filter(([, units]) => units > 0)
  const clientOwedUnits = !isFreeHaul && !isTwoLegJob && delivered
    ? Object.values(requiredMaterials).reduce((sum, n) => sum + Math.max(0, n), 0)
    : 0
  const result = debriefStatus({ shipDestroyed: !!shipDestroyed, orbitalDeployment: isOrbitalInstrumentDeployment, homeSettled: !!settled, dismantled })

  const collect = (next?: DebriefExitId) => {
    if (collectingRef.current) return
    collectingRef.current = true
    setCollecting(true)
    if (settled) {
      onDone(settled.payout, settled.affinity, settled.consumed, next)
    } else if (isFreeHaul) {
      onDone(0, 0, {}, next)
    } else {
      onDone(total, affinityEarned, delivered ? requiredMaterials : {}, next)
    }
  }

  return (
    <div className={`game-screen debrief-game ${styles.screen}`}>
      <div className={styles.terrainBackdrop} aria-hidden="true" data-terrain-ready={hasSurfaceTerrain}>
        <div className={styles.terrainShade} />
      </div>

      <BoardFrame header={<div className={styles.navigation}>
      <div className={styles.hud}>
        <div className={styles.cluster}>
          <button type="button" className="ln-btn ln-btn--ghost ln-btn--icon" aria-label="Settings" onClick={openSettings}><Settings size={20} /></button>
          <HubClockWidget />
        </div>
        <div className={styles.cluster}>
          <span className="scene-chip">{haulUnits} {haulUnits === 1 ? 'unit' : 'units'}</span>
          {help.button}
        </div>
      </div>
      </div>} overlay={help.layer} scene={scene}>

      {/* Two tones like Community research: what the flight did on the left, settling up on the right. */}
      <article className={styles.workspace} data-ui-zone={UI_ZONES.screenContent}>
        <section className={styles.story} aria-label="Flight">
        {isOrbitalInstrumentDeployment ? (
          <section className={`debrief-result-panel ${styles.card}`} aria-label="Mission result" data-testid="debrief-result-panel" data-surface="cream">
            <p className="debrief-result-panel__status"><span aria-hidden="true" /> {isPlanetScanMission ? 'Orbit reached · scan complete' : 'Commissioned · instrument online'}</p>
            <h2 className="debrief-result-panel__title">{mission.title}</h2>
            <p className="debrief-result-panel__kicker">Program Outcome</p>
            <p className="debrief-result-panel__outcome">{mission.programReward?.outcome}</p>
            <p className="debrief-result-panel__note">{mission.payload?.instrumentId === 'survey-probe'
              ? `Your probe reached ${target.name}. Its survey is paused; your progress has been preserved.`
              : `${mission.payload?.name ?? 'Instrument'} is now in orbit around ${target.name}.`}</p>
            {mission.payload?.instrumentId === 'body-orbiter' && (
              <p className="debrief-result-panel__note" data-testid="debrief-research-xp">Research XP · +{shipDestroyed ? 0 : missionResearchXPReward(mission)} XP</p>
            )}
          </section>
        ) : (
          <section className={styles.card} aria-label="Mission result" data-surface="cream">
            <p className={`${styles.status} ${shipDestroyed ? styles.statusCrit : ''}`}><i aria-hidden="true" /> {result.status}</p>
            <div className={styles.route}>
              <div><span>Mission</span><strong>{mission.title}</strong></div>
              <div><span>{result.destinationLabel}</span><strong>{target.name}</strong></div>
            </div>
          </section>
        )}

        {storyItem && (
          <section className={styles.card} data-surface="cream" data-testid="debrief-story-item" data-item={storyItem.id}>
            <p className={styles.kicker}>{showerName} · fragments delivered</p>
            <div className={styles.storyItem}>
              <span className={styles.storyIcon} aria-hidden="true">{storyStep === 1
                ? <svg viewBox="0 0 24 24"><path d="M12 3 5 9l2 9h10l2-9Z" /><path d="m9 11 3-2 3 2-1 4h-4Z" /></svg>
                : <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><path d="M12 4v3M12 17v3M4 12h3M17 12h3" /><path d="m12 12 4-5" /></svg>}</span>
              <div><strong>{storyItem.name}</strong><p className={styles.note}>{storyItem.detail}</p></div>
            </div>
          </section>
        )}
        {storyStep === 1 && (
          <section className={styles.card} data-surface="cream" data-testid="debrief-community-launch">
            <p className={styles.kicker}>Community launch</p>
            <div className={styles.launch}>
              <svg viewBox="0 0 120 80" aria-hidden="true" className={styles.launchArt}>
                <path className={styles.launchTrail} d="M60 78 C60 60 60 44 60 30" />
                <g className={styles.launchCraft}>
                  <rect x="52" y="14" width="16" height="18" rx="3" />
                  <path d="M60 14V4M54 6a8 8 0 0 1 12 0M50 2a14 14 0 0 1 20 0" />
                  <path d="M52 22H38M68 22h14" />
                  <rect x="26" y="18" width="12" height="8" /><rect x="82" y="18" width="12" height="8" />
                </g>
              </svg>
              <div>
                <strong>{instrument.callsign} is up</strong>
                <p className={styles.note}>Launched by everyone flying the {showerName}. It listens on 49.97 MHz for the echoes your shower run lit up.</p>
              </div>
            </div>
          </section>
        )}
        {shownRun && (
          <section className={styles.card} data-surface="cream" data-testid="debrief-shower-run">
            <p className={styles.kicker}>{showerName} shower run</p>
            <PayRow testId="debrief-shower-payout" label="Run payout" value={shownRun.francs} />
            <div className={styles.row} data-testid="debrief-shower-fragments">
              <span>Fragments kept</span>
              <span>{shownRun.fragments}</span>
            </div>
          </section>
        )}

        {isOrionidsRun && (
          <section className={styles.card} data-surface="cream" data-testid="debrief-orionids-knowledge">
            <p className={styles.kicker}>Orionids knowledge log</p>
            <p className={styles.note}>Saved to your Data Pad. Add your own Orionids photos in Atlas.</p>
            <a href="https://playlandnam.space" target="_blank" rel="noreferrer" className={styles.link}>Open Atlas photos</a>
          </section>
        )}

        {result.canTeardown && (
          <GhostBtn testId="debrief-teardown-btn" full={false} disabled={scrapping} onClick={() => setScrapping(true)}>
            Recycle rocket
          </GhostBtn>
        )}
        </section>

        <section className={styles.settle} aria-label="Settle up">
        {!isFreeHaulMission(mission, cargo) && <section className={styles.objectState} data-testid="debrief-object-state" aria-label={`${target.name} current state`}>
          <header><span>Live object view</span><strong>{isPlanetScanMission ? 'Orbital scan complete' : result.status}</strong></header>
          <div className={styles.objectRender}>
            {objectFailed
              ? <TakeonBodyPlaceholder target={target} />
              : <SolarOrbitGlobe targetId={target.id} colours={objectColours} scale={1} opacity={1} onReady={onObjectReady} onError={onObjectError} landable={false} />}
          </div>
          <p>{target.name} · {hasSurfaceTerrain && !objectFailed ? 'Surface view' : 'Orbital view'}</p>
        </section>}
        {(storyItem || mission.payload?.instrumentId === 'survey-probe' || exits.some(exit => exit.id !== 'again' && exit.id !== 'probe')) && <section className={styles.card} data-surface="cream">
          {(storyItem || mission.payload?.instrumentId === 'survey-probe') && <p className={styles.note} data-testid="mission-next-handoff">
            {storyItem ? storyItem.unlocks : 'Probe released. Its survey is paused; your progress has been preserved.'}
          </p>}
          {exits.some(exit => exit.id !== 'again' && exit.id !== 'probe') && (
            <details><summary>More activities</summary><nav className={styles.exits} aria-label="Other next activities" data-testid="debrief-exits">
              {exits.filter(exit => exit.id !== 'again' && exit.id !== 'probe').map(exit => (
                <button key={exit.id} type="button" className={`ln-btn ln-btn--secondary ${styles.exit}`} data-testid={`debrief-exit-${exit.id}`} disabled={collecting} onClick={() => collect(exit.id)}>{exit.label}</button>
              ))}
            </nav></details>
          )}
        </section>}

        {settled ? (
          <HomeSettlementLedger
            settlement={settled}
            clientName={client?.name}
            vehicleCost={vehicleCost}
            vehicleName={starterRocket.name}
            freeHaul={isFreeHaulMission(mission, cargo)}
          />
        ) : isOrbitalInstrumentDeployment ? null : isFreeHaul ? (
          <CargoDestinationPanel
            cargo={settledCargo}
            storageUsed={storageUsed ?? 0}
            storageCapacity={storageCapacity ?? 0}
            overflowUnits={overflowUnits}
          />
        ) : isProgramOperation && mission.programReward ? (
          <section className={styles.card} data-surface="cream">
            <p className={styles.kicker}>Program Outcome</p>
            <p className={styles.note}>{mission.programReward.outcome}</p>
            <p className={styles.place}>+{shipDestroyed ? 0 : missionResearchXPReward(mission)} XP</p>
          </section>
        ) : delivered && !(storyStep && mission.payout.francs === 0) ? (
          <section className={styles.card} data-surface="cream">
            <p className={styles.kicker}>Ledger</p>
            {isTwoLegJob ? (
              <>
                <PayRow testId="debrief-mining-fee" label={`Mining fee · ${client?.name ?? 'Client'}`} value={miningFee} />
                <PayRow testId="debrief-transport-fee" label="Transport fee · relay" value={transportFee} />
                {deliveryTargetName && (
                  <p className={styles.note}>{originTargetName ?? target.name} → {deliveryTargetName}</p>
                )}
              </>
            ) : (
              <PayRow label={isStoryMission ? 'Mission funding' : 'Contract value'} value={mission.payout.francs} />
            )}
            {calibratedTotal > rawTotal && <PayRow label="Onboarding bonus" value={calibratedTotal - rawTotal} />}
            {vehicleCost !== 0 && (
              <PayRow
                label={`Vehicle · ${starterRocket.name}`}
                value={-vehicleCost}
                signed
              />
            )}
            <div className={styles.netLine}>
              <span className={styles.netLabel}>Net</span>
              <AnimatedFrancs value={netTotal} />
            </div>
          </section>
        ) : null}

        {!settled && !isFreeHaul && !isProgramOperation && !delivered && (
          <section className={styles.card} data-surface="cream">
            <p className={styles.note}>Order incomplete. The fee is paid on a full delivery.</p>
          </section>
        )}
        <div className={styles.dock} data-ui-zone={UI_ZONES.bottomActions}>
        <PrimaryBtn
          full={false}
          testId="collect-reward-btn"
          disabled={collecting}
          onClick={() => collect('base')}
        >
          {mission.payload?.instrumentId === 'planet-scan-satellite' ? 'Continue' : 'Return to Base'}
        </PrimaryBtn>
        </div>
        </section>
      </article>

      {scrapping && (
        <ScrapSequenceCanvas
          rocketImageSrc={rocketDisplay.img}
          onComplete={() => { setDismantled(true); setScrapping(false) }}
        />
      )}
      </BoardFrame>
    </div>
  )
}

function PayRow({ label, value, testId, signed = false }: { label: string; value: number; testId?: string; signed?: boolean }) {
  return (
    <div className={styles.row} data-testid={testId}>
      <span>{label}</span>
      <span>{formatCurrency(value, signed ? { signed: true } : undefined)}</span>
    </div>
  )
}

function AnimatedFrancs({ value }: { value: number }) {
  const [shown, setShown] = useState(value)
  useEffect(() => {
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
    if (!media || media.matches || typeof requestAnimationFrame !== 'function') {
      setShown(value)
      return
    }
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 1100)
      const eased = 1 - (1 - t) ** 3
      setShown(Math.round(value * eased))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    setShown(0)
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <span className={styles.net}>{formatCurrency(shown, { signed: true })}</span>
}

function CargoDestinationPanel({ cargo, storageUsed, storageCapacity, overflowUnits }: {
  cargo: Record<string, number>
  storageUsed: number
  storageCapacity: number
  overflowUnits: number
}) {
  const haulUnits = Object.values(cargo).reduce((sum, n) => sum + Math.max(0, n), 0)
  const priorUnits = Math.max(0, storageUsed - haulUnits)
  const cap = storageCapacity > 0 ? storageCapacity : 1
  return (
    <section className={styles.card} data-surface="cream">
      <p className={styles.kicker}>Free mining haul</p>
      <p className={styles.place}>Earth storage</p>
      <div className={styles.row}>
        <span>Silo</span>
        <span>{Math.min(storageUsed, storageCapacity)} / {storageCapacity} U</span>
      </div>
      <div className={styles.bar} aria-hidden="true">
        {priorUnits > 0 && <span style={{ width: `${Math.min(100, (priorUnits / cap) * 100)}%` }} />}
        {haulUnits > 0 && <span style={{ width: `${Math.min(100, (haulUnits / cap) * 100)}%` }} />}
      </div>
      {overflowUnits > 0 && <p className={styles.note}>{overflowUnits} units did not fit and are left behind. Free mining only stores ore.</p>}
    </section>
  )
}

/** SSL-751: the ledger for a haul split on the Homecoming sheet: client fee and silo, as settled there. */
function HomeSettlementLedger({ settlement, clientName, vehicleCost, vehicleName, freeHaul }: {
  settlement: HomeSettlement
  clientName?: string
  vehicleCost: number
  vehicleName: string
  freeHaul: boolean
}) {
  const units = (r: Record<string, number>) => Object.values(r).reduce((sum, n) => sum + Math.max(0, n), 0)
  const leftUnits = units(settlement.left ?? {})
  const siloUnits = units(settlement.siloed)
  const clientUnits = units(settlement.consumed)
  const soldUnits = units(settlement.sold ?? {})
  const unitLabel = (n: number) => `${n} ${n === 1 ? 'unit' : 'units'}`
  const net = settlement.payout + (settlement.marketPayout ?? 0) - vehicleCost
  return (
    <section className={styles.card} data-surface="cream" data-testid="debrief-home-ledger">
      <p className={styles.kicker}>Cargo and earnings</p>
      {!freeHaul && (settlement.payout > 0
        ? <PayRow testId="debrief-home-client" label={`Contract · ${clientName ?? 'Client'} · ${unitLabel(clientUnits)}`} value={settlement.payout} />
        : <p className={styles.note} data-testid="debrief-home-short">Order incomplete. The fee is paid on a full delivery.</p>)}
      {(settlement.marketPayout ?? 0) > 0 && <PayRow label={`Sold · ${unitLabel(soldUnits)}`} value={settlement.marketPayout ?? 0} />}
      {leftUnits > 0 && (
        <div className={styles.row} data-testid="debrief-home-left">
          <span>Left behind</span>
          <span>{unitLabel(leftUnits)}</span>
        </div>
      )}
      {siloUnits > 0 && (
        <div className={styles.row} data-testid="debrief-home-silo">
          <span>Kept in silo</span>
          <span>{unitLabel(siloUnits)}</span>
        </div>
      )}
      {vehicleCost !== 0 && <PayRow label={`Vehicle · ${vehicleName}`} value={-vehicleCost} signed />}
      <div className={styles.netLine}>
        <span className={styles.netLabel}>Net</span>
        <AnimatedFrancs value={net} />
      </div>
    </section>
  )
}
