'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Target } from '@/lib/data'
import type { InstalledCustomizerPartsByKind } from '@/lib/data'
import type { RocketLivery } from '@/lib/launchpad/workshop'
import type { AssembledVehicle } from '@/lib/launchpad/vehicle'
import { boostersSeparated } from '@/lib/launchpad/vehicle'
import ActionConfirmBar from '@/components/game/ActionConfirmBar'
import TransitScene2D from './TransitScene2D'
import styles from './FlightScene.module.css'

const FALLBACK_TRIP_MS = 18_000
const ARRIVAL_HOLD_MS = 2400
const INSERTION_WINDOW_MS = 8000

interface Props {
  target: Target
  arrivalAt?: number | null
  transitStartedAt?: number | null
  returnNote?: string
  returning?: boolean
  returnOriginName?: string
  requiresOrbitInsertion?: boolean
  onArrive: () => void
  onBack: () => void
  onPrev?: () => void
  onNext?: () => void
  onHub?: () => void
  onAbandon?: () => void
  onBoost?: () => void
  isDelivery?: boolean
  francs?: number
  parts?: InstalledCustomizerPartsByKind | null
  agencyAccent?: string
  livery?: RocketLivery
  fragmentCount?: number
  vehicle?: AssembledVehicle | null
}

/** Travel is a clock-driven scene. Persisted departure/arrival times still own
 * the trip; this view only renders the actual run vehicle and route progress. */
export default function TransitScreen({ target, arrivalAt, transitStartedAt, returning = false, returnOriginName, requiresOrbitInsertion = false, returnNote, onArrive, onBack, onAbandon, vehicle }: Props) {
  const timed = typeof arrivalAt === 'number'
  const [now, setNow] = useState(() => Date.now())
  const [fallbackStartedAt, setFallbackStartedAt] = useState(0)
  const [insertionOpen, setInsertionOpen] = useState(false)
  const [insertionMissed, setInsertionMissed] = useState(false)
  const [confirmingAbandon, setConfirmingAbandon] = useState(false)
  const onArriveRef = useRef(onArrive)
  const handled = useRef(false)
  onArriveRef.current = onArrive

  useEffect(() => {
    const start = transitStartedAt ?? Date.now()
    setFallbackStartedAt(start)
    setNow(Date.now())
    setInsertionOpen(false)
    setInsertionMissed(false)
    handled.current = false
  }, [transitStartedAt])

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 200)
    const visible = () => { if (!document.hidden) setNow(Date.now()) }
    document.addEventListener('visibilitychange', visible)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', visible) }
  }, [])

  const elapsed = Math.max(0, now - (fallbackStartedAt || transitStartedAt || now))
  const progress = timed && arrivalAt
    ? Math.min(1, Math.max(0, (now - (transitStartedAt ?? arrivalAt - FALLBACK_TRIP_MS)) / Math.max(1, arrivalAt - (transitStartedAt ?? arrivalAt - FALLBACK_TRIP_MS))))
    : Math.min(1, elapsed / FALLBACK_TRIP_MS)
  const arrived = timed ? now >= (arrivalAt ?? Infinity) : progress >= 1
  const arriveOnce = useCallback(() => {
    if (handled.current) return
    handled.current = true
    onArriveRef.current()
  }, [])

  useEffect(() => {
    if (!arrived || requiresOrbitInsertion) return
    const id = window.setTimeout(arriveOnce, ARRIVAL_HOLD_MS)
    return () => window.clearTimeout(id)
  }, [arrived, arriveOnce, requiresOrbitInsertion])

  useEffect(() => {
    if (!arrived || !requiresOrbitInsertion || !insertionOpen) return
    const id = window.setTimeout(() => {
      if (!handled.current) { setInsertionOpen(false); setInsertionMissed(true) }
    }, INSERTION_WINDOW_MS)
    return () => window.clearTimeout(id)
  }, [arrived, insertionOpen, requiresOrbitInsertion])

  const insertionAction = () => {
    if (!insertionOpen) { setInsertionOpen(true); setInsertionMissed(false); return }
    arriveOnce()
  }
  const remaining = timed && arrivalAt ? Math.max(0, arrivalAt - now) : Math.max(0, FALLBACK_TRIP_MS - elapsed)
  const eta = arrived
    ? requiresOrbitInsertion ? insertionOpen ? 'Insertion window open' : insertionMissed ? 'Window missed' : 'Insertion ready' : 'Arrived'
    : remaining >= 60_000 ? `${Math.floor(remaining / 60_000)}m left` : `${Math.ceil(remaining / 1000)}s left`
  const separated = boostersSeparated({ stage: vehicle?.stage, returning, progress })

  return <div className={styles.screen} data-screen="transit" data-testid="transit-screen" data-phase={arrived ? 'arrival' : 'flight'} data-stage={separated ? 'upper' : 'stack'} aria-label="Flight">
    <TransitScene2D target={target} progress={progress} rocketId={vehicle?.rocketId} separated={separated} returning={returning} originName={returnOriginName} />
    <div className={styles.top}>
      <button type="button" className={`ln-btn ln-btn--ghost ${styles.exit}`} data-testid="transit-base-btn" onClick={onBack}>View Base</button>
      {onAbandon && <button type="button" className={`ln-btn ln-btn--danger ${styles.exit}`} data-testid="transit-abort-btn" onClick={() => setConfirmingAbandon(true)}>Abort mission</button>}
      <div className={styles.route}>
        <span className={styles.routeName} data-testid="transit-destination">{returning ? 'Returning to Earth' : target.type === 'event-field' ? `${target.name} · near Earth` : `To ${target.name}`}</span>
        <div className={styles.progress} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Flight progress" data-testid="transit-progress"><span style={{ width: `${progress * 100}%` }} /></div>
        <span className={styles.routeEta}>{eta}</span>
      </div>
    </div>
    {returning && <p className={styles.arrivalNote}>{returnNote ?? 'Next: review the mission debrief on Earth.'} Flight continues while you view Base.</p>}
    {arrived && requiresOrbitInsertion && <>
      <p className={styles.goal} role="status" data-testid="orbit-insertion-status">{insertionMissed ? 'Insertion window missed. Reacquire the window to try again.' : insertionOpen ? 'Insertion window open · confirm orbital insertion now.' : 'Insertion ready · confirm orbital insertion.'}</p>
      <button type="button" className={`ln-btn ln-btn--primary ${styles.arrive}`} data-testid="transit-boost-btn" data-arrived="true" onClick={insertionAction}>{insertionOpen ? 'Insert into orbit' : insertionMissed ? 'Retry insertion' : 'Open insertion window'}</button>
    </>}
    {confirmingAbandon && onAbandon && <ActionConfirmBar eyebrow="Flight in transit" title="Abort mission" description="Stop this flight and return to Base? Unclaimed cargo and payout are lost." confirmLabel="Abort mission" onConfirm={() => { setConfirmingAbandon(false); onAbandon() }} onDismiss={() => setConfirmingAbandon(false)} />}
  </div>
}
