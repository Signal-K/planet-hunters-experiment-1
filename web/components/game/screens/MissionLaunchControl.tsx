'use client'

import { useEffect, useRef } from 'react'
import { BASE_SCENE_ASSET_MANIFEST, drawBaseScene } from '@takeon/base-scene'
import { ASSET_ROOT } from '@/lib/scene/base-site'
import { ROCKET_ASSETS } from '@/lib/rocket-assets'
import { locationScanned } from '@/lib/systems/SurveyScanSystem'
import { requestMissionBoardSite } from '@/lib/mission-board-nav'
import type { useGame } from '@/game-context'
import { isOwnProgramMission, SELF_DIRECTED_MINING_MISSION_ID } from '@/lib/data'
import { formatCurrency } from '@/lib/format'
import { isSandboxEconomicsRoute, SANDBOX_PRICING_PROFILES } from '@/lib/sandboxMissionEconomics'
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
  const sandboxEconomics = game.sandboxEconomics
    && isSandboxEconomicsRoute(game.sandboxEconomics.profileId)
    && game.sandboxEconomics.contractCredit === mission.payout.francs
    ? game.sandboxEconomics
    : null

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
          {sandboxEconomics && <p className={styles.hold} data-testid="sandbox-economics-quote">
            Local sandbox · {SANDBOX_PRICING_PROFILES[sandboxEconomics.profileId].label} · launch charge {formatCurrency(sandboxEconomics.launchCharge)} · full client delivery credit {formatCurrency(sandboxEconomics.contractCredit)}. Charge is deducted when you launch.
          </p>}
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
