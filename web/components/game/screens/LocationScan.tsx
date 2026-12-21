'use client'

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import TakeOnPocket from '@/components/takeon/TakeOnPocket'
import { stableSeed } from '@/lib/data/biomes'
import type { Target } from '@/lib/data'
import type { Player } from '@/lib/game-types'
import { terrainLookForTarget } from '@/lib/takeon/terrainColour'
import {
  scanAimDistance, scanInstrumentLaunched, scanSectorTarget, surveyScanned,
  SCAN_AIM_TOLERANCE_DEGREES, SCAN_READINGS, SCAN_START_AIM,
} from '@/lib/systems/SurveyScanSystem'
import MapPlanet3D from './MapPlanet3D'
import TakeonBodyPlaceholder from './TakeonBodyPlaceholder'
import styles from './LocationScan.module.css'

/** Hold to confirm a survey step; the action completes only while held. */
function HoldButton({ label, holdLabel, onComplete, testId }: {
  label: string; holdLabel: string; onComplete: () => void; testId: string
}) {
  const [progress, setProgress] = useState(0)
  const frame = useRef(0)
  const startedAt = useRef(0)
  const holding = useRef(false)
  const fired = useRef(false)
  const stop = useCallback(() => {
    holding.current = false
    cancelAnimationFrame(frame.current)
    // Reset on release even after a completed hold: if the action was rejected
    // the button must be usable again, and a success unmounts it anyway.
    fired.current = false
    setProgress(0)
  }, [])
  const tick = useCallback(() => {
    if (!holding.current) return
    const next = Math.min(1, (performance.now() - startedAt.current) / 1300)
    setProgress(next)
    if (next >= 1) {
      if (!fired.current) { fired.current = true; onComplete() }
      return
    }
    frame.current = requestAnimationFrame(tick)
  }, [onComplete])
  const start = useCallback(() => {
    if (fired.current || holding.current) return
    startedAt.current = performance.now()
    holding.current = true
    setProgress(0.001)
    frame.current = requestAnimationFrame(tick)
  }, [tick])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  return <button type="button" className={`ln-btn ln-btn--primary ${styles.scanHold}`} data-testid={testId} data-progress={Math.round(progress * 100)}
    style={{ '--hold': progress } as CSSProperties}
    onPointerDown={event => { event.preventDefault(); event.currentTarget.focus(); try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* keyboard and synthetic pointers have no capture */ } start() }}
    onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onBlur={stop}
    onKeyDown={event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); if (!event.repeat) start() } }}
    onKeyUp={event => { if (event.key === ' ' || event.key === 'Enter') stop() }}
    onContextMenu={event => event.preventDefault()}>
    <i aria-hidden="true" />
    <span>{progress > 0 && progress < 1 ? holdLabel : label}</span>
  </button>
}

/** Same sky every time the scan opens. */
const SCAN_STARS = Array.from({ length: 130 }, (_, i) => ({
  x: (i * 37.7 + (i % 5) * 11.3) % 100,
  y: (i * 61.3 + (i % 7) * 5.9) % 100,
  r: i % 13 === 0 ? 0.85 : i % 5 === 0 ? 0.55 : 0.32,
  o: i % 13 === 0 ? 0.95 : i % 5 === 0 ? 0.6 : 0.35,
}))
const SCAN_AIM_STEP = 8
// The aim track maps 0-360 degrees onto this inset span of the stage width.
const SCAN_TRACK_INSET = 0.04
const SCAN_TRACK_SPAN = 0.92
// Beam and uplink endpoints in stage percent, shared with the packet flight.
const SCAN_BEAM = { x1: 19, y1: 30, y2: 64 }
const SCAN_UPLINK = { x1: 26, y1: 22, x2: 88, y2: 13 }

