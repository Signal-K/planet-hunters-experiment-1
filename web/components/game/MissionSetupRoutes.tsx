'use client'

import { missionNeedsScan } from '@/lib/systems/SurveyScanSystem'
import { agencyTier } from '@/lib/agency/construction-translation'
import { planQuote } from '@/lib/mission-planner'
import { padNeedsService } from '@/lib/data/building-levels'
import { rocketPadLevel } from '@/lib/data/rockets'
import { communityBonusRate } from '@/lib/research/marketplace'
import { useEffect } from 'react'
import type { useGame } from '@/game-context'
import type { Screen } from '@/lib/game-types'
import { missionResumeScreen } from '@/lib/mission-resume'
import { asLoadout, loadoutBonuses } from '@/lib/launchpad/rocketBuilder'
import { ROCKET_MODELS, buildHoldLine, rocketDisplayForConfig, validateBuild } from '@/lib/data'
import { rocketCompatibleWithMission, rocketPrice } from '@/lib/rockets'
import { formatCurrency } from '@/lib/format'
import { useMissionRelayModels } from '@/lib/hooks/useMissionRelayModels'
import { requestMissionBoardEvent } from '@/lib/mission-board-nav'
import MissionLaunchControl from '@/components/game/screens/MissionLaunchControl'
import { LaunchSequenceCanvas } from '@/components/game/LaunchSequenceCanvas'
import MissionBoard from '@/components/game/MissionBoard'
import styles from './MissionSetupRoutes.module.css'

type Game = ReturnType<typeof useGame>
type RocketDisplay = ReturnType<typeof rocketDisplayForConfig>
export type MissionSetupRoute = Extract<Screen, 'missions' | 'targets' | 'rocket-buy' | 'fab'>

interface MissionSetupRoutesProps {
  screen: MissionSetupRoute
  game: Game
  rocketDisplay: RocketDisplay
  launchPending: boolean
  onTransferToLaunchpad: () => void
  onLaunch: () => void
  onLaunchComplete: () => void
  onMapSceneChange: (scene: { view: 'inner' | 'outer'; selectedLocationId: string | null }) => void
}

