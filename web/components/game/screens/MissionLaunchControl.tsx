'use client'

import { useEffect } from 'react'
import { LaunchPadView } from '@/components/game/LaunchPadView'
import { useTakeOnSite } from '@/components/game/TakeOnSiteProvider'
import { launchSiteVehicle } from '@/lib/scene/takeon-site'
import { ROCKET_ASSETS } from '@/lib/rocket-assets'
import { locationScanned } from '@/lib/systems/SurveyScanSystem'
import { requestMissionBoardSite } from '@/lib/mission-board-nav'
import { isLoadedRoverReadyForDispatch, isRoverSetupPlan } from '@/lib/mission-planner'
import { marketplaceOrdersForPlan } from '@/lib/marketplace'
import type { useGame } from '@/game-context'
import { isOwnProgramMission, SELF_DIRECTED_MINING_MISSION_ID, ROCKET_MODELS } from '@/lib/data'
import { agencyTier } from '@/lib/agency/construction-translation'
import { asLoadout } from '@/lib/launchpad/rocketBuilder'
import { activeStagedRocket, landerPartId, stagedLoadout, vehicleReadiness } from '@/lib/launchpad/vehicle'
import { rocketConfigForModel, rocketPadLevel } from '@/lib/data/rockets'
import { rocketPrice } from '@/lib/rockets'
import { formatCurrency } from '@/lib/format'
import { missionReviewRows } from '@/components/game/missions/mission-instance'
import styles from './MissionLaunchControl.module.css'

type Game = ReturnType<typeof useGame>

