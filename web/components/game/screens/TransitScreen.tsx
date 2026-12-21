'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FlightEvent, FlightSnapshot } from '@takeon/flight-engine'
import type { Target } from '@/lib/data'
import type { InstalledCustomizerPartsByKind } from '@/lib/data'
import TakeOnFlight, { type TakeOnFlightHandle } from '@/components/takeon/TakeOnFlight'
import ActionConfirmBar from '@/components/game/ActionConfirmBar'
import { MiningDPad, MiningFireButton } from '@/components/game/screens/MiningControls'
import { DEFAULT_LIVERY, flightCraftLook, flightDestinationLook, seedFromText, type RocketLivery as FlightLivery } from '@/lib/flight/looks'
import { LIVERY_COLORS, sanitizeLivery, type RocketLivery } from '@/lib/launchpad/workshop'
import { boostersSeparated, type AssembledVehicle } from '@/lib/launchpad/vehicle'
import styles from './FlightScene.module.css'
import TransitScene2D from './TransitScene2D'

const FAKE_PROGRESS_START = 12
// An un-timed hop is still a flight the player steers: long enough to nudge, collect a ring and fire the boost.
const FAKE_PROGRESS_DURATION_MS = 18_000
const DELIVERY_FAKE_PROGRESS_DURATION_MS = 18_000
/** How long the rocket is shown settling into orbit before the trip hands over. Arrive skips it. */
const ORBIT_HOLD_MS = 2400
const INSERTION_WINDOW_MS = 8000
/** How long the flight states its goal before clearing (the mining rule: once, in the middle, then gone). */
const GOAL_MS = 5000

interface Props {
  target: Target
  arrivalAt?: number | null
  transitStartedAt?: number | null
  returnNote?: string
  returning?: boolean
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
  /** The assembled hull and fitted job this flight carries. */
  vehicle?: AssembledVehicle | null
}

/**
 * The physical flight between Earth and a target (not TESS transit photometry).
 *
 * SSL-848: the scene is Takeon's 3D flight view. The rocket keeps its course; the player nudges it through blue
 * rings to charge Boost and around rocks, and a Boost shortens the trip. The persisted departure and arrival times
 * still decide when the trip ends: the flight scene is told where the clock is, never the other way round.
 */