export default function MissionSetupRoutes({ screen, game, launchPending, onTransferToLaunchpad, onLaunch, onLaunchComplete, onMapSceneChange }: MissionSetupRoutesProps) {
  const relay = useMissionRelayModels({ catalog: game.catalog, missionsDone: game.player.missionsDone, explorationUnlocked: game.player.explorationUnlocked, francs: game.player.francs, player: game.player, sceneScope: game.sceneScope })
  const selectedVehicle = game.player.stagedRockets?.find(vehicle => vehicle.id === game.player.selectedStagedRocketId)
  const prepareAgencyRocket = game.prepareAgencyRocket
  const satelliteVehicleChoice = screen === 'rocket-buy' && game.mission?.payload?.instrumentId === 'planet-scan-satellite'
  useEffect(() => {
    if ((screen === 'rocket-buy' && !satelliteVehicleChoice) || (screen === 'fab' && !selectedVehicle)) prepareAgencyRocket()
  }, [screen, selectedVehicle, prepareAgencyRocket, satelliteVehicleChoice])

  // Older saves may still hold a prepared vehicle in the hangar. The R1 route
  // never asks for a second confirmation: roll it onto the pad on mount.
  useEffect(() => {
    if (screen === 'fab' && game.mission && game.target && selectedVehicle?.location === 'hangar') onTransferToLaunchpad()
  }, [game.mission, game.target, onTransferToLaunchpad, screen, selectedVehicle?.location])

  // A bare or temporarily incomplete build route must not force a trip to Hub
  // or the map. Keep the player in place, explain what is missing, and let
  // them choose the map when there is no mission context at all.
  if (screen === 'fab' && (!game.mission || !game.target)) {
    const loading = !!game.missionId || !!game.targetId
    return (
      <div className="game-screen theme-blueprint" data-testid="mission-context-recovery" role="status" style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
        <div style={{ maxWidth: 520, padding: 24, color: 'var(--ln-blueprint-ink)', background: 'var(--ln-blueprint-paper)', border: '2px solid var(--ln-blueprint-ink)', textAlign: 'center' }}>
          <p style={{ margin: '0 0 16px' }}>{loading ? 'Loading the selected mission…' : 'Choose an available mission before preparing a rocket.'}</p>
          {!loading && <button type="button" onClick={() => game.goToMissions()} style={{ minHeight: 44, padding: '0 16px', color: 'var(--ln-blueprint-paper)', background: 'var(--ln-blueprint-blue)', border: '2px solid var(--ln-blueprint-ink)', font: '800 14px var(--ln-font-display)', letterSpacing: '.08em', textTransform: 'uppercase' }}>Open mission map</button>}
        </div>
      </div>
    )
  }

  if (screen === 'missions') {
    return <MissionBoard
      catalog={game.catalog}
      player={game.player}
      initialPlan={game.mission?.customPlan}
      cards={relay.cardModels}
      selectedIndex={relay.selectedIndex}
      onSelectRelative={relay.selectRelativeSignal}
      onSelectMission={relay.selectSignal}
      onAccept={(id, destinationId) => game.onPickMission(id, destinationId)}
      onStartScan={game.startSurveyScan}
      onCaptureScan={game.captureSurveyScan}
      onCancelScan={game.cancelSurveyScan}
      onResolveScan={game.resolveSurveyScan}
      onSurveyMissionComplete={() => game.go('debrief')}
      onResumeCurrentMission={() => game.go(missionResumeScreen(game.player))}
      onClose={() => game.go('hub')}
      onSavePlan={plan => game.setPlayer(player => ({ ...player, missionPlans: { ...player.missionPlans, [plan.id]: plan } }))}
      onOpenEvent={eventId => { requestMissionBoardEvent(eventId); game.goToMissions() }}
      onPickTarget={game.onPickTarget}
      onRedeemFragments={game.onRedeemFragments}
      onCombineFragments={game.onCombineFragments}
      onCreditFrancs={francs => game.setPlayer(p => ({ ...p, francs: p.francs + francs }))}
      rocketImg={rocketDisplayForConfig(game.rocket).img}
      tutorialBlocked={relay.tutorialMissionInProgress}
      onboardingComplete={relay.onboardingComplete}
      onSceneChange={onMapSceneChange}
    />
  }

  if (satelliteVehicleChoice && game.mission && game.target) {
    const mission = game.mission
    const target = game.target
    const rockets = ROCKET_MODELS.filter(model => !model.locked
      && (model.missionsRequired <= game.player.missionsDone || !!game.player.unlockedBlueprints?.includes(`rocket:${model.id}`))
      && rocketPadLevel(model) <= agencyTier(game.player, 'launch')
      && model.stats.maxOrbit >= target.orbit
      && rocketCompatibleWithMission(model, mission))
    const prepared = (game.player.stagedRockets ?? []).filter(vehicle => validateBuild({
      mission, target, rocket: vehicle.rocket, parts: game.catalog.parts,
      launchpadLevel: agencyTier(game.player, 'launch'),
      loadoutBonus: loadoutBonuses(asLoadout(game.player.shipCustomizerParts)),
      fuelFraction: communityBonusRate(game.player).fuel,
    }).ok)
    return <main className={styles.vehicleChoice} data-testid="satellite-vehicle-choice">
      <header><button type="button" onClick={() => game.go('missions')}>← Map</button><span>Optional Moon charting · {target.name}</span></header>
      <section>
        <p className={styles.choiceKicker}>FIXED MISSION PAYLOAD</p>
        <h1>Planetary Survey Satellite</h1>
        <p>This satellite is the payload for this optional charting flight. Choose a compatible rocket, then continue through the usual launch review and transit.</p>
        <div className={styles.choiceHeading}><h2>Choose a rocket</h2><span>Available {formatCurrency(game.player.francs)}</span></div>
        {prepared.length > 0 && <div className={styles.preparedVehicles} aria-label="Compatible prepared rockets">
          <h3>Use an existing rocket</h3>
          {prepared.map(vehicle => {
            const model = ROCKET_MODELS.find(candidate => candidate.id === vehicle.rocketId)
            const selected = vehicle.id === game.player.selectedStagedRocketId
            const location = vehicle.location === 'hangar' ? 'in Hangar' : 'on pad'
            return <button key={vehicle.id} type="button" onClick={() => game.onMoveStagedRocket(vehicle.id)}>{selected ? `${model?.name ?? 'Prepared rocket'} · selected` : `Use ${model?.name ?? 'prepared rocket'} · ${location}`}</button>
          })}
        </div>}
        <div className={styles.rocketChoices}>
          {rockets.map(model => {
            const cost = rocketPrice(model, game.player, { payloadType: mission.payload?.type })
            return <article key={model.id}>
              <div><strong>{model.name}</strong><span>Orbit {model.stats.maxOrbit} · {model.stats.cargo}U cargo</span></div>
              <button type="button" disabled={game.player.francs < cost} onClick={() => game.onPurchaseRocket(model.id)}>{cost ? `Build for ${formatCurrency(cost)}` : 'Build this rocket'}</button>
            </article>
          })}
        </div>
        {rockets.length === 0 && <p role="status">No unlocked rocket can reach this destination yet.</p>}
      </section>
    </main>
  }

  if (!game.mission || !game.target) {
    const copy = screen === 'targets'
      ? 'Choose an available mission from the map to set its destination.'
      : screen === 'rocket-buy'
        ? 'Choose a mission and destination before preparing a rocket.'
        : 'The selected mission or destination is not available yet.'
    return <div className="game-screen theme-blueprint" data-testid="mission-context-recovery" role="status" style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
      <div style={{ maxWidth: 520, padding: 24, color: 'var(--ln-blueprint-ink)', background: 'var(--ln-blueprint-paper)', border: '2px solid var(--ln-blueprint-ink)', textAlign: 'center' }}>
        <p style={{ margin: '0 0 16px' }}>{copy}</p>
        <button type="button" onClick={() => game.goToMissions()} style={{ minHeight: 44, padding: '0 16px', color: 'var(--ln-blueprint-paper)', background: 'var(--ln-blueprint-blue)', border: '2px solid var(--ln-blueprint-ink)', font: '800 14px var(--ln-font-display)', letterSpacing: '.08em', textTransform: 'uppercase' }}>Open mission map</button>
      </div>
    </div>
  }
  const target = game.target
  const preparing = !selectedVehicle || selectedVehicle.location !== 'launchpad'
  // SSL-750: check the rocket that would actually fly. A vehicle left on the pad from another contract keeps its own
  // parts, so the job is checked against it, not against the design the builder would make for this job.
  const flyingRocket = selectedVehicle?.rocket ?? game.rocket
  const flyingDisplay = rocketDisplayForConfig(flyingRocket)
  const check = validateBuild({ mission: game.mission, target, rocket: flyingRocket, parts: game.catalog.parts, loadoutBonus: loadoutBonuses(asLoadout(game.player.shipCustomizerParts)), fuelFraction: communityBonusRate(game.player).fuel, launchpadLevel: agencyTier(game.player, 'launch') })
  const padWorn = padNeedsService(game.player)
  const customHold = missionNeedsScan(game.player, game.mission, target.id)
    ? 'Scan this location from the map first.'
    : game.mission.payload?.type === 'rover' && !game.player.shipCustomizerParts?.lander
      ? 'Install the Lander module before launching this rover mission.'
      : game.mission.customPlan ? planQuote(game.mission.customPlan, game.player, game.catalog).issues[0] : undefined
  const launchReady = check.ok && !padWorn && !customHold
  const vehicleName = selectedVehicle ? ROCKET_MODELS.find(model => model.id === selectedVehicle.rocketId)?.name : null
  const hold = check.holds?.[0]
  const blockedReason = launchReady ? null : customHold ? customHold : padWorn ? 'The launchpad needs service. Tap it on the Base.' : hold ? buildHoldLine(hold, vehicleName) : (check.problems[0] ?? 'Mission requirements not met')
  // Nothing is built or launched that cannot do the job (Liam, 02.11).
  // SSL-842: Launch stays on screen through the lift-off; a second tap must not launch again.
  const actionDisabled = launchPending || !selectedVehicle || selectedVehicle.location === 'hangar' || !launchReady
  const actionLabel = !launchReady ? "Can't launch" : preparing ? 'Preparing rocket' : 'Launch mission'

  return (
    <div data-testid="mission-launch-flow" className={styles.launchHost}>
      {!launchPending && <MissionLaunchControl
        game={game}
        launched={launchPending}
        blockedReason={blockedReason}
        primaryLabel={actionLabel}
        primaryDisabled={actionDisabled}
        primaryAction={onLaunch}
        rocketImage={flyingDisplay.img}
        rocketName={flyingDisplay.name}
      />}
      {launchPending && <LaunchSequenceCanvas rocketName={flyingDisplay.name} rocketImage={flyingDisplay.img} targetName={target.name} placed={game.player.placed} onComplete={onLaunchComplete} />}
    </div>
  )
}
