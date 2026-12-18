'use client'

import type { Catalog } from '@/lib/catalog'
import type { MissionPlan } from '@/lib/mission-planner'
import type { Player } from '@/lib/game-types'
import styles from '../MissionPlannerScreen.module.css'

export function PlannerSavedPlans({
  saved, savedId, player, catalog, onSelect,
}: {
  saved: MissionPlan[]
  savedId: string | null
  player: Player
  catalog: Catalog
  onSelect: (id: string) => void
}) {
  return <details>
    <summary>Saved plans</summary>
    <label>Saved plans
      <select
        aria-label="Saved plans"
        value={savedId && player.missionPlans?.[savedId] ? savedId : ''}
        onChange={event => onSelect(event.target.value)}
      >
        <option value="">New plan</option>
        {saved.map(plan => <option key={plan.id} value={plan.id}>{plan.work} · {catalog.targets.find(target => target.id === plan.targetId)?.name ?? plan.targetId} · {plan.amount}</option>)}
      </select>
    </label>
  </details>
}
