'use client'

import { hasFlybyMission, missionLocationGate, isLocationClientMission } from '@/lib/mission-order'
import { agencyTier } from '@/lib/agency/construction-translation'
import { planQuote } from '@/lib/mission-planner'
import { padNeedsService } from '@/lib/data/building-levels'
import { useEffect } from 'react'
import type { useGame } from '@/game-context'
import type { Screen } from '@/lib/game-types'
import { missionResumeScreen } from '@/lib/mission-resume'
import { asLoadout } from '@/lib/launchpad/rocketBuilder'
import { activeStagedRocket, assembledVehicleFromStaged, landerPartId, vehicleReadiness } from '@/lib/launchpad/vehicle'
import { ROCKET_MODELS, buildHoldLine, rocketDisplayForConfig } from '@/lib/data'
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
  const selectedVehicle = activeStagedRocket(game.player, game.missionId, game.targetId)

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
          {!loading && <button type="button" className="ln-btn ln-btn--primary" onClick={() => game.goToMissions()}>Open mission map</button>}
        </div>
      </div>
    )
  }

  if (screen === 'missions') {
    return <MissionBoard
      catalog={game.catalog}
      player={game.player}
      ownerId={game.authUserId}
      localOnly={game.stageGuestMode}
      initialPlan={game.mission?.customPlan}
      cards={relay.cardModels}
      selectedIndex={relay.selectedIndex}
      onSelectRelative={relay.selectRelativeSignal}
      onSelectMission={relay.selectSignal}
      onAccept={(id, destinationId) => game.onPickMission(id, destinationId)}
      onStartScan={game.startSurveyScan}
      onAimScan={game.aimSurveyScan}
      onCaptureScan={game.captureSurveyScan}
      onCancelScan={game.cancelSurveyScan}
      onResolveScan={game.resolveSurveyScan}
      onSurveyMissionComplete={() => game.go('debrief')}
      onResumeCurrentMission={() => game.go(missionResumeScreen(game.player))}
      onAbandonCurrentMission={() => game.abandonMission({ confirmed: true })}
      onClose={() => game.go('hub')}
      onOpenWorkshop={(missionId, targetId) => game.onPickMission(missionId, targetId, 'workshop')}
      onSavePlan={plan => game.setPlayer(player => ({ ...player, missionPlans: { ...player.missionPlans, [plan.id]: plan } }))}
      onStartRoverDispatch={game.onStartRoverDispatch}
      onIdleClientAction={game.onIdleClientAction}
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

  if (!game.mission || !game.target) {
    const copy = screen === 'targets'
      ? 'Choose an available mission from the map to set its destination.'
      : screen === 'rocket-buy'
        ? 'Choose a mission and destination before preparing a rocket.'
        : 'The selected mission or destination is not available yet.'
    return <div className="game-screen theme-blueprint" data-testid="mission-context-recovery" role="status" style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
      <div style={{ maxWidth: 520, padding: 24, color: 'var(--ln-blueprint-ink)', background: 'var(--ln-blueprint-paper)', border: '2px solid var(--ln-blueprint-ink)', textAlign: 'center' }}>
        <p style={{ margin: '0 0 16px' }}>{copy}</p>
        <button type="button" className="ln-btn ln-btn--primary" onClick={() => game.goToMissions()}>Open mission map</button>
      </div>
    </div>
  }
  if (isLocationClientMission(game.mission)) return <div className="game-screen theme-blueprint" data-testid="legacy-client-parked" role="status" style={{ display:'grid',placeItems:'center',padding:24 }}>
    <div style={{maxWidth:520,padding:24}}>
      <h2>Legacy client flight parked</h2><p>Your prepared vehicle and saved mission remain in your account. This release uses local outpost mining instead. No additional rocket purchase is required.</p>
      <button type="button" className="ln-btn ln-btn--primary" onClick={()=>game.goToMissions()}>Go to outposts</button>
    </div></div>
  const target = game.target
  const preparing = !!selectedVehicle && selectedVehicle.location !== 'launchpad'
  // SSL-750: check the rocket that would actually fly. A vehicle left on the pad from another contract keeps its own
  // parts, so the job is checked against it, not against the design the builder would make for this job.
  const flyingVehicle = selectedVehicle ? assembledVehicleFromStaged(selectedVehicle, game.player) : null
  const flyingRocket = flyingVehicle?.rocket ?? game.rocket
  const flyingDisplay = rocketDisplayForConfig(flyingRocket)
  const loadout = asLoadout(game.player.shipCustomizerParts)
  const check = vehicleReadiness({
    mission: game.mission,
    target,
    // A pad vehicle keeps the fit it rolled out with; the bench is only a fallback.
    vehicle: flyingVehicle ?? { rocket: flyingRocket, loadout, landerFitted: !!landerPartId(loadout) },
    player: game.player,
    catalog: game.catalog,
  })
  const padWorn = padNeedsService(game.player)
  const locationGate = missionLocationGate(game.player, game.mission, target.id, hasFlybyMission(game.catalog, target.id), target.name)
  const customHold = locationGate?.line ?? (game.mission.customPlan ? planQuote(game.mission.customPlan, game.player, game.catalog).issues[0] : undefined)
  const launchReady = check.ok && !padWorn && !customHold
  const vehicleName = selectedVehicle ? ROCKET_MODELS.find(model => model.id === selectedVehicle.rocketId)?.name : null
  const hold = check.holds?.[0]
  // The bench may already have a lander while the selected pad vehicle does not.
  // Say the action that fixes it: roll that vehicle out again, do not refit the bench.
  const stalePadLander = !!selectedVehicle && selectedVehicle.location === 'launchpad' && !flyingVehicle?.landerFitted && !!landerPartId(asLoadout(game.player.shipCustomizerParts)) && check.missingEquipment.includes('lander')
  const blockedReason = launchReady ? null
    : customHold ? customHold
    : padWorn ? 'The launchpad needs service. Tap it on the Base.'
    : stalePadLander ? 'This vehicle is on the pad without a lander. Roll it out again from the Workshop with the fitted lander.'
    : hold ? buildHoldLine(hold, vehicleName)
    : (check.problems[0] ?? 'Mission requirements not met')
  // Nothing is built or launched that cannot do the job (Liam, 02.11).
  // SSL-842: Launch stays on screen through the lift-off; a second tap must not launch again.
  const actionDisabled = launchPending || !selectedVehicle || selectedVehicle.location === 'hangar' || !launchReady
  const actionLabel = !launchReady ? "Can't launch" : !selectedVehicle ? 'Build a rocket first' : preparing ? 'Preparing rocket' : 'Launch mission'

  return (
    <div data-testid="mission-launch-flow" className={styles.launchHost}>
      {!launchPending && <MissionLaunchControl
        game={game}
        launched={launchPending}
        blockedReason={blockedReason}
        primaryLabel={actionLabel}
        primaryDisabled={actionDisabled}
        primaryAction={onLaunch}
        modelId={selectedVehicle?.rocketId}
        rocketImage={flyingDisplay.img}
        rocketName={selectedVehicle ? flyingDisplay.name : undefined}
      />}
      {launchPending && <LaunchSequenceCanvas rocketName={flyingDisplay.name} rocketImage={flyingDisplay.img} modelId={selectedVehicle?.rocketId} player={game.player} vehicleStage={selectedVehicle?.stage ?? 'stack'} targetName={target.name} onComplete={onLaunchComplete} />}
    </div>
  )
}
