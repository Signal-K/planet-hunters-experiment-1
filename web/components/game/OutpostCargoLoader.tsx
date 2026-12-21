'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Catalog } from '@/lib/catalog'
import type { Target } from '@/lib/data'
import type { MissionZone } from '@/lib/data/mission-zone'
import type { Player } from '@/lib/game-types'
import type { MissionPlan } from '@/lib/mission-planner'
import { CONSTRUCTION_PARTS_REQUIREMENTS } from '@/lib/mission-planner'
import { marketplaceOrder } from '@/lib/marketplace'
import { formatCurrency } from '@/lib/format'
import { ROCKET_MODELS } from '@/lib/data'
import { rocketPadLevel } from '@/lib/data/rockets'
import { agencyTier } from '@/lib/agency/construction-translation'
import { rocketPrice } from '@/lib/rockets'
import { LaunchSiteScene } from './LaunchSiteScene'
import styles from './OutpostCargoLoader.module.css'

const KIT = [
  { id: 'aluminium', name: 'Aluminium frames', short: 'Al', colour: '#8fa6b8' },
  { id: 'silicon', name: 'Silicon panels', short: 'Si', colour: '#d8a34b' },
  { id: 'nickel', name: 'Nickel joints', short: 'Ni', colour: '#7d9b83' },
] as const

type KitMineral = typeof KIT[number]['id']