export default function TransitScreen({
  target,
  arrivalAt,
  transitStartedAt,
  returning = false,
  requiresOrbitInsertion = false,
  returnNote,
  onBoost,
  onArrive,
  onBack,
  onAbandon,
  isDelivery = false,
  parts,
  livery,
  agencyAccent,
  vehicle,
}: Props) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [paint, setPaint] = useState<FlightLivery>(DEFAULT_LIVERY)
  useEffect(() => {
    if (!rootRef.current) return
    const saved = sanitizeLivery(livery)
    const style = getComputedStyle(rootRef.current)
    const color = (id: keyof typeof LIVERY_COLORS, fallback: string) => style.getPropertyValue(LIVERY_COLORS[id].slice(4, -1)).trim() || fallback
    setPaint({ hull: color(saved.hull, DEFAULT_LIVERY.hull), trim: agencyAccent ?? color(saved.trim, DEFAULT_LIVERY.trim) })
  }, [livery?.hull, livery?.trim, agencyAccent])
  const isTimed = typeof arrivalAt === 'number'
  const fakeDurationMs = isDelivery ? DELIVERY_FAKE_PROGRESS_DURATION_MS : FAKE_PROGRESS_DURATION_MS
  const [now, setNow] = useState(() => Date.now())
  const [fakeStartedAt, setFakeStartedAt] = useState(0)
  const [fakeProgress, setFakeProgress] = useState(FAKE_PROGRESS_START)
  const [boostMs, setBoostMs] = useState(0)
  const [boostExtra, setBoostExtra] = useState(0)
  const [snapshot, setSnapshot] = useState<FlightSnapshot | null>(null)
  const [goalShown, setGoalShown] = useState(true)
  const [insertionWindowOpen, setInsertionWindowOpen] = useState(false)
  const [insertionMissed, setInsertionMissed] = useState(false)
  const [insertionAttempt, setInsertionAttempt] = useState(0)
  const [confirmingAbandon, setConfirmingAbandon] = useState(false)
  const flightRef = useRef<TakeOnFlightHandle | null>(null)
  const onArriveRef = useRef(onArrive)
  onArriveRef.current = onArrive

  useEffect(() => {
    const currentTime = Date.now()
    setNow(currentTime)
    setFakeStartedAt(transitStartedAt ?? currentTime)
    setBoostMs(0)
    setBoostExtra(0)
  }, [transitStartedAt])

  const arrivalHandledRef = useRef(false)
  const arriveOnce = useCallback(() => {
    if (arrivalHandledRef.current) return
    arrivalHandledRef.current = true
    onArriveRef.current()
  }, [])

  const onArrivalAction = useCallback(() => {
    if (!requiresOrbitInsertion) {
      arriveOnce()
      return
    }
    if (!insertionWindowOpen) {
      setInsertionWindowOpen(true)
      setInsertionMissed(false)
      setInsertionAttempt(attempt => attempt + 1)
      return
    }
    arriveOnce()
  }, [arriveOnce, insertionWindowOpen, requiresOrbitInsertion])

  useEffect(() => {
    if (!isTimed) return
    const id = window.setInterval(() => setNow(Date.now()), 200)
    const onVisible = () => { if (!document.hidden) setNow(Date.now()) }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [isTimed])

  useEffect(() => {
    if (isTimed || fakeStartedAt === 0) return
    const tick = () => {
      const elapsed = Date.now() - fakeStartedAt
      setFakeProgress(Math.min(100, FAKE_PROGRESS_START + (elapsed / fakeDurationMs) * (100 - FAKE_PROGRESS_START)))
    }
    tick()
    const id = window.setInterval(tick, 100)
    const onVisible = () => { if (!document.hidden) tick() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [isTimed, fakeStartedAt, fakeDurationMs])

  useEffect(() => {
    const id = window.setTimeout(() => setGoalShown(false), GOAL_MS)
    return () => window.clearTimeout(id)
  }, [])

  const liveNow = (now > 0 ? now : Date.now()) + boostMs
  const stableTransitStartedAt = isTimed
    ? (transitStartedAt ?? (arrivalAt ? arrivalAt - 1 : liveNow))
    : fakeStartedAt
  const totalMs = isTimed && arrivalAt ? Math.max(1, arrivalAt - stableTransitStartedAt) : 1
  const arrived = isTimed ? liveNow >= arrivalAt! : fakeProgress + boostExtra >= 100
  const exact = isTimed
    ? (arrived ? 100 : Math.min(100, Math.max(0, ((liveNow - stableTransitStartedAt) / totalMs) * 100)))
    : Math.min(100, fakeProgress + boostExtra)
  const progress = Math.round(exact)

  useEffect(() => {
    if (!arrived || requiresOrbitInsertion) return
    const timer = window.setTimeout(arriveOnce, ORBIT_HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [arrived, arriveOnce, requiresOrbitInsertion])

  useEffect(() => {
    if (!arrived || !requiresOrbitInsertion || !insertionWindowOpen) return
    const timer = window.setTimeout(() => {
      if (arrivalHandledRef.current) return
      setInsertionWindowOpen(false)
      setInsertionMissed(true)
    }, INSERTION_WINDOW_MS)
    return () => window.clearTimeout(timer)
  }, [arrived, requiresOrbitInsertion, insertionWindowOpen, insertionAttempt])

  // A boost charge spent in the scene (button, Space) is worth the same trip time a Boost press always was.
  const onFlightEvent = useCallback((event: FlightEvent) => {
    if (event.kind !== 'boost') return
    if (isTimed && arrivalAt) {
      if (onBoost) {
        onBoost()
        return
      }
      setBoostMs(spent => {
        const remain = Math.max(0, arrivalAt - (Date.now() + spent))
        return spent + Math.max(2500, remain * 0.22)
      })
      return
    }
    setBoostExtra(extra => extra + 14)
  }, [isTimed, arrivalAt, onBoost])

  const config = useMemo(() => ({
    seed: seedFromText(`${target.id}:${returning ? 'home' : 'out'}:${transitStartedAt ?? 0}`),
    hostPaced: true,
    agility: 3,
    debris: 0.38,
    pickups: 0.45,
    // Two rings charge one Boost; the flight carries no samples.
    samples: 0,
    boostGain: 0.5,
    boostCharges: 1,
  }), [target.id, returning, transitStartedAt])
  const destination = useMemo(() => flightDestinationLook(target, returning), [target, returning])
  const craft = useMemo(() => flightCraftLook(parts, paint), [parts, paint])

  const steer = useRef({ x: 0, y: 0 })
  const nudge = (axis: 'x' | 'y', value: number) => {
    steer.current[axis] = value
    flightRef.current?.steer(steer.current.x, steer.current.y)
  }

  const remainingMs = isTimed && arrivalAt ? Math.max(0, arrivalAt - liveNow) : null
  const remainingLabel = remainingMs == null ? null
    : remainingMs >= 3_600_000 ? `${Math.floor(remainingMs / 3_600_000)}h ${Math.round((remainingMs % 3_600_000) / 60_000)}m left`
    : remainingMs >= 60_000 ? `${Math.floor(remainingMs / 60_000)}m ${Math.round((remainingMs % 60_000) / 1000)}s left`
    : `${Math.ceil(remainingMs / 1000)}s left`

  const boosts = snapshot?.boosts ?? 1
  const charge = Math.min(1, boosts + (snapshot?.boostCharge ?? 0))
  const inCruise = snapshot?.phase === 'cruise'
  // A return leg always shows the surviving upper stage; the boosters were spent on the way out.
  const separated = boostersSeparated({ stage: vehicle?.stage, returning, progress: exact / 100 })

  return (
    <div ref={rootRef} className={styles.screen} data-screen="transit" data-testid="transit-screen" data-phase={snapshot?.phase ?? 'departure'} data-stage={separated ? 'upper' : 'stack'} aria-label="Flight">
      <TransitScene2D target={target} progress={exact / 100} livery={paint} boosting={!!snapshot?.boosting} separated={separated} rocketId={vehicle?.rocketId} flightState={() => flightRef.current?.state() ?? null} />
      {/* Takeon's flight engine still owns steering and travel timing. Its legacy canvas is kept offscreen as the
          simulation host; the destination and hazards are rendered by TransitScene2D. */}
      <div className={styles.simulationHost} aria-hidden="true">
        <TakeOnFlight
          ref={flightRef}
          className={styles.simulationCanvas}
          testId="transit-flight-engine"
          config={config}
          destination={destination}
          craft={craft}
          livery={paint}
          progress={exact / 100}
          onEvent={onFlightEvent}
          onSnapshot={setSnapshot}
        />
      </div>

      <div className={styles.top}>
        <button type="button" className={`ln-btn ln-btn--ghost ${styles.exit}`} data-testid="transit-base-btn" onClick={onBack}>View Base</button>
        {onAbandon && <button type="button" className={`ln-btn ln-btn--danger ${styles.exit}`} data-testid="transit-abort-btn" onClick={() => setConfirmingAbandon(true)}>Abort mission</button>}
        <div className={styles.route}>
          <span className={styles.routeName} data-testid="transit-destination">{returning ? 'Returning to Earth' : target.type === 'event-field' ? `${target.name} · near Earth` : `To ${target.name}`}</span>
          <div
            className={styles.progress}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-label="Flight progress"
            data-testid="transit-progress"
          >
            <span style={{ width: `${progress}%` }} />
          </div>
          <span className={styles.routeEta}>{arrived ? requiresOrbitInsertion ? insertionWindowOpen ? 'Insertion window open' : insertionMissed ? 'Insertion window missed' : 'Insertion ready' : target.type === 'event-field' && !returning ? 'Meteor stream reached' : 'In orbit' : remainingLabel ?? `${progress}%`}</span>
        </div>
      </div>

      {returning && <p className={styles.arrivalNote}>{returnNote ?? 'Next: land on Earth and settle cargo.'} Flight continues while you view Base.</p>}

      {goalShown && !arrived && (
        <p className={styles.goal} data-testid="transit-goal" role="status">Fly through the blue rings to charge Boost. Steer around rocks.</p>
      )}

      {!arrived && (
        <MiningDPad
          onAltitude={dir => nudge('y', dir === 0 ? 0 : -dir)}
          onSpeed={dir => nudge('x', dir)}
          labels={{ up: 'Nudge up', down: 'Nudge down', left: 'Nudge left', right: 'Nudge right' }}
        />
      )}

      {arrived ? (
        <>
          {requiresOrbitInsertion && <p className={styles.goal} role="status" data-testid="orbit-insertion-status">{insertionMissed ? 'Insertion window missed. Reacquire the window to try again.' : insertionWindowOpen ? 'Insertion window open · confirm orbital insertion now.' : 'Insertion ready · align the probe before the window closes.'}</p>}
          <button type="button" className={`ln-btn ln-btn--primary ${styles.arrive}`} data-testid="transit-boost-btn" data-arrived="true" onClick={onArrivalAction}>{requiresOrbitInsertion ? insertionWindowOpen ? 'Insert into orbit' : insertionMissed ? 'Retry insertion' : 'Open insertion window' : 'Arrive'}</button>
        </>
      ) : (
        <MiningFireButton
          testId="transit-boost-btn"
          meter
          label="Boost"
          charges={charge}
          max={1}
          charging={boosts < 1 && inCruise}
          firing={!!snapshot?.boosting}
          ready={boosts >= 1 && !snapshot?.boosting}
          countText={boosts >= 1 ? `×${boosts}` : `${Math.round((snapshot?.boostCharge ?? 0) * 100)}%`}
          ariaLabel={boosts >= 1 ? `Boost, ${boosts} ready` : 'Boost, charging. Fly through blue rings.'}
          onPress={() => flightRef.current?.boost()}
          onRelease={() => {}}
          onKeyFire={() => flightRef.current?.boost()}
        />
      )}

      {confirmingAbandon && onAbandon && <ActionConfirmBar eyebrow="Flight in transit" title="Abort mission" description="Stop this flight and return to Base? Unclaimed cargo and payout are lost." confirmLabel="Abort mission" onConfirm={() => { setConfirmingAbandon(false); onAbandon() }} onDismiss={() => setConfirmingAbandon(false)} />}
    </div>
  )
}
