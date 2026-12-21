'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { MineralMeta, Target } from '@/lib/data'
import { cargoUnits } from '@/lib/data/minerals'
import { paletteForTarget } from '@/lib/mining/laserPalette'
import { holdHasRoom } from '@/lib/orionids/night-catches'
import MiningCanvas from './MiningCanvas'
import { MiningDPad, MiningFireButton } from './MiningControls'
import styles from './MiningTrip.module.css'

/** An open-ended mining trip: collect the local deposits until the hold or laser runs out. */
export default function MiningTrip({ target, minerals, rocketImageSrc, capacity, laserTier, initialCargo, initialCharges, onPersist, onBack, onComplete }: {
  target: Target; minerals: Record<string, MineralMeta>; rocketImageSrc: string; capacity: number; laserTier: number
  initialCargo?: Record<string, number>; initialCharges?: number
  onPersist: (cargo: Record<string, number>, charges: number) => void
  onBack: (cargo: Record<string, number>, charges: number) => void
  onComplete: (cargo: Record<string, number>) => void
}) {
  const maxCharges = 80
  const [cargo, setCargo] = useState(initialCargo ?? {})
  const [charges, setCharges] = useState(() => Math.min(maxCharges, initialCharges ?? maxCharges))
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [charging, setCharging] = useState(false)
  const [firing, setFiring] = useState(false)
  const [menu, setMenu] = useState(false)
  const cargoRef = useRef(cargo); cargoRef.current = cargo
  const chargesRef = useRef(charges); chargesRef.current = charges
  const callbacks = useRef({ onPersist, onBack, onComplete }); callbacks.current = { onPersist, onBack, onComplete }
  const ended = useRef(false)
  const fireRef = useRef<(() => void) | null>(null)
  const scrollRef = useRef<((dx: number) => void) | null>(null)
  const steerRef = useRef<((dir: number) => void) | null>(null)
  const altitudeRef = useRef<((dir: number) => void) | null>(null)
  const chargingRef = useRef<((value: boolean) => void) | null>(null)
  chargingRef.current = setCharging
  const chargingValue = useRef(charging); chargingValue.current = charging
  const readyRef = useRef(status); readyRef.current = status
  const interval = useRef<ReturnType<typeof setInterval> | null>(null)
  const mass = Object.entries(cargo).reduce((sum, [id, amount]) => sum + cargoUnits(id) * amount, 0)
  useEffect(() => { callbacks.current.onPersist(cargo, charges) }, [cargo, charges])
  useEffect(() => {
    if (status !== 'ready' || ended.current || (mass < capacity && charges > 0)) return
    ended.current = true
    callbacks.current.onComplete(cargoRef.current)
  }, [status, mass, capacity, charges])
  const fire = useCallback(() => {
    if (ended.current || readyRef.current !== 'ready' || chargesRef.current <= 0 || chargingValue.current) return
    chargesRef.current -= 1
    setCharges(chargesRef.current)
    fireRef.current?.()
  }, [])
  const stopFire = useCallback(() => { if (interval.current) clearInterval(interval.current); interval.current = null; setFiring(false) }, [])
  const startFire = () => { stopFire(); setFiring(true); fire(); interval.current = setInterval(fire, 120) }
  useEffect(() => () => { if (interval.current) clearInterval(interval.current) }, [])
  const startFireRef = useRef(startFire); startFireRef.current = startFire
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat) return
      if (['ArrowUp', 'KeyW'].includes(event.code)) altitudeRef.current?.(-1)
      if (['ArrowDown', 'KeyS'].includes(event.code)) altitudeRef.current?.(1)
      if (['ArrowLeft', 'KeyA'].includes(event.code)) steerRef.current?.(-1)
      if (['ArrowRight', 'KeyD'].includes(event.code)) steerRef.current?.(1)
      if (['Space', 'KeyF'].includes(event.code) && !(event.target instanceof HTMLButtonElement)) { event.preventDefault(); startFireRef.current() }
    }
    const up = (event: KeyboardEvent) => {
      if (['ArrowUp', 'KeyW', 'ArrowDown', 'KeyS'].includes(event.code)) altitudeRef.current?.(0)
      if (['ArrowLeft', 'KeyA', 'ArrowRight', 'KeyD'].includes(event.code)) steerRef.current?.(0)
      if (['Space', 'KeyF'].includes(event.code)) stopFire()
    }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [stopFire])
  const collect = (mineral: string) => {
    if (ended.current || !holdHasRoom(cargoRef.current, capacity, mineral)) return
    const next = { ...cargoRef.current, [mineral]: (cargoRef.current[mineral] ?? 0) + 1 }
    cargoRef.current = next; setCargo(next)
  }
  const returnHome = () => { if (!ended.current) { ended.current = true; callbacks.current.onComplete(cargoRef.current) } }
  return <div className={`game-screen mining-screen theme-blueprint ${styles.screen}`} data-testid="mining-trip">
    <div className="mining-stage"><div className="mining-viewport">
      <MiningCanvas palette={paletteForTarget(target)} landscapeKey={target.id} rocketImageSrc={rocketImageSrc} minerals={target.minerals} mineralMeta={minerals} laserTier={laserTier} onCollect={collect} onReady={() => setStatus('ready')} onFailure={() => setStatus('failed')} fireRef={fireRef} onFireRequest={fire} scrollRef={scrollRef} steerRef={steerRef} altitudeRef={altitudeRef} chargingRef={chargingRef} onBump={() => setCharges(value => Math.max(0, value - 1))} />
      <MiningDPad disabled={status !== 'ready'} onAltitude={dir => altitudeRef.current?.(dir)} onSpeed={dir => steerRef.current?.(dir)} />
      {status !== 'ready' && <p className={styles.status} role="status">{status === 'failed' ? 'Could not load the mining site.' : 'Preparing mining site…'}</p>}
      <MiningFireButton charges={charges} max={maxCharges} charging={charging} firing={firing} disabled={status !== 'ready' || charges <= 0} onPress={startFire} onRelease={stopFire} onKeyFire={fire} />
    </div></div>
    <button type="button" className={`ln-btn ln-btn--secondary ${styles.menuButton}`} onClick={() => setMenu(value => !value)}>Menu</button>
    <button type="button" className={`ln-btn ln-btn--primary ${styles.hold}`} onClick={returnHome}>Hold {mass}/{capacity} · Return home</button>
    {menu && <div className={styles.menu}><strong>{target.name} mining trip</strong><p>Mine any deposit. Your ship returns when its hold is full or its laser runs out.</p><button type="button" className="ln-btn ln-btn--secondary" onClick={() => callbacks.current.onBack(cargoRef.current, chargesRef.current)}>Pause at base</button><button type="button" className="ln-btn ln-btn--primary" onClick={returnHome}>Return home</button><button type="button" className="ln-btn ln-btn--ghost" onClick={() => setMenu(false)}>Keep mining</button></div>}
  </div>
}
