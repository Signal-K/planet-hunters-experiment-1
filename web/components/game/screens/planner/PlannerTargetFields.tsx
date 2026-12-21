'use client'

import type { Catalog } from '@/lib/catalog'
import type { PlannedWork, MissionPlan } from '@/lib/mission-planner'
import { MISSION_ZONES, type MissionZone } from '@/lib/data/mission-zone'
import { supportsSolarField } from '@/lib/takeon/solarField'
import styles from '../MissionPlannerScreen.module.css'

type Target = Catalog['targets'][number]

export function PlannerTargetFields({
  construction, destinationLabel, zone, work, targetId, sourceWorld, targets, onChange,
}: {
  construction: boolean
  destinationLabel: string
  zone?: MissionZone
  work: PlannedWork
  targetId: string
  sourceWorld?: { id: string; name: string }
  targets: Target[]
  onChange: (patch: Partial<MissionPlan>) => void
}) {
  if (construction) return <p><strong>Construction parts for {destinationLabel} · {zone} landing site</strong></p>
  return <>
    <fieldset>
      <legend>Work</legend>
      <div className={styles.work}>
        {(['mine', 'deliver'] as PlannedWork[]).map(item => <button key={item} className="ln-btn ln-btn--secondary" data-testid={`planner-work-${item}`} aria-pressed={work === item} onClick={() => onChange({ work: item, amount: 3 })}>{item}</button>)}
      </div>
    </fieldset>
    <label>Destination
      <select aria-label="Destination" data-testid="planner-destination" value={targetId} onChange={event => onChange({ targetId: event.target.value })}>
        {sourceWorld && !targets.some(target => target.id === sourceWorld.id) && <option value={sourceWorld.id} disabled>{sourceWorld.name} · requirements not met</option>}
        {targets.map(target => <option key={target.id} value={target.id}>{target.name} · orbit {target.orbit}</option>)}
      </select>
    </label>
    {process.env.NEXT_PUBLIC_TAKEON_SOLAR_PREVIEW === '1' && supportsSolarField(targetId) && <label>Landing site
      <select aria-label="Landing site" data-testid="planner-zone" value={zone ?? ''} onChange={event => onChange({ zone: event.target.value ? event.target.value as MissionZone : undefined })}>
        <option value="">Standard site</option>
        {MISSION_ZONES.map(site => <option key={site} value={site}>{({ prime: 'Prime meridian · 0°', east: 'East · 90°', opposite: 'Far side · 180°', west: 'West · 90°' })[site]}</option>)}
      </select>
    </label>}
  </>
}
