'use client'
import { releaseRouteAllowed } from '@/lib/inner-system'
import { accentColour } from '@/lib/launchpad/workshop'


import { useEffect, useRef, useState } from 'react'
import { asLoadout, loadoutBonuses } from '@/lib/launchpad/rocketBuilder'
import { activeVehicleFor, landerPartId } from '@/lib/launchpad/vehicle'
import { customizerPartById } from '@/lib/data/shipCustomizer'
import type { useGame } from '@/game-context'
import type { Screen } from '@/lib/game-types'
import type { Target } from '@/lib/data'
import { isFreeHaulMission, isOwnProgramMission, rocketDisplayForConfig } from '@/lib/data'
import { ORIONIDS_NIGHT_RUN_ID, RESOURCE_FOCUS_MISSION_ID } from '@/lib/data/missions'
import TransitScreen from '@/components/game/screens/TransitScreen'
import LandingScreen from '@/components/game/screens/LandingScreen'
import MiningScreen from '@/components/game/screens/MiningScreen'
import MiningTrip from '@/components/game/screens/MiningTrip'
import SolarMiningPreview from '@/components/game/screens/SolarMiningPreview'
import HomecomingScreen from '@/components/game/screens/HomecomingScreen'
import DeliveryScreen from '@/components/game/screens/DeliveryScreen'
import DebriefScreen from '@/components/game/screens/DebriefScreen'
import { storageCapacity, storedUnits } from '@/lib/systems/EconomySystem'
import { TRANSPORT_LESSON_MISSIONS_DONE } from '@/lib/systems/AgencyOnboardingSystem'
import { isFreeHaulEligibleMission } from '@/lib/data'
import { usesTakeOnSurface } from '@/lib/mission-surface'
import { DEBRIS_PRESETS, applyDebrisMined, getSkyEvent } from '@/lib/data/sky-events'
import { debrisNow } from '@/lib/hooks/useDebrisEvent'
import { FIREBALL_2026_BADGE, FIREBALL_SUBJECT_ID, grantFireballCatch } from '@/lib/orionids/fireball'
import { stampPlayer } from '@/lib/game-state-write'
import { guestDeliveryRunId } from '@/lib/takeon/GuestSolarFieldSync'
import { solarFieldId } from '@/lib/takeon/SolarFieldSync'
import { constructionPartsDelivered } from '@/lib/mission-planner'
import { showerForRunMission, showerForResource } from '@/lib/data/showers'
import { debriefExits } from '@/lib/debrief-exits'
import { onlineTelescopes } from '@/lib/research/paths'
import { addShowerCatches } from '@/lib/orionids/shower-ledger'
import { placeProbe } from '@/lib/probes/survey-probe'
import { showerRunCatches, showerRunFilled, showerRunPayout, withoutShowerFragments } from '@/lib/orionids/shower-run'
import { queueEventBadge, queueOrionidsEventProof } from '@/lib/orionids/persist'
import { captureGameEvent } from '@/lib/posthog'
import { missionResumeScreen } from '@/lib/mission-resume'
import { travelSceneParametersForScreen } from '@/lib/game-scenes'

const reportedDebrisBadges = new Set<string>()

function flightStops(player: Game['player']): Screen[] {
  const stops: Screen[] = ['hub', 'missions']
  const resume = missionResumeScreen(player)
  if (!stops.includes(resume)) stops.push(resume)
  return stops
}

function stepFlightDock(game: Game, dir: -1 | 1) {
  const stops = flightStops(game.player)
  const at = Math.max(0, stops.indexOf(game.screen))
  game.go(stops[(at + dir + stops.length) % stops.length])
}

type Game = ReturnType<typeof useGame>
type RocketDisplay = ReturnType<typeof rocketDisplayForConfig>
export type MissionOperationRoute = Extract<Screen, 'flight' | 'landing' | 'mining' | 'delivery' | 'debrief'>

interface MissionOperationRoutesProps {
  screen: MissionOperationRoute
  game: Game
  trainingMiningTry: boolean
  transitTarget: Target
  debriefOriginTarget: Target
  deliveryTargetName?: string
  originTargetName?: string
  rocketDisplay: RocketDisplay
}

// How long a run may stay unresolvable while online before it is treated as lost. The runtime
// catalog fetch has long settled by then, so a missing mission or target is not "still loading".
const UNAVAILABLE_GRACE_MS = 4000
const DISCARD_AFTER_MS = 6000

