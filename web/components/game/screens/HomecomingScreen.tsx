'use client'

// Back home, allocate the returned haul after the rocket lands.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { MineralMeta, Mission } from '@/lib/data'
import type { Player } from '@/lib/game-types'
import { formatCurrency } from '@/lib/format'
import HubScreen from './HubScreen'
import {
  clientDemand, clientPayout, contractFulfilled, defaultHomeSplit, leftBehind, releaseUnit, shiftUnit,
  siloRoomFor, splitTotals, homeMineralPrice, type HomeDestination, type HomeSplit,
} from '@/lib/systems/HomeDeliverySystem'
import styles from './HomecomingScreen.module.css'

interface Props {
  player: Player
  mission: Mission
  cargo: Record<string, number>
  minerals: Record<string, MineralMeta>
  clientName?: string
  onConfirm: (split: HomeSplit) => void
  onLanded: () => void
  rocketImageSrc: string
  /** Skip the touchdown (fixtures, reduced motion). */
  landed?: boolean
}

const CHOICES: { key: HomeDestination; label: string; hint: string }[] = [
  { key: 'client', label: 'Deliver to client', hint: 'Fulfils the contract' },
  { key: 'silo', label: 'Store in silo', hint: 'Surface storage' },
  { key: 'market', label: 'Sell', hint: 'Open market' },
]

