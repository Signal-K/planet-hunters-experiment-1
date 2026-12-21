'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import type { FlightBodyLook, FlightEvent, FlightSnapshot } from '@takeon/flight-engine'
import TakeOnFlight, { type TakeOnFlightHandle } from '@/components/takeon/TakeOnFlight'
import { MiningDPad } from '@/components/game/screens/MiningControls'
import { DEFAULT_LIVERY, flightCraftLook, seedFromText } from '@/lib/flight/looks'
import styles from './FlightScene.module.css'

const LOOKS: Record<'asteroid' | 'comet', (seed: number) => FlightBodyLook> = {
  asteroid: seed => ({ kind: 'asteroid', seed, colors: ['#2c2926', '#59534b', '#8a8174', '#b9af9f'], craters: 0.75, lumpiness: 0.22 }),
  comet: seed => ({ kind: 'ice', seed, colors: ['#293c4a', '#647d8c', '#b1cbd5', '#edf6fa'], atmosphere: '#8ecae6', craters: 0.5, caps: 0.2 }),
}

/**
 * The timed trip of a Send: a Takeon flight the player steers around debris, collecting samples on the way. The
 * server owns the clock (`sentAt`..`finish`); the flight only shows where that clock is. Steering never changes the
 * arrival time. Samples picked up add to the payout (capped, and the server re-applies the cap).
 */
export default function AnomalyFlight({ kind, anomalyId, sentAt, finish, now, samples, sampleMax, onSample, onBack, accent }: {
  accent?: string; kind: 'asteroid' | 'comet'; anomalyId: string; sentAt: number; finish: number; now: number; samples: number; sampleMax: number; onSample: () => void; onBack: () => void
}) {
  const flightRef = useRef<TakeOnFlightHandle | null>(null)
  const [snapshot, setSnapshot] = useState<FlightSnapshot | null>(null)
  const steer = useRef({ x: 0, y: 0 })
  const nudge = (axis: 'x' | 'y', value: number) => {
    steer.current[axis] = value
    flightRef.current?.steer(steer.current.x, steer.current.y)
  }
  const exact = Math.min(1, Math.max(0, (now - sentAt) / Math.max(1, finish - sentAt)))
  const config = useMemo(() => ({
    seed: seedFromText(`${anomalyId}:out`), hostPaced: true, debris: 0.34, pickups: 0.5, samples: 1, boostGain: 0, boostCharges: 0,
  }), [anomalyId])
  const destination = useMemo(() => LOOKS[kind](seedFromText(anomalyId)), [kind, anomalyId])
  const livery = useMemo(() => ({ ...DEFAULT_LIVERY, trim: accent ?? DEFAULT_LIVERY.trim }), [accent])
  const craft = useMemo(() => flightCraftLook(null, livery), [livery])
  const onEvent = useCallback((event: FlightEvent) => { if (event.kind === 'sample') onSample() }, [onSample])
  const remainingMs = Math.max(0, finish - now)
  const eta = remainingMs >= 60_000 ? `${Math.floor(remainingMs / 60_000)}m ${Math.round((remainingMs % 60_000) / 1000)}s left` : `${Math.ceil(remainingMs / 1000)}s left`
  return (
    <div className={styles.screen} data-screen="timed-mining-flight" data-testid="anomaly-flight" data-phase={snapshot?.phase ?? 'departure'} aria-label="Flight to target">
      <TakeOnFlight ref={flightRef} className={styles.canvas} testId="anomaly-flight-canvas" config={config} destination={destination} craft={craft} livery={livery} progress={exact} onEvent={onEvent} onSnapshot={setSnapshot} />
      <div className={styles.top}>
        <button type="button" className={`ln-btn ln-btn--ghost ${styles.exit}`} onClick={onBack}>← Map</button>
        <div className={styles.route}>
          <span className={styles.routeName}>{kind === 'comet' ? 'To the comet' : 'To the asteroid'} · samples {samples}/{sampleMax}</span>
          <div className={styles.progress} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(exact * 100)} aria-label="Flight progress"><span style={{ width: `${exact * 100}%` }} /></div>
          <span className={styles.routeEta}>{eta}</span>
        </div>
      </div>
      <MiningDPad onAltitude={dir => nudge('y', dir === 0 ? 0 : -dir)} onSpeed={dir => nudge('x', dir)} labels={{ up: 'Nudge up', down: 'Nudge down', left: 'Nudge left', right: 'Nudge right' }} />
    </div>
  )
}
