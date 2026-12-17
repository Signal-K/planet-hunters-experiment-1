'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Target } from '@/lib/data'
import type { MissionZone } from '@/lib/data/mission-zone'
import type { Player } from '@/lib/game-types'
import { CONSTRUCTION_PARTS_REQUIREMENTS, constructionShipments } from '@/lib/mission-planner'
import { pbLandnam } from '@/lib/pb-landnam'
import { outpostConstruction } from '@/lib/takeon/moonConstruction'
import { GuestSolarFieldSync } from '@/lib/takeon/GuestSolarFieldSync'
import { SolarFieldSync, solarFieldId } from '@/lib/takeon/SolarFieldSync'
import styles from './MissionBoard.module.css'
import PlayerOutpostField from './screens/PlayerOutpostField'

const materials = { aluminium: 'Aluminium', silicon: 'Silicon', nickel: 'Nickel' } as const
type Mineral = keyof typeof materials

export function OutpostConstructionPanel({ target, zone, guest, owner, receipts, canAct, onPlan }: {
  target: Target; zone: MissionZone; guest: boolean; owner?: string | null; receipts: Player['deliveryReceipts']
  canAct: boolean; onPlan?: () => void
}) {
  const [site, setSite] = useState<{ adapter: GuestSolarFieldSync | SolarFieldSync; stock: ReturnType<typeof outpostConstruction> }>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [building, setBuilding] = useState(false)
  const id = solarFieldId(target.id, zone)
  const delivered = constructionShipments({ deliveryReceipts: receipts }, target.id, zone)
  const minerals = Object.keys(materials) as Mineral[]
  const shipmentReady = minerals.every(m => (delivered[m] ?? 0) >= CONSTRUCTION_PARTS_REQUIREMENTS[m])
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
  if (!site) return <section className={styles.locationProgression} aria-label="Outpost construction stock" data-testid="moon-construction-stock">
    <h3>{target.name} · {zone} construction site</h3>
    <p role="status">{error || `Checking ${target.name} site stock…`} {error && <button type="button" onClick={() => setAttempt(n => n + 1)}>Retry</button>}</p>
    {canAct && onPlan && !shipmentReady && <button type="button" data-testid="location-next-parts" onClick={onPlan}>Plan construction-parts delivery</button>}
  </section>
  const { stock } = site
  const ready = shipmentReady && minerals.every(m => stock.shortages[m] === 0)
  if (building) return createPortal(<PlayerOutpostField target={target} siteId={id} adapter={site.adapter} localOnly={guest} requireDeliveredParts
    partsDelivered={shipmentReady} fromDestination onBack={() => { setBuilding(false); setSite(undefined); setAttempt(n => n + 1) }} />, document.body)
  return <section className={styles.locationProgression} aria-label="Outpost construction stock" data-testid="moon-construction-stock">
    <h3>{target.name} · {zone} construction site</h3>
    {stock.habitat ? <p>Habitat built at this site.</p> : stock.frame ? <><p>Foundation placed. {stock.hasPower ? 'Site power installed.' : 'Solar array materials needed to power the habitat.'}</p>
      {!stock.hasPower && <ul>{stock.power.map(p => <li key={p.resource}>{p.resource} · {p.available}/{p.required} · {p.short} more needed</li>)}</ul>}</> : <>
      <p>Construction shipments</p>
      <ul>{minerals.map(m => <li key={m}>{materials[m]} · {delivered[m] ?? 0}/{CONSTRUCTION_PARTS_REQUIREMENTS[m]} delivered · {Math.max(0, CONSTRUCTION_PARTS_REQUIREMENTS[m] - (delivered[m] ?? 0))} more needed</li>)}</ul>
      <p>Habitat foundation · stock / recipe</p>
      <ul>
        <li>Iron plate · {stock.plates}/{stock.cost['iron-plate']} · {stock.shortages.aluminium} more aluminium needed</li>
        <li>Glass · {stock.glass}/{stock.cost.glass} · {stock.silica} silica on site · {stock.silicaPerGlass} silica makes 1 glass · {stock.shortages.silicon} more silicon needed</li>
        <li>Titanium · {stock.titanium}/{stock.cost.titanium} · {stock.shortages.nickel} more nickel needed</li>
      </ul>
    </>}
    {canAct && (stock.habitat || stock.frame || ready
      ? <button type="button" onClick={() => setBuilding(true)}>{stock.habitat ? 'Open built habitat' : stock.frame ? 'Continue construction' : 'Open site construction'}</button>
      : onPlan && <button type="button" data-testid="location-next-parts" onClick={onPlan}>Plan construction-parts delivery</button>)}
  </section>
}
