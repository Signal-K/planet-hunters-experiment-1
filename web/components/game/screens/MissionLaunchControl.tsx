'use client'

import { useEffect, useRef } from 'react'
import { BASE_SCENE_ASSET_MANIFEST, drawBaseScene } from '@takeon/base-scene'
import { ASSET_ROOT } from '@/lib/scene/base-site'
import { ROCKET_ASSETS } from '@/lib/rocket-assets'
import { locationScanned } from '@/lib/systems/SurveyScanSystem'
import { requestMissionBoardSite } from '@/lib/mission-board-nav'
import type { useGame } from '@/game-context'
import { isOwnProgramMission, SELF_DIRECTED_MINING_MISSION_ID, ROCKET_MODELS } from '@/lib/data'
import { agencyTier } from '@/lib/agency/construction-translation'
import { asLoadout } from '@/lib/launchpad/rocketBuilder'
import { landerPartId, stagedLoadout, vehicleReadiness } from '@/lib/launchpad/vehicle'
import { rocketConfigForModel, rocketPadLevel } from '@/lib/data/rockets'
import { rocketPrice } from '@/lib/rockets'
import { formatCurrency } from '@/lib/format'
import { missionReviewRows } from '@/components/game/missions/mission-instance'
import styles from './MissionLaunchControl.module.css'

type Game = ReturnType<typeof useGame>

