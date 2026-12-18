'use client'

import type { Catalog } from '@/lib/catalog'
import { GalaxyMap } from '@/components/game/MissionBoard'
import styles from '../MissionPlannerScreen.module.css'

type Target = Catalog['targets'][number]
type MapView = 'system' | 'inner' | 'outer' | 'belt' | 'moons'

export function PlannerChart({
  mapOpen, onMapOpenChange, mapTargets, view, moonParentId, onOpenMoons, onView, selectedId, targets, onPickTarget, target,
}: {
  mapOpen: boolean
  onMapOpenChange: (open: boolean) => void
  mapTargets: Target[]
  view: MapView
  moonParentId: string | null
  onOpenMoons: (id: string) => void
  onView: (view: MapView) => void
  selectedId: string
  targets: Target[]
  onPickTarget: (id: string) => void
  target?: { name: string; orbit: number; type: string }
}) {
  return <details className={styles.chart} open={mapOpen} onToggle={event => onMapOpenChange(event.currentTarget.open)}>
    <summary>Destination map</summary>
    <div className={styles.mapViewport}>
      <GalaxyMap
        targets={mapTargets}
        mode="pick"
        view={view}
        moonParentId={moonParentId}
        onOpenMoons={onOpenMoons}
        onView={onView}
        selectedId={selectedId}
        candidates={targets.map(body => body.id)}
        onPick={id => { if (targets.some(body => body.id === id)) onPickTarget(id) }}
      />
      <div className={styles.mapLabel}>
        <strong>{target?.name ?? 'Choose a destination'}</strong>
        <span>{target ? `Orbit ${target.orbit} · ${target.type}` : 'Only reachable bodies are offered'}</span>
      </div>
    </div>
  </details>
}
