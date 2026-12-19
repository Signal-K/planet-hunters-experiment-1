'use client'

import dynamic from 'next/dynamic'
import type { Catalog } from '@/lib/catalog'
import type { Player } from '@/lib/game-types'
import type { MissionPlan } from '@/lib/mission-planner'
import panelStyles from './LocationPanel.module.css'

const MissionPlannerScreen = dynamic(() => import('@/components/game/screens/MissionPlannerScreen'))

/** The flight planner embedded in the location panel. */
export function LocationPlanner({
  player, catalog, construction, initialPlan, initialTargetId, planTarget, onBack, onSave, onReview, onScan,
}: {
  player: Player
  catalog: Catalog
  construction: boolean
  initialPlan?: MissionPlan
  initialTargetId: string
  planTarget?: string
  onBack: () => void
  onSave: (plan: MissionPlan) => void
  onReview: (id: string) => void
  onScan: (id: string) => void
}) {
  return <div className={panelStyles.planner} data-testid="mission-planner-open" data-plan-target={planTarget}>
    <MissionPlannerScreen
      embedded
      construction={construction}
      player={player}
      catalog={catalog}
      initialPlan={initialPlan}
      initialTargetId={initialTargetId}
      onBack={onBack}
      onSave={onSave}
      onReview={onReview}
      onScan={onScan}
    />
  </div>
}