/** What the page knows about a run whose mission or target cannot be found. */
function describeMissingRun(game: Game) {
  const run = game.player.activeMission
  return {
    screen: game.screen,
    missionId: game.missionId ?? null,
    targetId: game.targetId ?? null,
    deliveryTargetId: game.deliveryTargetId ?? null,
    missionFound: !!game.mission,
    targetFound: !!game.target,
    runId: game.player.missionRunId ?? null,
    runMissionId: run?.id ?? null,
    runLabel: run?.label ?? null,
    runHasMissionCopy: !!run?.mission,
    runHasTargetCopy: !!run?.target,
    missionPhase: game.player.missionPhase ?? null,
    cargoKinds: Object.keys(game.player.miningCargoInProgress ?? {}).length,
    pausedRuns: game.player.pausedMissionRuns?.length ?? 0,
    catalogMissions: game.catalog.missions.length,
    catalogTargets: game.catalog.targets.length,
    online: navigator.onLine,
  }
}

/**
 * A saved run whose mission or target cannot be found used to render nothing: a blank scene with
 * only the HUD. This logs what is missing, and says so. A run that carries no copy of the missing
 * piece and still cannot resolve while online is unrecoverable, so it is discarded (no payout
 * penalty) and the player returns to the Base. Offline, the run is kept: the data may still arrive.
 */
function MissionRunUnavailable({ game }: { game: Game }) {
  const [slow, setSlow] = useState(false)
  const details = describeMissingRun(game)
  const unrecoverable = !(details.missionFound || details.runHasMissionCopy)
    || !(details.targetFound || details.runHasTargetCopy)
  const online = details.online
  const { abandonMission } = game
  const detailsKey = JSON.stringify(details)

  // The latest values, read by timers that must not restart on every game state change.
  const latest = useRef({ abandonMission, detailsKey, unrecoverable })
  latest.current = { abandonMission, detailsKey, unrecoverable }

  useEffect(() => {
    console.warn('mission run unavailable', detailsKey)
    captureGameEvent('mission_run_unavailable', JSON.parse(detailsKey))
  }, [detailsKey])

  useEffect(() => {
    const slowTimer = window.setTimeout(() => setSlow(true), UNAVAILABLE_GRACE_MS)
    const discardTimer = window.setTimeout(() => {
      const { abandonMission: abandon, detailsKey: key, unrecoverable: lost } = latest.current
      if (!navigator.onLine || !lost) return
      console.warn('mission run unrecoverable, discarding', key)
      captureGameEvent('mission_run_discarded', { ...JSON.parse(key), source: 'panel' })
      abandon({ confirmed: true, waivePenalty: true })
    }, DISCARD_AFTER_MS)
    return () => {
      window.clearTimeout(slowTimer)
      window.clearTimeout(discardTimer)
    }
  }, [])

  return (
    <div className="game-screen" role="status" style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      gap: 16, padding: 24, textAlign: 'center', minHeight: '100%',
    }}>
      <h1 style={{ fontSize: 18, letterSpacing: '0.1em', margin: 0 }}>
        {slow ? 'MISSION DETAILS UNAVAILABLE' : 'LOADING MISSION'}
      </h1>
      {slow && (
        <>
          <p style={{ fontSize: 14, margin: 0, maxWidth: 320, lineHeight: 1.5, opacity: 0.8 }}>
            {!online
              ? 'This run is saved, but its mission has not loaded and you are offline. Your run and cargo are kept.'
              : unrecoverable
                ? 'This run has lost its mission data and cannot be resumed. It will be cleared and you will return to the Base.'
                : 'This run is saved, but its mission has not loaded. Try again, or return to the Base. Your run and cargo are kept.'}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" className="ln-btn ln-btn--primary" onClick={() => window.location.reload()}>TRY AGAIN</button>
            <button type="button" className="ln-btn ln-btn--secondary" onClick={() => {
              // A run that cannot be flown is cleared on the way out, or the Base keeps showing it as a craft.
              if (unrecoverable && online) abandonMission({ confirmed: true, waivePenalty: true })
              else game.go('hub')
            }}>BACK TO BASE</button>
          </div>
        </>
      )}
    </div>
  )
}

