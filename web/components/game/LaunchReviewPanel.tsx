'use client'

import { locationScanned } from '@/lib/systems/SurveyScanSystem'
import { requestMissionBoardSite } from '@/lib/mission-board-nav'
import type { useGame } from '@/game-context'
import { isOwnProgramMission } from '@/lib/data'
import { missionReviewRows } from '@/components/game/missions/mission-instance'
import styles from './LaunchReviewPanel.module.css'

type Game = ReturnType<typeof useGame>

/**
 * Launch review for the map-first loop. There is one rocket, so there is nothing to choose: the review states the
 * place, the work, the cargo and the rocket, then launches. Back returns to the solar-system map to choose another place.
 */
export default function LaunchReviewPanel({ game, blockedReason, launched, primaryAction, primaryLabel, primaryDisabled = false }: {
  game: Game
  blockedReason: string | null
  launched: boolean
  primaryAction: () => void
  primaryLabel: string
  primaryDisabled?: boolean
}) {
  const { mission, target, player } = game
  if (!mission || !target) return null

  const reviewRows = missionReviewRows(mission, { targetId: target.id, deliveryTargetId: game.deliveryTargetId, rocket: game.rocket }, game.catalog)
  const scanTarget = !locationScanned(player, target.id) ? target.id : mission.deliveryTargetId ?? target.id
  const kind = isOwnProgramMission(mission) ? 'Agency mission' : 'Client mission'

  return (
    <div className={styles.host} data-testid="launch-review">
      <section className={styles.card} data-kind={isOwnProgramMission(mission) ? 'agency' : 'client'}>
        <p className={styles.kind}>{kind}</p>
        <h2>{mission.title}</h2>
        <dl data-count={reviewRows.length} data-testid="mission-review-fields">
          {reviewRows.map((row, index) => <div key={`${row.label}-${index}`} data-testid={`mission-review-field-${index}`}>
            <dt>{row.label}</dt><dd>{row.value}</dd>
          </div>)}
        </dl>
        {blockedReason && !launched && <p className={styles.hold} data-testid="review-hold" role="status">{blockedReason}.</p>}
        <div className={styles.actions}>
          {blockedReason?.startsWith('Scan this location') && <button type="button" onClick={() => { requestMissionBoardSite('free', scanTarget); game.go('missions') }}>Scan location →</button>}
          <button type="button" className={styles.launch} data-testid="review-launch" disabled={primaryDisabled} onClick={primaryAction}>{primaryLabel}</button>
        </div>
      </section>
    </div>
  )
}