/** Visual outpost cargo bay: buy each kit part and load it into the rocket hold. */
export default function OutpostCargoLoader({ target, zone, player, catalog, onClose, onSavePlan, onAccept }: {
  target: Target
  zone: MissionZone
  player: Player
  catalog: Catalog
  onClose: () => void
  onSavePlan: (plan: MissionPlan) => void
  onAccept: (id: string, destinationId?: string) => void
}) {
  const [loaded, setLoaded] = useState<Record<KitMineral, boolean>>({ aluminium: false, silicon: false, nickel: false })
  const [pendingPlanId, setPendingPlanId] = useState<string | null>(null)
  const started = useRef(false)
  // The kit needs one hold slot per mineral type and only the target's orbit.
  // Pick the cheapest unlocked hull that fits (the Explorer for a fresh run),
  // not the agency's largest hull, because that price can block the launch.
  const rocket = useMemo(() => {
    const fits = ROCKET_MODELS.filter(model => !model.locked
      && model.missionsRequired <= player.missionsDone
      && rocketPadLevel(model) <= agencyTier(player, 'launch')
      && model.stats.cargo >= KIT.length && model.stats.maxOrbit >= target.orbit)
    return fits.sort((a, b) => rocketPrice(a, player, {}) - rocketPrice(b, player, {}))[0] ?? ROCKET_MODELS[0]
  }, [player, target.orbit])
  const buildPrice = rocketPrice(rocket, player, {})
  const orders = useMemo(() => KIT.map(part => {
    const amount = CONSTRUCTION_PARTS_REQUIREMENTS[part.id] ?? 0
    const order = marketplaceOrder(part.id, amount, player.stash)
    return { ...part, amount, fee: order.fee, fromSilo: order.fromSilo, missing: order.missing }
  }), [player.stash])
  const totalFee = orders.reduce((sum, order) => sum + order.fee, 0)
  const loadedCount = KIT.filter(part => loaded[part.id]).length
  const allLoaded = loadedCount === KIT.length
  const missingFrancs = Math.max(0, buildPrice + totalFee - player.francs)

  useEffect(() => {
    if (!pendingPlanId || started.current) return
    if (!player.missionPlans?.[pendingPlanId]) return
    started.current = true
    onAccept(pendingPlanId, target.id)
  }, [onAccept, pendingPlanId, player.missionPlans, target.id])

  const toggle = (id: KitMineral) => {
    if (pendingPlanId) return
    setLoaded(prev => ({ ...prev, [id]: !prev[id] }))
  }

  const build = () => {
    if (!allLoaded || pendingPlanId || missingFrancs > 0) return
    const plan: MissionPlan = {
      id: `self-plan-outpost-kit-${crypto.randomUUID()}`,
      targetId: target.id,
      work: 'deliver',
      mineral: 'aluminium',
      amount: CONSTRUCTION_PARTS_REQUIREMENTS.aluminium ?? 4,
      createdAt: Date.now(),
      zone,
      outpostKit: true,
    }
    setPendingPlanId(plan.id)
    onSavePlan(plan)
  }

  return <section className={styles.loader} data-testid="outpost-cargo-loader" aria-label={`Load the ${target.name} outpost rocket`}>
    <header className={styles.header}>
      <div>
        <small className={styles.eyebrow}>OUTPOST KIT · {target.name.toUpperCase()} · {zone.toUpperCase()} SITE</small>
        <h2>Load the outpost rocket</h2>
      </div>
      <button type="button" className={`inst-key inst-key--ghost inst-key--compact ${styles.back}`} onClick={onClose} disabled={!!pendingPlanId}>← {target.name} site</button>
    </header>

    <div className={styles.layout}>
      <section className={styles.bay} aria-label="TakeOn launch pad loading bay">
        <LaunchSiteScene player={player} modelId={rocket.id} />
        <div className={styles.bayLabel}>
          <span>TakeOn launch pad</span>
          <strong>{rocket.name}</strong>
        </div>
        <div className={styles.hold} data-testid="rocket-hold" aria-label={`Rocket hold ${loadedCount} of ${KIT.length} loaded`}>
          <div className={styles.holdHead}><strong>Rocket hold</strong><span>{loadedCount}/{KIT.length} kits</span></div>
          <div className={styles.holdSlots}>
            {orders.map(order => <div key={order.id} className={`${styles.slot} ${loaded[order.id] ? styles.slotFilled : ''}`} data-filled={loaded[order.id] ? 'true' : 'false'}>
              <span className={styles.crate} style={{ background: order.colour }} aria-hidden="true">{order.short}</span>
              <span className={styles.slotCopy}>
                <b>{order.name}</b>
                <small>{loaded[order.id] ? `${order.amount} units secured` : 'Empty bay'}</small>
              </span>
              {loaded[order.id] && <span className={styles.check} aria-label="Loaded">✓</span>}
            </div>)}
          </div>
        </div>
      </section>

      <section className={styles.console} aria-label="Buy and load outpost kits">
        <p className={styles.kicker}>ONE FLIGHT · ONE ROCKET HOLD</p>
        <h1>{target.name} outpost kit</h1>

        <div className={styles.kits}>
          {orders.map(order => {
            const isLoaded = loaded[order.id]
            return <button key={order.id} type="button" className={`${styles.kit} ${isLoaded ? styles.kitLoaded : ''}`} data-testid={`cargo-load-${order.id}`} aria-pressed={isLoaded} disabled={!!pendingPlanId} onClick={() => toggle(order.id)}>
              <span className={styles.crate} style={{ background: order.colour }} aria-hidden="true">{order.short}</span>
              <span className={styles.kitCopy}>
                <b>{order.name} · {order.amount} units</b>
                <small>{order.fromSilo > 0 ? `${order.fromSilo} from your silo` : 'Ordered from marketplace'}{order.missing > 0 ? ` · ${order.missing} marketplace${order.fee > 0 ? ` (${formatCurrency(order.fee, { compact: true })})` : ''}` : ' · no fee'}</small>
              </span>
              <strong className={styles.kitAction}>{isLoaded ? 'In hold ✓' : 'Load →'}</strong>
            </button>
          })}
        </div>

        <div className={`inst-dock ${styles.actionDeck}`}>
          <div className={styles.summary}>
            <span>Cargo marketplace fee</span>
            <strong>{totalFee > 0 ? formatCurrency(totalFee, { compact: true }) : 'None'}</strong>
          </div>

          {missingFrancs > 0 && <p className={styles.error} role="alert">You need {formatCurrency(missingFrancs, { compact: true })} more Francs to build this rocket{totalFee > 0 ? ' and pay the cargo fee' : ''}.</p>}
          {pendingPlanId && missingFrancs <= 0 && <p className={styles.note} role="status">Sending the loaded kit to the {rocket.name} pad…</p>}

          <div className={styles.actions}>
            <button type="button" className={`inst-key inst-key--primary ${styles.primary}`} data-testid="cargo-build-rocket" disabled={!allLoaded || !!pendingPlanId || missingFrancs > 0} onClick={build}>
              <span className="inst-key__lamp" aria-hidden="true" />{pendingPlanId ? 'Opening the pad…' : allLoaded ? `Send loaded kit to the ${rocket.name} pad` : `Load all kits to build · ${loadedCount}/${KIT.length}`}
            </button>
            <button type="button" className={`inst-key inst-key--ghost ${styles.secondary}`} onClick={onClose} disabled={!!pendingPlanId}><span className="inst-key__lamp" aria-hidden="true" />Back to site</button>
          </div>
        </div>
      </section>
    </div>
  </section>
}