/** The orbital scan: separate the satellite, aim the dish, transmit three readings. */
export default function LocationScan({ target, player, onStart, onAimScan, onCapture, onResolve, onSurveyMissionComplete, onClose, onLaunchSatellite, kind }: {
  kind?: 'asteroid' | 'comet'; target: Target; player: Player; onStart?: (id: string) => void; onAimScan?: (id: string, aim: number) => void; onCapture?: (id: string, aim?: number) => void; onResolve?: () => void; onSurveyMissionComplete?: () => void; onClose: () => void; onLaunchSatellite?: (targetId: string) => void
}) {
  const [ready, setReady] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [renderError, setRenderError] = useState('')
  const resolvedRef = useRef(false)
  const active = player.activeScan?.targetId === target.id
  const readings = active ? Math.min(SCAN_READINGS, Math.max(0, player.activeScan?.readings ?? 0)) : 0
  const sectorTarget = scanSectorTarget(readings)
  // A chart without scan XP is not a scan: the three-reading scan stays open.
  const done = surveyScanned(player, target.id)
  const other = player.activeScan && !active
  const onTerrainError = useCallback(() => {
    setRenderError('Terrain preview unavailable. The orbital scan controls are still available.')
    setReady(true)
  }, [])
  const onTerrainReady = useCallback((value: boolean) => { setReady(value); if (value) setRenderError('') }, [])
  useEffect(() => {
    if (!active || readings < SCAN_READINGS || resolvedRef.current) return
    resolvedRef.current = true
    onResolve?.()
    if (player.activeMission?.id === 'story-planet-scan-satellite-launch' && player.activeMission.target?.id === target.id) onSurveyMissionComplete?.()
  }, [active, readings, onResolve, onSurveyMissionComplete, player.activeMission, target.id])
  useEffect(() => {
    // A refresh after the third reading can leave the location charted while the
    // scan mission is still active. Finish that mission from the persisted state.
    if (!done || resolvedRef.current || player.activeMission?.id !== 'story-planet-scan-satellite-launch' || player.activeMission.target?.id !== target.id) return
    resolvedRef.current = true
    onSurveyMissionComplete?.()
  }, [done, onSurveyMissionComplete, player.activeMission, target.id])
  const [released, setReleased] = useState(false)
  const [aim, setAim] = useState(SCAN_START_AIM)
  const trackRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setReleased(false)
    setFeedback('')
    setAim(active && typeof player.activeScan?.aim === 'number' ? player.activeScan.aim : SCAN_START_AIM)
    // Only when the scan opens or changes body; drag updates stay local.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.id, active])
  const shownAim = ((aim % 360) + 360) % 360
  const aligned = active && !done && scanAimDistance(shownAim, readings) <= SCAN_AIM_TOLERANCE_DEGREES
  // A scan with a saved reading was already separated before it was reloaded.
  const payloadFree = released || readings > 0
  const phase: 'inactive' | 'separate' | 'aim' | 'transmit' | 'done' = !active ? 'inactive' : done ? 'done' : !payloadFree ? 'separate' : aligned ? 'transmit' : 'aim'
  const readingNumber = Math.min(SCAN_READINGS, readings + 1)
  const percent = (degrees: number) => (SCAN_TRACK_INSET + (degrees / 360) * SCAN_TRACK_SPAN) * 100
  const aimPercent = percent(shownAim)
  const sectorPercent = percent(sectorTarget)
  const bandWidth = ((SCAN_AIM_TOLERANCE_DEGREES * 2) / 360) * SCAN_TRACK_SPAN * 100
  const setAimTo = (degrees: number, commit = false) => {
    const next = Math.round(((degrees % 360) + 360) % 360)
    setAim(next)
    if (commit) onAimScan?.(target.id, next)
  }
  // The pointer maps into the same inset span that `percent` draws on, so the
  // reticle lands under the finger.
  const aimFromClientX = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect) return null
    const start = rect.left + rect.width * SCAN_TRACK_INSET
    const ratio = Math.max(0, Math.min(1, (clientX - start) / (rect.width * SCAN_TRACK_SPAN)))
    return Math.round(ratio * 360) % 360
  }
  const aimFromPointer = (clientX: number) => {
    const next = aimFromClientX(clientX)
    if (next != null) setAim(next)
  }
  const transmit = () => {
    onCapture?.(target.id, shownAim)
    setFeedback(`Reading ${readingNumber} sent to Earth.`)
  }
  const colours = terrainLookForTarget(target).ground
  const copy = done ? ['Location charted', 'Choose a mission at this location.']
    : other ? ['Another scan is active', 'Finish your current location scan first.']
      : phase === 'inactive' ? scanInstrumentLaunched(player) ? ['Satellite in orbit · start scan', 'Separate the satellite, aim its dish at the body, then send three readings to Earth to chart it.'] : ['Map before you fly', `Build a rocket, add the scanning satellite payload, and fly to ${target.name}.`]
        : phase === 'separate' ? ['Release the satellite', 'Hold to separate the survey satellite from the spent upper stage.']
          : phase === 'aim' ? [`Aim the dish at ${target.name}`, feedback || 'Drag the reticle into the lit sector, or use the arrow keys.']
            : ['Signal locked · send to Earth', `Hold to transmit reading ${readingNumber} of 3 back to Earth.`]
  return <section className={styles.locationScan} data-screen="location-scan" data-testid="location-scan">
    <header><button type="button" className="ln-btn ln-btn--ghost" onClick={onClose}>← Map</button><div><span>Location scan</span><h1>{target.name}</h1></div><strong>{done ? 'Charted' : `${readings} / ${SCAN_READINGS}`}</strong></header>
    <div className={styles.scanStage} style={{ '--scan-band': `${bandWidth}%` } as CSSProperties} data-phase={phase} data-aligned={aligned} data-complete={done} data-testid="scan-stage">
      <svg className={styles.scanStars} viewBox="0 0 100 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {SCAN_STARS.map((star, i) => <circle key={i} cx={star.x} cy={(star.y / 100) * 140} r={star.r * 0.62} opacity={star.o} />)}
      </svg>
      <div className={styles.scanGlow} aria-hidden="true" />
      <div className={styles.scanEarth} aria-hidden="true"><i /><span>EARTH</span></div>
      <div className={styles.scanWorld}>
        {kind ? <TakeOnPocket kind={kind} seed={stableSeed(target.id)} start={0} hits={0} active={false} survey onReady={() => setReady(true)} onError={onTerrainError} /> : <div className={styles.scanGlobe}>
          {!ready && <div className={styles.scanGlobeFallback} aria-hidden="true"><TakeonBodyPlaceholder target={target} /></div>}
          <MapPlanet3D targetId={target.id} colours={colours} onReady={onTerrainReady} large />
        </div>}
      </div>
      {active && !done && <>
        <div className={styles.scanSector} style={{ '--x': sectorPercent } as CSSProperties} data-aligned={aligned} aria-hidden="true" />
        {payloadFree && <>
          <svg className={styles.scanBeam} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <line x1={SCAN_BEAM.x1} y1={SCAN_BEAM.y1} x2={aimPercent} y2={SCAN_BEAM.y2} data-aligned={aligned} />
            <circle cx={aimPercent} cy={SCAN_BEAM.y2} r="1.1" data-aligned={aligned} />
            <line className={styles.scanUplink} x1={SCAN_UPLINK.x1} y1={SCAN_UPLINK.y1} x2={SCAN_UPLINK.x2} y2={SCAN_UPLINK.y2} data-active={phase === 'transmit'} />
          </svg>
          <span className={styles.scanPacket} aria-hidden="true" style={{
            '--uplink-x1': `${SCAN_UPLINK.x1}%`, '--uplink-y1': `${SCAN_UPLINK.y1}%`,
            '--uplink-x2': `${SCAN_UPLINK.x2}%`, '--uplink-y2': `${SCAN_UPLINK.y2}%`,
          } as CSSProperties} />
        </>}
        <div className={styles.scanCraft} data-separated={payloadFree} data-phase={phase} aria-hidden="true">
          <svg viewBox="0 0 240 140" className={styles.scanSat}>
            <g className={styles.scanBooster} data-separated={payloadFree}>
              <rect x="150" y="40" width="64" height="40" rx="6" fill="#c3cedb" />
              <rect x="150" y="40" width="64" height="9" rx="4" fill="#eef4fb" opacity=".75" />
              <rect x="157" y="54" width="50" height="6" fill="#1b8fb8" />
              <path d="M214 50 h15 l-5 20 h-10 z" fill="#566272" />
              <path d="M230 55 l12 9 l-12 9" fill="none" stroke="#ffb26b" strokeWidth="3" />
            </g>
            <g className={styles.scanSatBody}>
              <rect x="4" y="44" width="58" height="38" rx="3" fill="#1f6fb2" stroke="#9fd8ff" strokeWidth="1.5" />
              <path d="M23 44 v38 M42 44 v38 M4 63 h58" stroke="#9fd8ff" strokeWidth="1" opacity=".65" />
              <rect x="66" y="49" width="30" height="28" rx="3" fill="#d9a33b" stroke="#fff" strokeWidth="1.5" />
              <rect x="70" y="56" width="22" height="6" fill="#2a3340" />
              <rect x="70" y="65" width="14" height="4" fill="#2a3340" />
              <path d="M96 51 q26 -16 34 6" fill="none" stroke="#e8f1fb" strokeWidth="3" />
              <path d="M96 51 q26 24 34 6" fill="none" stroke="#e8f1fb" strokeWidth="3" opacity=".65" />
              <line x1="116" y1="45" x2="134" y2="56" stroke="#9fd8ff" strokeWidth="2" />
              <circle cx="136" cy="57" r="4" fill="#9fd8ff" />
              <rect x="136" y="44" width="44" height="38" rx="3" fill="#1f6fb2" stroke="#9fd8ff" strokeWidth="1.5" transform="translate(176 0) scale(-1 1)" />
            </g>
          </svg>
        </div>
        {payloadFree && <div className={styles.scanAimTrack} role="slider" aria-label={`Aim the dish at ${target.name}`} aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(shownAim)} tabIndex={0}
          ref={trackRef} data-aligned={aligned} data-testid="scan-aim"
          onPointerDown={event => { event.preventDefault(); event.currentTarget.focus(); try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* no capture for synthetic pointers */ } aimFromPointer(event.clientX) }}
          onPointerMove={event => { if (event.buttons === 1) aimFromPointer(event.clientX) }}
          onPointerUp={event => {
            const next = aimFromClientX(event.clientX) ?? shownAim
            setAim(next)
            onAimScan?.(target.id, next)
          }}
          onPointerCancel={() => onAimScan?.(target.id, shownAim)}
          onKeyDown={event => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') { event.preventDefault(); setAimTo(shownAim - SCAN_AIM_STEP, true) }
            if (event.key === 'ArrowRight' || event.key === 'ArrowUp') { event.preventDefault(); setAimTo(shownAim + SCAN_AIM_STEP, true) }
          }}>
          <span className={styles.scanAimSector} style={{ '--x': sectorPercent } as CSSProperties} aria-hidden="true" />
          <span className={styles.scanAimRail} aria-hidden="true" />
          <span className={styles.scanAimReticle} style={{ '--x': aimPercent } as CSSProperties} aria-hidden="true" />
          <small className={styles.scanAimHint}>{aligned ? 'Aligned' : 'Drag to aim'}</small>
        </div>}
      </>}
      {kind && renderError && <p className={styles.scanLoading} role="status">{renderError}</p>}
    </div>
    <footer>
      <div aria-live="polite"><h2>{copy[0]}</h2><p>{copy[1]}</p></div>
      {done ? <button type="button" className="ln-btn ln-btn--primary" onClick={onClose}>View missions →</button>
                  : phase === 'inactive' ? !scanInstrumentLaunched(player) ? <button type="button" className="ln-btn ln-btn--primary" onClick={() => onLaunchSatellite?.(target.id)}>Launch scanning satellite</button> : <button type="button" className="ln-btn ln-btn--primary" disabled={!!other} onClick={() => { onStart?.(target.id); setFeedback('') }}>Begin scan</button>
          : phase === 'separate' ? <HoldButton testId="scan-separate" label="Separate payload" holdLabel="Separating…" onComplete={() => { setReleased(true); setFeedback('Satellite free. Point the dish at the lit sector.') }} />
            : phase === 'aim' ? <div className={styles.scanNudge}>
              <button type="button" className="ln-btn ln-btn--secondary" aria-label="Aim 8 degrees left" onClick={() => setAimTo(shownAim - SCAN_AIM_STEP, true)}>◀</button>
              <button type="button" className="ln-btn ln-btn--secondary" aria-label="Aim 8 degrees right" onClick={() => setAimTo(shownAim + SCAN_AIM_STEP, true)}>▶</button>
            </div>
              : <HoldButton key={`transmit-${readings}`} testId="scan-transmit" label={`Transmit to Earth · ${readingNumber}/3`} holdLabel="Transmitting…" onComplete={transmit} />}
    </footer>
  </section>
}
