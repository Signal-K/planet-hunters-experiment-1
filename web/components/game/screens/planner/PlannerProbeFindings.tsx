'use client'

import type { Catalog } from '@/lib/catalog'
import type { miningIntelligence } from '@/lib/probes/mining-intelligence'
import styles from '../MissionPlannerScreen.module.css'

type Intelligence = ReturnType<typeof miningIntelligence>

export function PlannerProbeFindings({ intelligence, catalog, targetName }: {
  intelligence: Intelligence
  catalog: Catalog
  targetName?: string
}) {
  return <details className={styles.intelligence} data-testid="planner-probe-findings">
    <summary>Probe findings</summary>
    <h2>Probe findings</h2>
    {intelligence.sectors.length ? <>
      <p>{intelligence.sectors.length}/{intelligence.totalSectors} sectors on file · {intelligence.personalSectors} downloaded by you · {intelligence.sharedSectors} shared by the community. Coverage counts overlapping sectors once.</p>
      <ul>{intelligence.findings.map(row => <li key={row.mineral}><strong>{catalog.minerals[row.mineral]?.name ?? row.mineral}</strong> · about {row.tonnes.toLocaleString('en-GB')} t across {row.sectors} sector{row.sectors === 1 ? '' : 's'}</li>)}</ul>
      {!intelligence.findings.length && <p>No mineral deposits found in these sectors.</p>}
      <p>Survey estimates describe deposits, not the pieces your rocket can carry. Use these findings to decide where to mine.</p>
    </> : <p>No probe readings on file for {targetName}. The body's known composition guides the deposits; you can still plan a flight. Scan the location to chart it.</p>}
  </details>
}
