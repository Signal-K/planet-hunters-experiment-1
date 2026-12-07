'use client'

import { locationScanned } from '@/lib/systems/SurveyScanSystem'
import { requestMissionBoardSite } from '@/lib/mission-board-nav'
import type { useGame } from '@/game-context'
import { isOwnProgramMission } from '@/lib/data'
import { missionReviewRows } from '@/components/game/missions/mission-instance'
import styles from './MissionLaunchControl.module.css'

type Game = ReturnType<typeof useGame>

/** A dedicated mission launch view. It is independent of the Base and map artwork. */
export default function MissionLaunchControl({ game, blockedReason, launched, primaryAction, primaryLabel, primaryDisabled = false, rocketImage, rocketName }: {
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
  if (!mission || !target) return null
  const reviewRows = missionReviewRows(mission, { targetId: target.id, deliveryTargetId: game.deliveryTargetId, rocket: game.rocket }, game.catalog)
  const scanTarget = !locationScanned(player, target.id) ? target.id : mission.deliveryTargetId ?? target.id

  return (
    <main className={styles.scene} data-testid="mission-launch-control" data-kind={isOwnProgramMission(mission) ? 'agency' : 'client'}>
      <header className={styles.header}>
        <button type="button" onClick={() => game.go('missions')}>← MAP</button>
        <p>FLIGHT OPERATIONS <span>·</span> {blockedReason ? 'PREPARATION REQUIRED' : 'READY TO LAUNCH'}</p>
      </header>
      <div className={styles.layout}>
        <section className={styles.vehicle} aria-label="Rocket assigned to this mission">
          <p className={styles.kicker}>VEHICLE / {rocketName}</p>
          <div className={styles.rocketFrame}><img src={rocketImage} alt={rocketName} /></div>
          <p className={styles.vehicleNote}>One vehicle carries this mission from launch through return.</p>
        </section>
        <section className={styles.mission}>
          <p className={styles.kicker}>MISSION BRIEF</p>
          <h1>{mission.title}</h1>
          <p className={styles.destination}>DESTINATION <strong>{target.name}</strong></p>
          <dl>
            {reviewRows.map((row, index) => <div key={`${row.label}-${index}`}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
          </dl>
          {blockedReason && !launched && <p className={styles.hold} role="status">{blockedReason}.</p>}
          <div className={styles.actions}>
            {blockedReason?.startsWith('Scan this location') && <button type="button" className={styles.secondary} onClick={() => { requestMissionBoardSite('free', scanTarget); game.go('missions') }}>SCAN LOCATION</button>}
            <button type="button" className={styles.launch} data-testid="review-launch" disabled={primaryDisabled} onClick={primaryAction}>{primaryLabel}</button>
          </div>
        </section>
      </div>
      <footer><span>ROUTE LOCKED</span><span>{target.name} ORBIT</span></footer>
    </main>
  )
}
