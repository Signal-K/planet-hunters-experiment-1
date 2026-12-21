'use client'

import type { Catalog } from '@/lib/catalog'
import type { MissionPlan, PlannedWork } from '@/lib/mission-planner'
import { formatCurrency } from '@/lib/format'
import styles from '../MissionPlannerScreen.module.css'

const duration = (ms: number) => ms < 60_000 ? `${Math.ceil(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.ceil(ms % 60_000 / 1000)} s`

type Quote = ReturnType<typeof import('@/lib/mission-planner').planQuote>
type Target = Catalog['targets'][number]

export function PlannerFlightBrief({
  quote, work, amount, mineral, target, targetId, zoneAtTarget, catalog, cache, zone, landsAtSavedZone, onScan,
}: {
  quote: Quote
  work: PlannedWork
  amount: number
  mineral: string
  target?: { name?: string; orbit?: number }
  targetId: string
  zoneAtTarget?: string
  catalog: Catalog
  cache: Record<string, number>
  zone?: MissionPlan['zone']
  landsAtSavedZone: boolean
  onScan?: (id: string) => void
}) {
  const scanIssue = quote.issues.some(issue => issue.startsWith('Scan this location'))
  return <>
    {quote.mission && <details className={styles.readout} data-testid="planner-estimate">
      <summary>Flight requirements and expected return</summary>
      <h2>Flight brief</h2>
      <dl>
        <div><dt>Cargo required</dt><dd>{quote.mission.requires.cargo_min} U</dd></div>
        <div><dt>Range required</dt><dd>Orbit {target?.orbit}</dd></div>
        <div><dt>Laser required</dt><dd>{work === 'mine' ? `T${quote.mission.requires.drill_tier}` : 'None'}</dd></div>
        <div><dt>Outbound flight</dt><dd>{duration(quote.outboundMs)} · boost can shorten it</dd></div>
        <div><dt>Agency rocket</dt><dd>{quote.rocket?.name ?? 'No available rocket fits'}</dd></div>
        {work === 'deliver' && <div><dt>Marketplace order</dt><dd data-testid="planner-marketplace-brief">{quote.marketplaceFee > 0 ? `${quote.marketplaceOrders.map(order => `${order.missing} ${catalog.minerals[order.mineral]?.name ?? order.mineral}`).join(', ')} · ${formatCurrency(quote.marketplaceFee, { compact: true })} at launch` : 'None · all from your Surface Silo'}</dd></div>}
      </dl>
      <p data-testid="planner-return">{work === 'mine' ? `Mine what you find and bring it home to your silo.` : zone && zoneAtTarget === zone ? `${amount} ${catalog.minerals[mineral]?.name ?? 'ore'} ships from Earth to the saved ${zone} site at ${target?.name} for outpost construction.${quote.marketplaceFee > 0 ? ` Missing units are bought from the marketplace for ${formatCurrency(quote.marketplaceFee, { compact: true })} at launch.` : ''}` : `${amount} ${catalog.minerals[mineral]?.name ?? 'ore'} moves from Earth to your forward cache at ${target?.name}. No franc payout.${quote.marketplaceFee > 0 ? ` Missing units are bought from the marketplace for ${formatCurrency(quote.marketplaceFee, { compact: true })} at launch.` : ''} Cache now: ${Object.entries(cache).map(([id, n]) => `${n} ${catalog.minerals[id]?.name ?? id}`).join(', ') || 'empty'}.`}</p>
    </details>}
    {scanIssue && onScan && <button type="button" className="ln-btn ln-btn--secondary" onClick={() => onScan(targetId)}>Scan location →</button>}
  </>
}
