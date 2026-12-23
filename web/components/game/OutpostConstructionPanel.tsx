'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Target } from '@/lib/data'
import type { MissionZone } from '@/lib/data/mission-zone'
import type { Player } from '@/lib/game-types'
import type { Catalog } from '@/lib/catalog'
import { CONSTRUCTION_PARTS_REQUIREMENTS, constructionShipments, type MissionPlan } from '@/lib/mission-planner'
import { marketplaceOrder } from '@/lib/marketplace'
import { formatCurrency } from '@/lib/format'
import { pbLandnam } from '@/lib/pb-landnam'
import { outpostConstruction } from '@/lib/takeon/moonConstruction'
import { GuestSolarFieldSync } from '@/lib/takeon/GuestSolarFieldSync'
import { SolarFieldSync, solarFieldId } from '@/lib/takeon/SolarFieldSync'
import panelStyles from './missions/LocationPanel.module.css'
import PlayerOutpostField from './screens/PlayerOutpostField'
import OutpostCargoLoader from './OutpostCargoLoader'

const materials = { aluminium: 'Aluminium', silicon: 'Silicon', nickel: 'Nickel' } as const
type Mineral = keyof typeof materials

export function OutpostConstructionPanel({ target, zone, guest, owner, receipts, stash, canAct, player, catalog, onSavePlan, onAccept, onPlan }: {
  target: Target; zone: MissionZone; guest: boolean; owner?: string | null; receipts: Player['deliveryReceipts']; stash?: Player['stash']
  canAct: boolean; player?: Player; catalog?: Catalog; onSavePlan?: (plan: MissionPlan) => void; onAccept?: (id: string, destinationId?: string) => void; onPlan?: () => void
}) {
  const [site, setSite] = useState<{ adapter: GuestSolarFieldSync | SolarFieldSync; stock: ReturnType<typeof outpostConstruction> }>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [building, setBuilding] = useState(false)
  const [cargoOpen, setCargoOpen] = useState(false)
  const openLoader = player && catalog && onSavePlan && onAccept ? () => setCargoOpen(true) : onPlan
  const id = solarFieldId(target.id, zone)
  const delivered = constructionShipments({ deliveryReceipts: receipts }, target.id, zone)
  const minerals = Object.keys(materials) as Mineral[]
  const shipmentReady = minerals.every(m => (delivered[m] ?? 0) >= CONSTRUCTION_PARTS_REQUIREMENTS[m])
  const marketplaceEstimate = minerals.reduce((sum, m) => sum + marketplaceOrder(m, Math.max(0, CONSTRUCTION_PARTS_REQUIREMENTS[m] - (delivered[m] ?? 0)), stash).fee, 0)
  useEffect(() => {
    let active = true
    setError('')
    setSite(undefined)
    async function load() {
      if (!guest && (!owner || pbLandnam.authStore.record?.id !== owner)) throw new Error('Reconnect to check site stock.')
      const adapter = guest ? new GuestSolarFieldSync() : new SolarFieldSync()
      const stock = outpostConstruction(await adapter.loadMission(id), zone)
      if (active) setSite({ adapter, stock })
    }
    void load().catch(e => { if (active) setError(e instanceof Error ? e.message : 'Could not read site stock.') })
    return () => { active = false }
  }, [id, zone, guest, owner, attempt])
  if (cargoOpen && player && catalog && onSavePlan && onAccept) return createPortal(<OutpostCargoLoader target={target} zone={zone} player={player} catalog={catalog}
    onClose={() => setCargoOpen(false)} onSavePlan={onSavePlan} onAccept={onAccept} />, document.body)
  if (!site) return <section id="location-outpost-site" tabIndex={-1} className={panelStyles.subpanel} aria-label="Outpost construction stock" data-testid="moon-construction-stock">
    <h3>Outpost site · {zone}</h3>
    <p role="status">{error || 'Checking site stock…'} {error && <button type="button" className="ln-btn ln-btn--secondary" onClick={() => setAttempt(n => n + 1)}>Retry</button>}</p>
    {canAct && openLoader && !shipmentReady && <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-parts" onClick={openLoader}>Load the outpost rocket</button>}
  </section>
  const { stock } = site
  const ready = shipmentReady && minerals.every(m => stock.shortages[m] === 0)
  if (building) return createPortal(<PlayerOutpostField target={target} siteId={id} adapter={site.adapter} localOnly={guest} requireDeliveredParts
    partsDelivered={shipmentReady} fromDestination onBack={() => { setBuilding(false); setSite(undefined); setAttempt(n => n + 1) }} />, document.body)
  return <section id="location-outpost-site" tabIndex={-1} className={panelStyles.subpanel} aria-label="Outpost construction stock" data-testid="moon-construction-stock">
    <h3>Outpost site · {zone}</h3>
    {stock.habitat ? <p>Habitat built.</p> : stock.frame ? <><p>{stock.hasPower ? 'Habitat powered.' : 'Power needed.'}</p>
      {!stock.hasPower && <div className={panelStyles.stockRow}>{stock.power.map(p => <span key={p.resource} className={panelStyles.stockChip} data-ok={p.available >= p.required}>{p.resource} {p.available}/{p.required}</span>)}</div>}</> : <>
      <div className={panelStyles.stockRow}>{minerals.map(m => {
        const have = delivered[m] ?? 0, need = CONSTRUCTION_PARTS_REQUIREMENTS[m]
        return <span key={m} className={panelStyles.stockChip} data-mineral={m} data-ok={have >= need}>{materials[m]} {have}/{need}</span>
      })}</div>
      <div className={panelStyles.priceRow} data-testid="outpost-marketplace-note">
        <span className={panelStyles.priceIcon} aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><path d="M12 8v8M9 10h6M9 14h6" /></svg></span>
        <span className={panelStyles.priceCopy}><span className={panelStyles.priceLabel}>Marketplace fee</span><small className={panelStyles.priceMeta}>Paid at launch</small></span>
        <strong className={panelStyles.priceValue}>{formatCurrency(marketplaceEstimate, { compact: true })}</strong>
      </div>
    </>}
    {canAct && (stock.habitat || stock.frame || ready
      ? <button type="button" className="ln-btn ln-btn--primary" onClick={() => setBuilding(true)}>Open site construction</button>
      : openLoader && <button type="button" className="ln-btn ln-btn--primary" data-testid="location-next-parts" onClick={openLoader}>Load the outpost rocket</button>)}
  </section>
}
