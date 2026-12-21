'use client'

import { LaunchSiteScene } from '@/components/game/LaunchSiteScene'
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
import { rocketJobRoles, rocketPrice } from '@/lib/rockets'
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
  rocketName?: string
  modelId?: string
}) {
  const { mission, target, player } = game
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
  const rocketRoles = rocketJobRoles(
    rocketChoices.map(choice => choice.model),
    mission,
    model => rocketChoices.find(choice => choice.model.id === model.id)?.compatible ?? false,
    target,
  )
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
        <button type="button" className="ln-btn ln-btn--ghost" onClick={roverPlan ? returnToRoverSite : () => game.go('missions')}>{roverPlan ? `← ${target.name} site` : '← Map'}</button>
        <p data-state={headerState}><i className="inst-lamp" data-state={headerState === 'ready' ? 'on' : headerState === 'hold' ? 'warn' : 'active'} aria-hidden="true" />{headerCopy}</p>
      </header>
      <div className={styles.preview}>
        <LaunchSiteScene player={player} modelId={modelId} rocketImage={staged ? rocketImage : undefined} showRocket={staged} />
      </div>
      <div className={styles.sceneShade} aria-hidden="true" />
      <div className={styles.siteLabel}><span>Launch site</span><strong>{staged ? rocketName : 'Empty pad'}</strong>{staged && <span>On the pad</span>}</div>
      <div className={styles.layout}>
        <section className={styles.mission} aria-label="Mission briefing">
          <div className={styles.missionBody}>
          <p className={styles.kicker}>Your trip</p>
          <h1>{title}</h1>
          {roverDispatchReady && <p className={styles.destination}>Next step <strong>{`${target.name} · ${roverZone} site dispatch`}</strong></p>}
          {roverDispatchReady && <p className={styles.hold} role="status">{jobVehicle?.payload?.name ?? 'Surface rover'} is staged on the pad for your saved {roverZone} {target.name} site. Return to that site to dispatch it; a mining flight is not needed.</p>}
          {roverPlan && !roverDispatchReady && <p className={styles.hold} role="status">Load the selected {target.name} vehicle with a rover payload before continuing to site dispatch.</p>}
          {!roverPlan && <dl>
            {reviewRows.filter(row => row.label.toLowerCase() !== 'destination' && !(row.label.toLowerCase() === 'cargo' && (mission.id === SELF_DIRECTED_MINING_MISSION_ID || mission.customPlan?.work === 'mine'))).map((row, index) => <div key={`${row.label}-${index}`}><dt>{row.label.toLowerCase() === 'operation' ? 'Job' : row.label}</dt><dd>{row.value === 'Mine materials' ? 'Mine' : row.value}</dd></div>)}
          </dl>}
          {!roverDispatchReady && rocketChoices.length > 0 && <section className={styles.rocketChoices} aria-label="Choose launch rocket">
            <strong>{!staged && !rocketChoices.some(choice => choice.availableVehicle) ? 'Build your rocket' : 'Choose your rocket'}</strong>
            {marketplaceFee > 0 && <p className={styles.launchCost} data-testid="launch-cost-disclosure">Launch cost: rocket build and materials <strong>{formatCurrency((rocketChoices.find(choice => choice.selected)?.price ?? rocketChoices.find(choice => choice.compatible)?.price ?? 0) + marketplaceFee, { compact: true })}</strong> total. Materials {formatCurrency(marketplaceFee, { compact: true })} are paid at launch.</p>}
            {rocketChoices.map(({ model, availableVehicle, compatible, price, selected }) => {
              const role = rocketRoles.get(model.id)
              const roleNote = role?.kind === 'use' ? 'Fits this job · lowest build price' : role?.note
              return <button key={model.id} type="button" className={`ln-btn ln-btn--secondary ${styles.rocketKey}`} data-testid={`rocket-choice-${model.id}`} data-fit={compatible ? 'yes' : 'no'} disabled={!compatible || selected} aria-pressed={selected} onClick={() => availableVehicle ? game.onMoveStagedRocket(availableVehicle.id) : game.onPurchaseRocket(model.id)}>
                <span className={styles.rocketKeyBody}>
                  <span className={styles.rocketKeyHead}>
                    <strong>{model.name}</strong>
                    <span className={styles.rocketKeyAction}>{selected ? 'Selected' : !compatible ? 'Does not fit' : availableVehicle ? 'Choose stored rocket' : `Build · ${formatCurrency(price, { compact: true })}`}</span>
                  </span>
                  <span className={styles.rocketKeyPurpose}>{model.purpose}</span>
                  {roleNote && <span className={styles.rocketKeyRole} data-role={role?.kind}>{roleNote}</span>}
                </span>
              </button>
            })}
            {!staged && rocketChoices.some(choice => choice.compatible && !choice.availableVehicle) && <p className={styles.hold} data-testid="rocket-build-hint">Only rockets that fit this job can be built here. To build a custom rocket from scratch, use the Workshop.</p>}
          </section>}
          {interior && staged && rocketName && <details className={styles.interior}><summary>View inside {rocketName}</summary><img src={interior} alt={`${rocketName} interior cutaway`} /></details>}
          {blockedReason && !launched && <p className={styles.hold} role="status">{blockedReason}</p>}
          </div>
          <div className={styles.actions}>
            {blockedReason?.startsWith('Scan this location') && <button type="button" className={`ln-btn ln-btn--ghost ${styles.secondary}`} onClick={() => { requestMissionBoardSite('free', scanTarget); game.go('missions') }}>Scan location</button>}
            <button type="button" className={`ln-btn ln-btn--primary ${styles.launch}`} data-testid="review-launch" disabled={actionDisabled} onClick={action}>{actionLabel}</button>
          </div>
        </section>
      </div>
    </main>
  )
}
