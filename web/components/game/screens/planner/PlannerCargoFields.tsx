'use client'

import type { Catalog } from '@/lib/catalog'
import type { MissionPlan, PlannedWork } from '@/lib/mission-planner'
import { marketplaceOrder } from '@/lib/marketplace'
import { formatCurrency } from '@/lib/format'
import styles from '../MissionPlannerScreen.module.css'

export function PlannerCargoFields({
  work, mineral, minerals, stash, construction, canLoadRover, loadRover, amount, requiredAmount, catalog, onChange,
}: {
  work: PlannedWork
  mineral: string
  minerals: string[]
  stash?: Record<string, number>
  construction: boolean
  canLoadRover: boolean
  loadRover?: boolean
  amount: number
  requiredAmount?: number
  catalog: Catalog
  onChange: (patch: Partial<MissionPlan>) => void
}) {
  const order = work === 'deliver' && mineral ? marketplaceOrder(mineral, amount, stash) : null
  return <>
    <label>{work === 'deliver' ? 'Ore for delivery' : 'Ore to mine'}
      <select aria-label="Mineral" value={mineral} onChange={event => onChange({ mineral: event.target.value })}>
        {minerals.length
          ? minerals.map(id => <option key={id} value={id}>{catalog.minerals[id].name}{work === 'deliver' ? ` · ${stash?.[id] ?? 0} in Surface Silo` : ''}</option>)
          : <option value="">{construction ? 'No construction materials needed' : 'No ore available'}</option>}
      </select>
    </label>
    {order && order.missing > 0 && <p className={styles.amountHint} data-testid="planner-marketplace-fee">
      Marketplace order: {order.missing} {catalog.minerals[mineral]?.name ?? mineral} · {formatCurrency(order.fee, { compact: true })} charged at launch{order.fromSilo > 0 ? ` (${order.fromSilo} from your Surface Silo)` : ''}.
    </p>}
    {work === 'mine' && canLoadRover && <label className={styles.roverLoad}>
      <input aria-label="Load a surface rover payload" type="checkbox" checked={!!loadRover} onChange={event => onChange({ loadRover: event.target.checked })} /> Load a surface rover payload
    </label>}
    {work !== 'mine' && <label>Pieces
      <div className={styles.amount}>
        <button className="ln-btn ln-btn--secondary ln-btn--icon" aria-label="Decrease amount" onClick={() => onChange({ amount: Math.max(1, amount - 1) })}>−</button>
        <input aria-label="Amount" type="number" min="1" max={requiredAmount ?? 999} step="1" value={amount} onChange={event => onChange({ amount: Number(event.target.value) })} />
        <button className="ln-btn ln-btn--secondary ln-btn--icon" aria-label="Increase amount" disabled={requiredAmount !== undefined && amount >= requiredAmount} onClick={() => onChange({ amount: amount + 1 })}>+</button>
      </div>
      {requiredAmount !== undefined && requiredAmount > 0 && <span className={styles.amountHint} data-testid="planner-required-amount">Needs {requiredAmount} {catalog.minerals[mineral]?.name ?? mineral}</span>}
    </label>}
  </>
}