export default function HomecomingScreen({ player, mission, cargo, minerals, clientName, onConfirm, onLanded, rocketImageSrc, landed = false }: Props) {
  const [down, setDown] = useState(landed)
  useEffect(() => {
    if (down) return
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const id = window.setTimeout(() => setDown(true), reduced ? 0 : TOUCHDOWN_MS)
    return () => window.clearTimeout(id)
  }, [down])

  const hasCargo = !player.cargoSettledOffworld && Object.values(cargo).some(units => units > 0)
  const landedCallback = useRef(onLanded)
  landedCallback.current = onLanded
  useEffect(() => { if (down && !hasCargo) landedCallback.current() }, [down, hasCargo])

  const demand = useMemo(() => clientDemand(mission, cargo), [mission, cargo])
  const silo = useMemo(() => siloRoomFor(player, cargo), [player, cargo])
  const [split, setSplit] = useState<HomeSplit>(() => {
    const initial = defaultHomeSplit(cargo, demand, silo.free)
    for (const id of Object.keys(initial)) {
      if (homeMineralPrice(id, player) > 0) initial[id].market = leftBehind(initial, cargo, id)
    }
    return initial
  })
  const totals = splitTotals(split)
  const payout = clientPayout(mission, split, demand, player.missionsDone)
  const fulfilled = contractFulfilled(split, demand)
  const hasClient = Object.keys(demand).length > 0
  const leftUnits = Object.keys(cargo).reduce((n, id) => n + leftBehind(split, cargo, id), 0)
  const shortBy = Object.entries(demand).reduce((n, [id, want]) => n + Math.max(0, want - (split[id]?.client ?? 0)), 0)

  const settlementStarted = useRef(false)
  const settle = () => {
    if (settlementStarted.current || leftUnits > 0) return
    settlementStarted.current = true
    onConfirm(split)
  }
  const marketPayout = Object.entries(split).reduce((total, [id, row]) => total + (row.market ?? 0) * homeMineralPrice(id, player), 0)
  const available = (key: HomeDestination) => key === 'client' ? hasClient : key === 'silo' ? silo.capacity > 0 : true

  return (
    <div className={styles.root} data-testid="homecoming-screen" data-landed={down ? 'true' : 'false'}>
      <HubScreen player={player} homecoming homecomingRocketImage={rocketImageSrc} padLanding={!down} onFocusBuilding={() => {}} onOpenScene={() => {}} />
      {!down && <p className={styles.settleNote} role="status" data-testid="recovery-status">Returning to the launchpad</p>}
      {down && hasCargo && (
        <div className={styles.scrim}>
          <section className={styles.sheet} aria-label="Deliver cargo" data-testid="delivery-sheet">
            <header className={styles.head}>
              <div>
                <h2 className={styles.title}>Cargo home</h2>
                <p className={styles.sub}>{mission.title}{clientName ? ` · ${clientName}` : ''}</p>
              </div>
              <div className={styles.meters}>
                <span className={styles.meter} data-testid="silo-capacity">
                  Silo {`${Math.min(silo.capacity, silo.used + totals.silo)}/${silo.capacity}`}
                  <i style={{ width: `${Math.min(100, ((silo.used + totals.silo) / Math.max(1, silo.capacity)) * 100)}%` }} />
                </span>
              </div>
            </header>

            <div className={styles.cards}>
              {Object.entries(split).map(([id, row]) => {
                const meta = minerals[id]
                return (
                  <article key={id} className={styles.card} data-testid={`cargo-card-${id}`}>
                    <div className={styles.cardHead}>
                      <span className={styles.swatch} style={{ background: meta?.color ?? '#c8ccd2' }} />
                      <strong>{meta?.name ?? id}</strong>
                      <span className={styles.units}>{cargo[id]} {cargo[id] === 1 ? 'unit' : 'units'}</span>
                    </div>
                    <div className={styles.choices}>
                      {CHOICES.filter(choice => available(choice.key) && (choice.key !== 'client' || (demand[id] ?? 0) > 0) && (choice.key !== 'market' || homeMineralPrice(id, player) > 0)).map(choice => {
                        const on = available(choice.key) && (choice.key !== 'client' || (demand[id] ?? 0) > 0)
                        const note = choice.key === 'client' ? `Needs ${demand[id]}` : choice.key === 'silo' ? `${silo.free - totals.silo} free` : `${formatCurrency(homeMineralPrice(id, player))} each`
                        const canAdd = on && !(choice.key === 'client' && row.client >= (demand[id] ?? 0))
                          && !(choice.key === 'silo' && totals.silo >= silo.free)
                          && (leftBehind(split, cargo, id) > 0 || CHOICES.some(other => other.key !== choice.key && (row[other.key] ?? 0) > 0))
                        const canRemove = on && (row[choice.key] ?? 0) > 0
                        return (
                          <div key={choice.key} className={styles.choice} data-kind={choice.key} data-disabled={on ? undefined : 'true'}>
                            <span className={styles.choiceLabel}>{choice.key === 'client' ? 'Client' : choice.key === 'silo' ? 'Silo' : 'Sell'}</span>
                            <span className={styles.choiceNote}>{note}</span>
                            <div className={styles.stepper}>
                              <button type="button" className="ln-btn ln-btn--secondary ln-btn--icon" aria-label={`Fewer ${meta?.name ?? id} to ${choice.label}`} disabled={!canRemove}
                                onClick={() => setSplit(s => releaseUnit(s, id, choice.key))}>−</button>
                              <output data-testid={`split-${id}-${choice.key}`}>{row[choice.key] ?? 0}</output>
                              <button type="button" className="ln-btn ln-btn--secondary ln-btn--icon" aria-label={`More ${meta?.name ?? id} to ${choice.label}`} disabled={!canAdd}
                                onClick={() => setSplit(s => shiftUnit(s, cargo, id, choice.key, demand, silo.free))}>+</button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </article>
                )
              })}
            </div>

            <footer className={styles.foot}>
              <dl className={styles.summary}>
                {hasClient && <div><dt>Client</dt><dd data-testid="summary-client">{fulfilled ? formatCurrency(payout) : `Short ${shortBy}`}</dd></div>}
                <div><dt>Silo</dt><dd>{totals.silo} {totals.silo === 1 ? 'unit' : 'units'}</dd></div>
                {totals.market > 0 && <div><dt>Sell</dt><dd>{formatCurrency(marketPayout)}</dd></div>}
                {leftUnits > 0 && <div><dt>Choose a destination</dt><dd data-testid="summary-left">{leftUnits} {leftUnits === 1 ? 'unit' : 'units'}</dd></div>}
              </dl>
              <button type="button" className={`ln-btn ln-btn--primary ${styles.confirm}`} data-testid="delivery-confirm" onClick={settle} disabled={leftUnits > 0}>
                Settle cargo
              </button>
            </footer>
          </section>
        </div>
      )}

    </div>
  )
}

const TOUCHDOWN_MS = 6200
