'use client'

import { useState } from 'react'
import { requestMissionBoardTab } from '@/lib/mission-board-nav'
import type { useGame } from '@/game-context'
import { baseNextFlight, nextMiningContract } from '@/lib/base-next-flight'
import { useMissionRelayModels } from '@/lib/hooks/useMissionRelayModels'
import styles from './HubLayout.module.css'

export default function BaseNextFlight({ game, onService, compact = false }: { game: ReturnType<typeof useGame>; onService: () => void; compact?: boolean }) {
  const [dismissed, setDismissed] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const { cardModels } = useMissionRelayModels({ catalog: game.catalog, player: game.player,
    missionsDone: game.player.missionsDone, freeOperations: game.player.freeOperations, francs: game.player.francs })
  const next = baseNextFlight(game.player, game.mission, game.target, nextMiningContract(cardModels, game.catalog.targets))
  if (dismissed || (compact && !expanded)) return <button type="button" className={styles.nextFlightRestore} aria-expanded="false" onClick={() => { setDismissed(false); setExpanded(true) }}>Next activity</button>
  return <section className={styles.nextFlightPanel} aria-label="Next activity">
    <button type="button" className={styles.nextFlightDismiss} aria-label="Hide next activity" onClick={() => { setExpanded(false); setDismissed(true) }}>×</button>
    {next.prepare && <p className={styles.nextFlightSuggestion}>Suggested flight</p>}
    <button type="button" className={styles.nextFlight} data-testid="base-next-flight" data-coach-id="base-next-flight" onClick={() => {
      if (next.screen === 'hub') return onService()
      if (!next.prepare) { if (next.cta === 'Launch satellite') requestMissionBoardTab('program'); return game.go(next.screen) }
      // Normal acceptance and target selection; purchases and launch remain explicit.
      game.goToMissions()
      game.onPickMission(next.prepare.missionId)
      game.onPickTarget(next.prepare.targetId)
    }}>
      <span className={styles.nextFlightCopy}><strong>{next.title}</strong><span>{next.detail}</span></span>
      <span className={styles.nextFlightCta}>{next.cta} →</span>
    </button>
    {next.prepare && <nav className={styles.nextFlightChoices} aria-label="Choose your own work">
      <button type="button" data-testid="base-choose-flight" onClick={() => game.go('missions')}>Choose another flight</button>
      {game.player.freeOperations && <button type="button" data-testid="base-plan-flight" onClick={() => game.go('mission-planner')}>Plan my own flight</button>}
    </nav>}
  </section>
}