/** Mission briefing set at the player's launch site. */
export default function MissionLaunchControl({ game, blockedReason, launched, primaryAction, primaryLabel, primaryDisabled = false, rocketName, rocketImage, modelId }: {
  game: Game
  blockedReason: string | null
  launched: boolean
  primaryAction: () => void
  primaryLabel: string
  primaryDisabled?: boolean
  rocketImage: string
  rocketName: string
  modelId?: string
}) {
  const { mission, target, player } = game
  const takeon = useTakeOnSite()
  const padVehicle = launchSiteVehicle(player, game.missionId, game.targetId, modelId)
  const padLoadoutKey = JSON.stringify(padVehicle.loadout)
  useEffect(() => {
    takeon.syncVehicle(padVehicle.rocketId, padVehicle.loadout)
  }, [padVehicle.rocketId, padLoadoutKey, takeon.syncVehicle]) // eslint-disable-line react-hooks/exhaustive-deps
  const jobVehicle = activeStagedRocket(player, mission?.id, target?.id)
  const staged = jobVehicle?.location === 'launchpad'
  const roverPlan = isRoverSetupPlan(mission?.customPlan, target?.id ?? '', player)
  const roverDispatchReady = isLoadedRoverReadyForDispatch(mission?.customPlan, target?.id ?? '', player)
  const rocketChoices = ROCKET_MODELS.filter(model => !model.locked && model.missionsRequired <= player.missionsDone && rocketPadLevel(model) <= agencyTier(player, 'launch')).map(model => {
    const alreadyBuilt = jobVehicle?.rocketId === model.id ? jobVehicle : undefined
    const availableVehicle = player.stagedRockets?.find(vehicle => vehicle.rocketId === model.id && vehicle.missionId === mission?.id && vehicle.targetId === target?.id)
    let rocket = alreadyBuilt?.rocket ?? availableVehicle?.rocket ?? rocketConfigForModel(model)
    if (mission?.payload?.type === 'rover') rocket = { ...rocket, drill: 'cargo-module-t1' }
    // A vehicle already prepared for this job keeps its pinned fit; a new hull
    // would take the current Workshop fit.
    const fitted = alreadyBuilt ?? availableVehicle
    const loadout = fitted ? stagedLoadout(fitted, player) : asLoadout(player.shipCustomizerParts)
    const compatible = !!mission && !!target && vehicleReadiness({
      mission,
      target,
      vehicle: { rocket, loadout, landerFitted: !!landerPartId(loadout) },
      player,
      catalog: game.catalog,
    }).ok
    const price = rocketPrice(model, player, { payloadType: mission?.payload?.type })
    return { model, availableVehicle, compatible, price, selected: model.id === jobVehicle?.rocketId }
  })
  if (!mission || !target) return null
  const reviewRows = missionReviewRows(mission, { targetId: target.id, deliveryTargetId: game.deliveryTargetId, rocket: game.rocket }, game.catalog)
  const marketplaceOrders = marketplaceOrdersForPlan(mission.customPlan, player.stash)
  const marketplaceFee = marketplaceOrders.reduce((sum, order) => sum + order.fee, 0)
  // Older saved/catalog missions can still carry the former internal name.
  const roverZone = player.landedSites?.[target.id]?.zone ?? 'prime'
  const title = roverPlan ? roverDispatchReady ? `${target.name} rover · ready for site dispatch` : `Prepare a ${target.name} rover` : mission.id === SELF_DIRECTED_MINING_MISSION_ID || mission.title === 'Self-Directed Mining Run' ? 'Mining trip' : mission.title
  const interior = Object.values(ROCKET_ASSETS).find(asset => asset.exterior === rocketImage)?.blueprint
  const scanTarget = !locationScanned(player, target.id) ? target.id : mission.deliveryTargetId ?? target.id
  const actionDisabled = roverPlan ? launched || !roverDispatchReady : primaryDisabled
  const actionLabel = roverDispatchReady ? `Return to ${target.name} · dispatch rover` : roverPlan ? `Load a ${target.name} rover to continue` : primaryLabel
  const returnToRoverSite = () => {
    requestMissionBoardSite('free', target.id)
    game.go('missions')
  }
  const action = roverDispatchReady ? returnToRoverSite : primaryAction
  const headerState = roverDispatchReady || (!blockedReason && staged) ? 'ready' : blockedReason ? 'hold' : 'idle'
  const headerCopy = roverDispatchReady ? 'Rover staged · dispatch next' : roverPlan ? 'Rover setup' : blockedReason ? 'Not ready yet' : !staged ? 'Build a rocket to launch' : 'Ready to launch'

  return (
    <main className={styles.scene} data-testid="mission-launch-control" data-kind={isOwnProgramMission(mission) ? 'agency' : 'client'}>
      <header className={styles.header}>
        <button type="button" className="inst-key inst-key--ghost inst-key--compact" onClick={roverPlan ? returnToRoverSite : () => game.go('missions')}>{roverPlan ? `← ${target.name} site` : '← Map'}</button>
        <p data-state={headerState}><i className="inst-lamp" data-state={headerState === 'ready' ? 'on' : headerState === 'hold' ? 'warn' : 'active'} aria-hidden="true" />{headerCopy}</p>
      </header>
      <div className={styles.layout}>
        <div className={styles.preview}>
          <LaunchPadView modelId={modelId} rocketImage={staged ? rocketImage : undefined} />
          <div className={styles.siteLabel}><span>Launch site</span><strong>{rocketName}</strong><span>{staged ? 'On the pad' : 'Not built yet'}</span></div>
        </div>
        <section className={styles.mission} aria-label="Mission briefing">
          <div className={styles.missionBody}>
          <p className={styles.kicker}>Your trip</p>
          <h1>{title}</h1>
          <p className={styles.destination}>{roverDispatchReady ? 'Next step' : roverPlan ? 'Rover payload destination' : 'Going to'} <strong>{roverDispatchReady ? `${target.name} · ${roverZone} site dispatch` : target.name}</strong></p>
          {roverDispatchReady && <p className={styles.hold} role="status">{jobVehicle?.payload?.name ?? 'Surface rover'} is staged on the pad for your saved {roverZone} {target.name} site. Return to that site to dispatch it; a mining flight is not needed.</p>}
          {roverPlan && !roverDispatchReady && <p className={styles.hold} role="status">Load the selected {target.name} vehicle with a rover payload before continuing to site dispatch.</p>}
          {!roverPlan && <dl>
            {reviewRows.filter(row => row.label.toLowerCase() !== 'destination' && !(row.label.toLowerCase() === 'cargo' && (mission.id === SELF_DIRECTED_MINING_MISSION_ID || mission.customPlan?.work === 'mine'))).map((row, index) => <div key={`${row.label}-${index}`}><dt>{row.label.toLowerCase() === 'operation' ? 'Job' : row.label}</dt><dd>{row.value === 'Mine materials' ? 'Mine' : row.value}</dd></div>)}
          </dl>}
          {marketplaceFee > 0 && <p className={styles.hold} data-testid="launch-marketplace-fee">Marketplace order at launch: {marketplaceOrders.map(order => `${order.missing} ${game.catalog.minerals[order.mineral]?.name ?? order.mineral}`).join(', ')} · {formatCurrency(marketplaceFee, { compact: true })}. Paid when you launch.</p>}
          {!roverDispatchReady && rocketChoices.length > 0 && <section className={styles.rocketChoices} aria-label="Choose launch rocket">
            <strong>{!staged && !rocketChoices.some(choice => choice.availableVehicle) ? 'Build your rocket' : 'Choose your rocket'}</strong>
            {rocketChoices.map(({ model, availableVehicle, compatible, price, selected }) => <button key={model.id} type="button" className={`inst-key inst-key--compact ${styles.rocketKey}`} data-testid={`rocket-choice-${model.id}`} disabled={!compatible || selected} aria-pressed={selected} onClick={() => availableVehicle ? game.onMoveStagedRocket(availableVehicle.id) : game.onPurchaseRocket(model.id)}>
              <span className="inst-key__lamp" aria-hidden="true" />{model.name} · {selected ? 'Selected' : !compatible ? 'Does not fit' : availableVehicle ? 'Choose stored rocket' : `Build · ${formatCurrency(price, { compact: true })}`}
            </button>)}
            {!staged && rocketChoices.some(choice => choice.compatible && !choice.availableVehicle) && <p className={styles.hold} data-testid="rocket-build-hint">Building charges Francs and moves the rocket to the pad.</p>}
          </section>}
          {interior && <details className={styles.interior}><summary>View inside {rocketName}</summary><img src={interior} alt={`${rocketName} interior cutaway`} /></details>}
          {blockedReason && !launched && <p className={styles.hold} role="status">{blockedReason}</p>}
          </div>
          <div className={styles.actions}>
            {blockedReason?.startsWith('Scan this location') && <button type="button" className={`inst-key inst-key--ghost inst-key--compact ${styles.secondary}`} onClick={() => { requestMissionBoardSite('free', scanTarget); game.go('missions') }}>Scan location</button>}
            <button type="button" className={`inst-key inst-key--primary ${styles.launch}`} data-testid="review-launch" disabled={actionDisabled} onClick={action}><span className="inst-key__lamp" aria-hidden="true" />{actionLabel}</button>
          </div>
        </section>
      </div>
    </main>
  )
}