/** Mission briefing set at the player's launch site. */
export default function MissionLaunchControl({ game, blockedReason, launched, primaryAction, primaryLabel, primaryDisabled = false, rocketName, rocketImage }: {
  game: Game
  blockedReason: string | null
  launched: boolean
  primaryAction: () => void
  primaryLabel: string
  primaryDisabled?: boolean
  rocketImage: string
  rocketName: string
}) {
  const { mission, target, player } = game
  const staged = player.stagedRockets?.some(vehicle => vehicle.id === player.selectedStagedRocketId && vehicle.location === 'launchpad') ?? false
  const rocketChoices = ROCKET_MODELS.filter(model => !model.locked && model.missionsRequired <= player.missionsDone && rocketPadLevel(model) <= agencyTier(player, 'launch')).map(model => {
    const alreadyBuilt = player.stagedRockets?.find(vehicle => vehicle.id === player.selectedStagedRocketId && vehicle.rocketId === model.id)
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
    return { model, availableVehicle, compatible, price, selected: model.id === (player.stagedRockets?.find(vehicle => vehicle.id === player.selectedStagedRocketId)?.rocketId) }
  })
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    const assets = Object.fromEntries(Object.entries(BASE_SCENE_ASSET_MANIFEST).map(([key, path]) => {
      const image = new Image()
      image.src = `${ASSET_ROOT}${path}`
      return [key, image]
    })) as Record<string, HTMLImageElement>
    const rocket = new Image()
    rocket.src = rocketImage
    const draw = () => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const kinds: Record<string, string> = { launchpad: 'launchpad', hangar: 'workshop', 'control-station': 'control', 'surface-silo': 'storage' }
      const owned = new Set(player.placed ?? [])
      if (owned.has('launchpad')) owned.add('control-station')
      const facilities = Object.entries(kinds).filter(([id]) => owned.has(id)).map(([id, type]) => ({ id, type }))
      const layout = drawBaseScene(ctx, rect.width, rect.height, { facilities, seed: 12612, dpr, assets, rocketOnPad: false })
      const pad = layout.find(item => item.id === 'launchpad')
      if (staged && pad && rocket.complete && rocket.naturalWidth) {
        const width = pad.width * .30, height = pad.height * .91
        ctx.save()
        // drawBaseScene works in CSS pixels; reset the DPR transform so the rocket lands on the pad at every scale.
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.translate(pad.x + pad.width * .5, pad.y + pad.height * .515)
        ctx.rotate(Math.PI / 2)
        ctx.drawImage(rocket, -height / 2, -width / 2, height, width)
        ctx.restore()
      }
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw)
    observer?.observe(canvas)
    void Promise.all([...Object.values(assets), rocket].map(image => image.decode?.().catch(() => undefined))).then(() => { if (!cancelled) draw() })
    return () => { cancelled = true; observer?.disconnect() }
  }, [player.placed, staged, rocketImage])
  if (!mission || !target) return null
  const reviewRows = missionReviewRows(mission, { targetId: target.id, deliveryTargetId: game.deliveryTargetId, rocket: game.rocket }, game.catalog)
  // Older saved/catalog missions can still carry the former internal name.
  const title = mission.id === SELF_DIRECTED_MINING_MISSION_ID || mission.title === 'Self-Directed Mining Run' ? 'Mining trip' : mission.title
  const interior = Object.values(ROCKET_ASSETS).find(asset => asset.exterior === rocketImage)?.blueprint
  const scanTarget = !locationScanned(player, target.id) ? target.id : mission.deliveryTargetId ?? target.id

  return (
    <main className={styles.scene} data-testid="mission-launch-control" data-kind={isOwnProgramMission(mission) ? 'agency' : 'client'}>
      <canvas ref={canvasRef} className={styles.landscape} aria-hidden="true" />
      <div className={styles.shade} aria-hidden="true" />
      <header className={styles.header}>
        <button type="button" onClick={() => game.go('missions')}>← Map</button>
        <p>{blockedReason ? 'Not ready yet' : 'Ready to launch'}</p>
      </header>
      <div className={styles.layout}>
        <div className={styles.siteLabel}><span>Launch site</span><strong>{rocketName}</strong><span>{staged ? 'On the pad' : 'Preparing vehicle'}</span></div>
        <section className={styles.mission} aria-label="Mission briefing">
          <p className={styles.kicker}>Your trip</p>
          <h1>{title}</h1>
          <p className={styles.destination}>Going to <strong>{target.name}</strong></p>
          <dl>
            {reviewRows.filter(row => row.label.toLowerCase() !== 'destination' && !(row.label.toLowerCase() === 'cargo' && (mission.id === SELF_DIRECTED_MINING_MISSION_ID || mission.customPlan?.work === 'mine'))).map((row, index) => <div key={`${row.label}-${index}`}><dt>{row.label.toLowerCase() === 'operation' ? 'Job' : row.label}</dt><dd>{row.value === 'Mine materials' ? 'Mine' : row.value}</dd></div>)}
          </dl>
          {rocketChoices.length > 0 && <section className={styles.rocketChoices} aria-label="Choose launch rocket">
            <strong>Choose your rocket</strong>
            {rocketChoices.map(({ model, availableVehicle, compatible, price, selected }) => <button key={model.id} type="button" disabled={!compatible || selected} aria-pressed={selected} onClick={() => availableVehicle ? game.onMoveStagedRocket(availableVehicle.id) : game.onPurchaseRocket(model.id)}>
              {model.name} · {selected ? 'Selected' : !compatible ? 'Does not fit' : availableVehicle ? 'Choose stored rocket' : `Build · ${formatCurrency(price, { compact: true })}`}
            </button>)}
          </section>}
          {interior && <details className={styles.interior}><summary>View inside {rocketName}</summary><img src={interior} alt={`${rocketName} interior cutaway`} /></details>}
          {blockedReason && !launched && <p className={styles.hold} role="status">{blockedReason}</p>}
          <div className={styles.actions}>
            {blockedReason?.startsWith('Scan this location') && <button type="button" className={styles.secondary} onClick={() => { requestMissionBoardSite('free', scanTarget); game.go('missions') }}>SCAN LOCATION</button>}
            <button type="button" className={styles.launch} data-testid="review-launch" disabled={primaryDisabled} onClick={primaryAction}>{primaryLabel}</button>
          </div>
        </section>
      </div>
    </main>
  )
}