export default function MissionOperationRoutes({
  screen,
  game,
  trainingMiningTry,
  transitTarget,
  debriefOriginTarget,
  deliveryTargetName,
  originTargetName,
  rocketDisplay,
}: MissionOperationRoutesProps) {
  const travelScene = travelSceneParametersForScreen(screen, game)
  const vehicle = activeVehicleFor(game.player)
  // The run's vehicle owns its pinned fit. Every operation branch reads this one
  // pair, so a later Workshop edit cannot change the haul, laser or landing leg.
  const fittedLoadout = vehicle?.loadout ?? asLoadout(game.player.shipCustomizerParts)
  const landerFitted = vehicle?.landerFitted ?? !!game.player.shipCustomizerParts?.lander
  const landerName = vehicle?.landerFitted ? customizerPartById(landerPartId(vehicle.loadout) ?? '')?.name ?? 'Lander module' : undefined
  const landerImage = landerFitted ? customizerPartById(landerPartId(fittedLoadout) ?? '')?.img : undefined
  const debriefCargo = game.deliveredCargo ?? game.lastCargo ?? {}
  const debriefIsFreeHaul = game.mission ? isFreeHaulMission(game.mission, debriefCargo) && !game.player.cargoSettledOffworld : false
  // SSL-651: a filled shower run pays its francs and keeps the fragments, so the debrief shows both and leaves them out of the sale.
  const runShower = showerForRunMission(game.mission?.id)
  const showerRun = runShower && showerRunFilled(game.player, runShower.id)
    ? { francs: showerRunPayout(game.player.missionsDone, runShower.id), fragments: showerRunCatches(game.player, runShower.id) }
    : null

  switch (screen) {
    case 'flight':
      return (
        <TransitScreen
          target={transitTarget}
          arrivalAt={game.player.arrivalAt}
          transitStartedAt={game.player.transitStartedAt}
          returning={!!game.player.returningToEarth}
          returnOriginName={game.mission?.deliveryTargetId
            ? (game.catalog.targets.find(target => target.id === game.mission?.deliveryTargetId)?.name ?? game.target?.name)
            : game.target?.name}
          requiresOrbitInsertion={game.mission?.payload?.instrumentId === 'body-orbiter'}
          returnNote={game.mission?.customPlan?.work === 'deliver' ? (game.mission.customPlan.outpostKit ? 'Outpost kit is on site. Next: review the mission debrief on Earth.' : 'Construction parts are on site. Next: review the mission debrief on Earth.') : undefined}
          isDelivery={!!game.player.headingToDelivery}
          francs={game.player.francs}
          fragmentCount={Math.max(0, Math.floor(game.player.stash?.orionid_debris ?? 0))}
          parts={fittedLoadout}
          vehicle={vehicle}
          livery={game.player.rocketLivery}
          agencyAccent={game.player.agencyAccent ? accentColour(game.player, game.catalog.targets) : undefined}
          onBack={() => game.go('hub')}
          onPrev={() => stepFlightDock(game, -1)}
          onNext={() => stepFlightDock(game, 1)}
          onHub={() => game.go('hub')}
          onAbandon={() => game.abandonMission({ confirmed: true })}
          onBoost={() => game.setPlayer(player => {
            if (player.arrivalAt == null) return player
            const now = Date.now()
            const remain = Math.max(0, player.arrivalAt - now)
            const cut = Math.min(remain, Math.max(2500, remain * 0.22))
            return { ...player, arrivalAt: now + remain - cut }
          })}
          onArrive={() => {
            if (!releaseRouteAllowed(game.target?.id, game.mission?.targetId, game.mission?.deliveryTargetId)) { game.go('hub'); return }
            if (game.player.returningToEarth) {
              game.onReturnArrived()
              return
            }
            if (game.player.headingToDelivery) {
              game.onDeliveryArrived()
              return
            }
            if (game.mission?.payload?.instrumentId === 'body-orbiter') {
              game.setPlayer(player => ({ ...player, missionPhase: 'debrief' }))
              game.setLastCargo({})
              game.go('debrief')
              return
            }
            const hasLander = landerFitted
            if (!game.mission?.id.startsWith('lander-') && (game.mission?.payload?.type === 'satellite' || game.mission?.payload?.type === 'deep-space-survey' || game.target?.type === 'exoplanet')) {
              if (game.mission?.payload?.instrumentId === 'planet-scan-satellite' && game.target) {
                // The payload stays aboard until the destination orbit. The run completes only after its three
                // orbital readings have charted this body; arrival itself is not a debrief.
                game.setPlayer(player => ({
                  ...player,
                  missionPhase: 'scanning',
                  planetScanSatelliteLaunchedAt: player.planetScanSatelliteLaunchedAt ?? Date.now(),
                }))
                game.setLastCargo({})
                game.startSurveyScan(game.target.id)
                game.go('missions')
                return
              }
              // SSL-773: a survey probe is released into orbit at the body and stays there.
              const probeAt = game.mission?.payload?.instrumentId === 'survey-probe' ? game.mission.targetId : null
              if (probeAt) game.setPlayer(current => placeProbe(current, probeAt, Date.now(), game.mission?.customPlan?.amount))
              game.setPlayer(player => ({
                ...player,
                missionPhase: 'debrief',
                planetScanSatelliteLaunchedAt: game.mission?.payload?.instrumentId === 'planet-scan-satellite'
                  ? (player.planetScanSatelliteLaunchedAt ?? Date.now())
                  : player.planetScanSatelliteLaunchedAt,
                transitSatelliteLaunchedAt: game.mission?.payload?.instrumentId === 'transit-telescope'
                  ? (player.transitSatelliteLaunchedAt ?? Date.now())
                  : player.transitSatelliteLaunchedAt,
                transitSatelliteLevel: game.mission?.payload?.instrumentId === 'transit-telescope'
                  ? Math.max(1, player.transitSatelliteLevel ?? 1)
                  : player.transitSatelliteLevel,
                // One telescope: launching it brings the transit and asteroid feeds online together.
                deepSpaceTelescopeBuilt: game.mission?.payload?.instrumentId === 'transit-telescope' || player.deepSpaceTelescopeBuilt,
                deepSpaceTelescopeLaunchedAt: game.mission?.payload?.instrumentId === 'transit-telescope'
                  ? (player.deepSpaceTelescopeLaunchedAt ?? Date.now())
                  : player.deepSpaceTelescopeLaunchedAt,
                saturnImagerLaunchedAt: game.mission?.payload?.instrumentId === 'saturn-imager'
                  ? (player.saturnImagerLaunchedAt ?? Date.now())
                  : player.saturnImagerLaunchedAt,
              }))
              game.setLastCargo({})
              game.go('debrief')
              return
            }
            if (hasLander) {
              game.setPlayer(player => ({
                ...player,
                missionPhase: 'landing',
                landingStartedAt: Date.now(),
              }))
              game.go('landing')
              return
            }
            game.setPlayer(player => ({
              ...player,
              missionPhase: 'mining',
            }))
            game.go('mining')
          }}
        />
      )

    case 'landing': {
      if (!game.mission || !game.target) return <MissionRunUnavailable game={game} />
      const mode = game.player.landingReturnStartedAt != null ? 'ascend' : 'descend'
      return (
        <LandingScreen
          scene={travelScene}
          key={JSON.stringify([game.player.missionRunId, game.mission.id, game.target.id, mode, game.player.landingStartedAt, game.player.landingReturnStartedAt])}
          target={game.target}
          zone={game.mission.customPlan?.zone}
          mode={mode}
          landerFitted={landerFitted}
          landerName={landerName}
          landerImage={landerImage}
          rocketId={vehicle?.rocketId}
          startedAt={mode === 'ascend' ? game.player.landingReturnStartedAt : game.player.landingStartedAt}
          onBack={() => game.go('hub')}
          onContinue={() => {
            if (mode === 'descend') {
              game.onLandingTouchdown()
              return
            }
            game.onRedockComplete(game.player.miningCargoInProgress ?? {})
          }}
        />
      )
    }

    case 'mining': {
      if (!game.mission || !game.target) return <MissionRunUnavailable game={game} />
      const usesTakeOnField = usesTakeOnSurface(game.mission)
      if ((game.mission.id === 'freeops-self-directed-mining' || game.mission.customPlan?.work === 'mine' || game.mission.category === 'free-mining' || game.mission.id.startsWith('self-directed-')) && !showerForRunMission(game.mission.id) && !usesTakeOnField) {
        const chassis = game.catalog.parts.chassis.find(part => part.id === game.rocket.chassis)
        const capacity = (chassis?.cargo ?? 1) + loadoutBonuses(fittedLoadout).capacity
        return <MiningTrip target={game.target} minerals={game.catalog.minerals} rocketImageSrc={rocketDisplay.img} capacity={capacity} laserTier={Math.max(game.catalog.parts.drill.find(part => part.id === game.rocket.drill)?.tier ?? 1, loadoutBonuses(fittedLoadout).laserTier ?? 0)} initialCargo={game.player.miningCargoInProgress} initialCharges={game.player.miningLaserCharges}
          onPersist={(cargo, charges) => game.setPlayer(player => ({ ...player, miningCargoInProgress: Object.keys(cargo).length ? cargo : undefined, miningLaserCharges: charges }))}
          onBack={(cargo, charges) => { game.setPlayer(player => ({ ...player, missionPhase: 'mining', miningCargoInProgress: Object.keys(cargo).length ? cargo : undefined, miningLaserCharges: charges })); game.go('hub') }}
          onComplete={cargo => { game.completeStep(6); if (landerFitted) { game.setPlayer(player => ({ ...player, missionPhase: 'landing', landingReturnStartedAt: Date.now(), miningCargoInProgress: cargo })); game.go('landing') } else game.onMiningDone(cargo) }} />
      }
      if (game.mission.customPlan?.work === 'mine' && game.mission.customPlan.zone) {
        const standaloneSite = game.player.landedSites?.[game.target.id]
        const partsDelivered = !!standaloneSite && constructionPartsDelivered(game.player, game.target.id, game.mission.customPlan.zone)
        return <SolarMiningPreview target={game.target} zone={game.mission.customPlan.zone} persistent={game.visualFixture !== 'solar-mining' && !game.stageGuestMode} stageGuestMode={game.stageGuestMode} runId={game.visualFixture === 'solar-mining' || game.stageGuestMode ? undefined : game.player.missionRunId} requireDeliveredParts={!!standaloneSite} partsDelivered={partsDelivered}
          onPause={() => { game.setPlayer(player => ({ ...player, missionPhase: 'mining' })); game.go('hub') }}
          onComplete={cargo => {
            game.completeStep(6)
            if (landerFitted) {
              game.setPlayer(player => ({ ...player, missionPhase: 'landing', landingReturnStartedAt: Date.now(), miningCargoInProgress: cargo }))
              game.go('landing')
            } else game.onMiningDone(cargo)
          }} />
      }
      const miningTargetId = game.target.id
      const chassis = game.catalog.parts.chassis.find(part => part.id === game.rocket.chassis)
      const limitedHold = (showerForRunMission(game.mission.id) || game.mission.id === RESOURCE_FOCUS_MISSION_ID || isFreeHaulEligibleMission(game.mission)) && chassis
        ? (chassis.cargo ?? 0) + loadoutBonuses(fittedLoadout).capacity
        : undefined
      return (
        <MiningScreen
          mission={game.mission}
          target={game.target}
          probeEvidence={game.player}
          rocketImageSrc={rocketDisplay.img}
          initialCargo={game.player.miningCargoInProgress}
          initialCharges={game.player.miningLaserCharges}
          francs={game.player.francs}
          onSpendFrancs={amount => game.setPlayer(player => ({ ...player, francs: Math.max(0, player.francs - amount) }))}
          onPersist={(cargo, charges) => {
            game.setPlayer(player => ({
              ...player,
              miningCargoInProgress: Object.keys(cargo).length > 0 ? cargo : undefined,
              miningLaserCharges: charges,
            }))
          }}
          onBack={(cargo, charges) => {
            game.setPlayer(player => ({
              ...player,
              missionPhase: 'mining',
              miningCargoInProgress: Object.keys(cargo).length > 0 ? cargo : undefined,
              miningLaserCharges: charges,
            }))
            game.go('hub')
          }}
          onSwitchMission={(cargo, charges) => {
            // SSL-708: the mining menu's Switch mission keeps this run's progress, like Return to hub.
            game.setPlayer(player => ({
              ...player,
              missionPhase: 'mining',
              miningCargoInProgress: Object.keys(cargo).length > 0 ? cargo : undefined,
              miningLaserCharges: charges,
            }))
            game.go('missions')
          }}
          onComplete={cargo => {
            game.completeStep(6)
            if (landerFitted) {
              game.setPlayer(player => ({
                ...player,
                missionPhase: 'landing',
                landingReturnStartedAt: Date.now(),
                miningCargoInProgress: cargo,
              }))
              game.go('landing')
              return
            }
            game.onMiningDone(cargo)
          }}
          minerals={game.catalog.minerals}
          laserChargeCap={game.laserChargeCap}
          laserTier={Math.max(game.catalog.parts.drill.find(p => p.id === game.rocket.drill)?.tier ?? 1, loadoutBonuses(fittedLoadout).laserTier ?? 0)}
          trainingMiningTry={trainingMiningTry}
          deliveryTargetName={deliveryTargetName}
          onAbandon={() => game.abandonMission({ confirmed: true })}
          addToast={game.addToast}
          hasPriorSelfDirectedExperience={
            Object.keys(game.player.clientMissions ?? {}).length > 0
            || (game.player.dailyClientPool?.completedIds.length ?? 0) > 0
          }
          isFreeHaulEligible={isFreeHaulEligibleMission(game.mission)}
          storageFree={Math.max(0, storageCapacity(game.player) - storedUnits(game.player.stash))}
          orionidsBadgeTier={game.player.badges?.['orionids-2026']?.tier ?? null}
          fragmentCatches={showerRunCatches(game.player, showerForRunMission(game.mission.id)?.id)}
          cargoCapacity={limitedHold}
          fireballCaughtAt={game.player.fireball2026CaughtAt ?? null}
          skyEventLocation={game.player.skyEventLocation}
          onFireballCaught={() => {
            const now = debrisNow()
            const preview = grantFireballCatch(game.player, now)
            if (preview.badge && !reportedDebrisBadges.has(preview.badge.eventId)) {
              reportedDebrisBadges.add(preview.badge.eventId)
              captureGameEvent('badge_earned', { event_id: preview.badge.eventId, tier: preview.badge.tier, activity: 'fireball' })
              game.addToast(`Fireball 2026 ${preview.badge.tier} badge. The fragment is worth far more at the Exchange.`, 'ok')
              queueEventBadge({
                eventId: FIREBALL_2026_BADGE,
                tier: preview.badge.tier,
                earnedAt: preview.badge.earnedAt,
                subjectId: FIREBALL_SUBJECT_ID,
                marker: FIREBALL_2026_BADGE,
              })
            }
            game.setPlayer(player => grantFireballCatch(player, now).player)
          }}
          onDebrisMined={resourceId => {
            const now = debrisNow()
            const preset = DEBRIS_PRESETS.find(p => p.resourceId === resourceId)
            if (!preset) return
            captureGameEvent('sky_event_debris_mined', { event_id: preset.eventId, resource: resourceId })
            // State update is pure and idempotent; the toast/analytics side effects
            // are deduped per event so a re-run updater or fast second chunk can't repeat them.
            const { badge } = applyDebrisMined(game.player, preset, now)
            if (badge && !reportedDebrisBadges.has(badge.eventId)) {
              reportedDebrisBadges.add(badge.eventId)
              captureGameEvent('badge_earned', { event_id: badge.eventId, tier: badge.tier, activity: 'debris-mining' })
              const name = getSkyEvent(badge.eventId)?.name ?? preset.label
              game.addToast(`${name} ${badge.tier} badge earned`, 'ok')
            }
            game.setPlayer(player => {
              const mined = applyDebrisMined(player, preset, now).player
              // SSL-658: a catch goes in its own shower's ledger, so another shower's run never counts it.
              const caughtShower = showerForResource(resourceId)
              if (!caughtShower) return mined
              return stampPlayer(addShowerCatches(mined, caughtShower.id, 1), 'event', now)
            })
          }}
          onEventProof={screenshot => {
            if (game.mission?.id !== ORIONIDS_NIGHT_RUN_ID) return
            const missionRunId = game.player.missionRunId ?? (game.player.transitStartedAt ? `launch-${game.player.transitStartedAt}` : '')
            if (!missionRunId) return
            queueOrionidsEventProof({
              missionId: game.mission.id,
              missionRunId,
              targetId: miningTargetId,
              screenshot,
              capturedAt: debrisNow(),
            })
          }}
        />
      )
    }

    case 'delivery': {
      const berth = game.catalog.targets.find(body => body.id === game.deliveryTargetId)
      if (!game.mission || !berth) return <MissionRunUnavailable game={game} />
      const constructionPartsPlan = game.mission.customPlan?.work === 'deliver'
        && game.mission.customPlan.zone !== undefined
        && game.mission.customPlan.targetId === berth.id
        && game.player.landedSites?.[berth.id]?.zone === game.mission.customPlan.zone
      const constructionSiteId = constructionPartsPlan ? solarFieldId(berth.id, game.mission.customPlan?.zone) : undefined
      const receiptId = game.stageGuestMode && constructionSiteId && game.player.deliveryUnloadStartedAt
        ? guestDeliveryRunId(game.player.missionRunId, game.mission.id, game.player.deliveryUnloadStartedAt)
        : game.player.missionRunId
      const storedReceipt = receiptId ? game.player.deliveryReceipts?.[receiptId] : undefined
      const pendingPartsReceipts = constructionPartsPlan && !storedReceipt ? { ...game.player.deliveryReceipts, [receiptId ?? 'pending']: { targetId: berth.id, zone: game.mission.customPlan!.zone!, cargo: game.lastCargo ?? {}, at: Date.now() } } : game.player.deliveryReceipts
      const solarPartsComplete = constructionPartsPlan && constructionPartsDelivered({ deliveryReceipts: pendingPartsReceipts }, berth.id, game.mission.customPlan!.zone!)
      return (
        <DeliveryScreen
          scene={travelScene}
          target={berth}
          mission={game.mission}
          cargo={game.lastCargo ?? {}}
          minerals={game.catalog.minerals}
          startedAt={game.player.deliveryUnloadStartedAt}
          onBack={() => game.go('hub')}
          onComplete={game.onDeliveryUnloadComplete}
          clientName={game.mission.client ? game.catalog.clients[game.mission.client]?.name : undefined}
          useTakeonDropoff={game.player.missionsDone === TRANSPORT_LESSON_MISSIONS_DONE || (game.mission.customPlan?.work === 'deliver' && game.mission.customPlan.zone !== undefined && game.mission.customPlan.targetId === berth.id)}
          solarSiteId={constructionSiteId}
          stageGuestMode={game.stageGuestMode}
          key={JSON.stringify([game.stageGuestMode, game.authUserId, constructionSiteId, receiptId])}
          runId={receiptId}
          ownerId={game.authUserId ?? undefined}
          storedCargo={storedReceipt?.targetId === berth.id && storedReceipt.zone === game.mission.customPlan?.zone ? storedReceipt.cargo : undefined}
          onPartsStored={game.onPartsStored}
          solarPartsComplete={solarPartsComplete}
          siteHabitatVerified={!!constructionSiteId && !!game.player.outposts?.[constructionSiteId]}
          onConfirmPersistedHabitat={game.markFirstOutpostPlaced}
          rocketImageSrc={rocketDisplay.img}
        />
      )

    }

    case 'debrief':
      if (!game.mission || !game.target) return <MissionRunUnavailable game={game} />
      if (game.player.homeDeliveryPending && game.lastCargo) {
        return (
          <HomecomingScreen
            player={game.player}
            mission={game.mission}
            cargo={game.lastCargo}
            minerals={game.catalog.minerals}
            clientName={game.mission.client ? game.catalog.clients[game.mission.client]?.name : undefined}
            onConfirm={game.onHomeDelivery}
            onLanded={() => game.setPlayer(player => ({ ...player, homeDeliveryPending: false }))}
            rocketImageSrc={rocketDisplay.img}
          />
        )
      }
      return (
        <DebriefScreen
          scene={travelScene}
          mission={game.mission}
          constructionState={game.player}
          syncLedger={game.syncLedger}
          target={debriefOriginTarget}
          originTargetName={originTargetName}
          cargo={debriefCargo}
          onDone={game.onDebriefDone}
          homeSettlement={game.player.homeSettlement}
          stashUnits={storedUnits(game.player.stash)}
          minerals={game.catalog.minerals}
          clients={game.catalog.clients}
          clientMissions={game.player.clientMissions}
          explorationUnlocked={game.player.explorationUnlocked}
          annotations={game.player.researchAnnotations}
          missionsDone={game.player.missionsDone}
          shipDestroyed={!!game.player.shipDestroyed}
          rocket={game.rocket}
          rocketSource={game.player.missionRocketSource}
          deliveryTargetName={deliveryTargetName}
          storageCapacity={storageCapacity(game.player)}
          storageUsed={storedUnits(game.player.stash)}
          showerRun={showerRun}
          exits={debriefExits({
            probeDeployment: game.mission.payload?.instrumentId === 'survey-probe',
            showerRun: !!showerRun,
            programOperation: isOwnProgramMission(game.mission),
            hasInstrument: onlineTelescopes(game.player).length > 0,
            guided: !game.player.explorationUnlocked,
          })}
        />
      )
  }
}
