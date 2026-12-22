'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Player } from '@/lib/game-types'
import type { TessCandidate, TessVerdict, TransitRange } from '@/lib/data'
import type { LightcurvePoint } from '@/components/game/LightcurvePlot'
import { TRAINING_TESS_CANDIDATE } from '@/lib/visual-fixtures'
import { pbShared } from '@/lib/pb'
import { fetchReviewableTessCandidates } from '@/lib/tess-subjects'
import { useHelp } from '@/components/ui/useHelp'
import {
  cleanTransitRanges,
  isPracticeSubjectId,
  planetHunterCandidates,
  planetHunterReceipt,
  planetHuntersTelescopeOwned,
  planetHuntersUnlocked,
  syntheticLightcurve,
  type PlanetHunterSubmitResult,
  type PlanetHunterSubmitStatus,
} from '@/lib/planet-hunters'
import { weeklyResearchSummary, type ResearchReceiptStatus } from '@/lib/research/weekly'
import styles from './PlanetHuntersScreen.module.css'

interface PlanetHuntersScreenProps {
  player: Player
  visualCandidate?: TessCandidate
  onBack: () => void
  onOpenProgram: () => void
  onClassify: (subjectId: string, verdict: TessVerdict, ranges?: TransitRange[]) => Promise<PlanetHunterSubmitResult>
  onReconcile: () => Promise<void>
}

type Tab = 'classify' | 'history' | 'week'
type FeedState = 'idle' | 'loading' | 'ready' | 'error'

interface SubmitResultView {
  subjectId: string
  label: string
  verdict: TessVerdict
  ok: boolean
  status: PlanetHunterSubmitStatus
  message: string
}

const VERDICT_LABEL: Record<TessVerdict, string> = {
  planet: 'Possible planet',
  not_planet: 'No transit',
  unsure: 'Unsure',
}

const RECEIPT_LABEL: Record<ResearchReceiptStatus, string> = {
  accepted: 'Accepted by the shared pipeline',
  pending: 'Pending confirmation',
  rejected: 'Not accepted by the shared pipeline',
}

const RESULT_EYEBROW: Record<PlanetHunterSubmitStatus, string> = {
  accepted: 'Accepted',
  pending: 'Pending confirmation',
  rejected: 'Not accepted',
  practice: 'Practice · no science credit',
  existing: 'Already classified',
  error: 'Could not submit',
}

const RESULT_TITLE: Record<PlanetHunterSubmitStatus, string> = {
  accepted: 'Classification accepted',
  pending: 'Classification pending confirmation',
  rejected: 'Classification not accepted',
  practice: 'Practice complete',
  existing: 'Observation already classified',
  error: 'Could not submit this verdict',
}

const VIEW_W = 960
const VIEW_H = 320
const PAD = { left: 56, right: 18, top: 20, bottom: 38 }
const PLOT_W = VIEW_W - PAD.left - PAD.right
const PLOT_H = VIEW_H - PAD.top - PAD.bottom

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

function formatUtcDate(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return 'Date unknown'
  return `${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

function formatCountdown(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'less than 1 minute'
  const totalMinutes = Math.floor(ms / 60_000)
  const days = Math.floor(totalMinutes / (60 * 24))
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${Math.max(1, minutes)}m`
}

function candidateLabel(candidate: TessCandidate): string {
  return candidate.toi || candidate.host || candidate.id
}

function subjectName(subjectId: string, known: ReadonlyMap<string, string>): string {
  if (isPracticeSubjectId(subjectId)) return `Practice sample · ${TRAINING_TESS_CANDIDATE.toi}`
  return known.get(subjectId) ?? subjectId
}

interface PlotBounds {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
  valid: LightcurvePoint[]
}

function boundsFor(points: LightcurvePoint[] | undefined): PlotBounds | null {
  if (!points || points.length < 2) return null
  const valid = points.filter(point => Number.isFinite(point.x) && Number.isFinite(point.y))
  if (valid.length < 2) return null
  let xMin = Infinity
  let xMax = -Infinity
  let yMin = Infinity
  let yMax = -Infinity
  for (const point of valid) {
    if (point.x < xMin) xMin = point.x
    if (point.x > xMax) xMax = point.x
    if (point.y < yMin) yMin = point.y
    if (point.y > yMax) yMax = point.y
  }
  const xPad = Math.max((xMax - xMin) * 0.01, 0.01)
  const ySpan = Math.max(yMax - yMin, 1e-6)
  return {
    xMin: xMin - xPad,
    xMax: xMax + xPad,
    yMin: yMin - ySpan * 0.14,
    yMax: yMax + ySpan * 0.14,
    valid,
  }
}

function StatusBadge({ record, subjectId }: { record: ReturnType<typeof planetHunterReceipt>; subjectId: string }) {
  if (isPracticeSubjectId(subjectId)) {
    return <span className={`${styles.badge} ${styles.badgePractice}`} data-testid={`ph-history-status-${subjectId}`}>Practice · no science credit</span>
  }
  if (!record) {
    return <span className={`${styles.badge} ${styles.badgeLegacy}`} data-testid={`ph-history-status-${subjectId}`}>Legacy record · preserved</span>
  }
  const tone = record.status === 'accepted' ? styles.badgeAccepted : record.status === 'pending' ? styles.badgePending : styles.badgeRejected
  return <span className={`${styles.badge} ${tone}`} data-testid={`ph-history-status-${subjectId}`}>{RECEIPT_LABEL[record.status]}</span>
}

export default function PlanetHuntersScreen({
  player,
  visualCandidate,
  onBack,
  onOpenProgram,
  onClassify,
  onReconcile,
}: PlanetHuntersScreenProps) {
  const help = useHelp('tess-discovery')
  const [tab, setTab] = useState<Tab>('classify')
  const [candidates, setCandidates] = useState<TessCandidate[]>(visualCandidate ? [visualCandidate] : [])
  const [feedState, setFeedState] = useState<FeedState>(visualCandidate ? 'ready' : 'idle')
  const [feedToken, setFeedToken] = useState(0)
  const [practiceMode, setPracticeMode] = useState(false)
  const [ranges, setRanges] = useState<TransitRange[]>([])
  const [pendingStart, setPendingStart] = useState<number | null>(null)
  const [pendingVerdict, setPendingVerdict] = useState<TessVerdict | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [dragCurrent, setDragCurrent] = useState<number | null>(null)
  const [plotFocused, setPlotFocused] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<SubmitResultView | null>(null)
  const [sharedUserId, setSharedUserId] = useState<string | null>(null)
  const [nowTick, setNowTick] = useState(() => Date.now())
  const dragStartRef = useRef<number | null>(null)

  const unlocked = planetHuntersUnlocked(player)
  const telescopeOwned = planetHuntersTelescopeOwned(player)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const syncShared = () => setSharedUserId(pbShared.authStore.record?.id ?? null)
    syncShared()
    return pbShared.authStore.onChange(syncShared)
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    void onReconcile()
    const handler = () => { void onReconcile() }
    window.addEventListener('online', handler)
    return () => window.removeEventListener('online', handler)
  }, [onReconcile, sharedUserId])

  useEffect(() => {
    if (visualCandidate) {
      setCandidates([visualCandidate])
      setFeedState('ready')
      return
    }
    if (!unlocked || !telescopeOwned) {
      setFeedState('idle')
      return
    }
    let alive = true
    setFeedState('loading')
    fetchReviewableTessCandidates()
      .then(rows => {
        if (!alive) return
        setCandidates(rows)
        setFeedState('ready')
      })
      .catch(() => {
        if (alive) setFeedState('error')
      })
    return () => { alive = false }
  }, [unlocked, telescopeOwned, visualCandidate, feedToken])

  const practiceCurve = useMemo(() => syntheticLightcurve(TRAINING_TESS_CANDIDATE.id, {
    periodDays: TRAINING_TESS_CANDIDATE.periodDays,
    transitEpoch: TRAINING_TESS_CANDIDATE.transitEpoch,
    depthPpm: TRAINING_TESS_CANDIDATE.depthPpm,
  }), [])

  const visualCurve = useMemo(() => {
    if (!visualCandidate) return undefined
    return visualCandidate.lightcurvePoints?.length
      ? visualCandidate.lightcurvePoints
      : syntheticLightcurve(visualCandidate.id, {
        periodDays: visualCandidate.periodDays,
        transitEpoch: visualCandidate.transitEpoch,
        depthPpm: visualCandidate.depthPpm,
      })
  }, [visualCandidate])

  const remaining = useMemo(() => planetHunterCandidates(candidates, player), [candidates, player])
  const knownLabels = useMemo(() => {
    const map = new Map<string, string>()
    for (const candidate of candidates) map.set(candidate.id, candidateLabel(candidate))
    if (visualCandidate) map.set(visualCandidate.id, candidateLabel(visualCandidate))
    return map
  }, [candidates, visualCandidate])

  const trainingRecord = player.tessClassifications?.[TRAINING_TESS_CANDIDATE.id]
  const currentCandidate = practiceMode ? TRAINING_TESS_CANDIDATE : remaining[0] ?? null
  const points = useMemo<LightcurvePoint[] | undefined>(() => {
    if (!currentCandidate) return undefined
    if (practiceMode) return practiceCurve
    if (visualCandidate && currentCandidate.id === visualCandidate.id) return visualCurve
    return currentCandidate.lightcurvePoints
  }, [currentCandidate, practiceMode, practiceCurve, visualCandidate, visualCurve])
  const bounds = useMemo(() => boundsFor(points), [points])
  const hasCurve = !!bounds
  const observationLabel = currentCandidate ? (practiceMode ? `Practice sample · ${currentCandidate.toi}` : candidateLabel(currentCandidate)) : ''

  useEffect(() => {
    setRanges([])
    setPendingStart(null)
    setPendingVerdict(null)
    setDragCurrent(null)
    dragStartRef.current = null
    setCursor(null)
  }, [currentCandidate?.id, practiceMode])

  const summary = useMemo(() => weeklyResearchSummary(player, nowTick), [player, nowTick])
  const historyRecords = useMemo(
    () => Object.values(player.tessClassifications ?? {})
      .filter(record => record && typeof record.subjectId === 'string')
      .sort((a, b) => b.submittedAt - a.submittedAt),
    [player.tessClassifications],
  )

  const clampDay = useCallback((day: number): number => {
    if (!bounds) return day
    return Math.min(bounds.xMax, Math.max(bounds.xMin, round3(day)))
  }, [bounds])

  const dayToX = useCallback((day: number): number => {
    if (!bounds) return PAD.left
    return PAD.left + ((day - bounds.xMin) / (bounds.xMax - bounds.xMin)) * PLOT_W
  }, [bounds])

  const xToDay = useCallback((px: number): number => {
    if (!bounds) return 0
    const clamped = Math.min(VIEW_W - PAD.right, Math.max(PAD.left, px))
    return bounds.xMin + ((clamped - PAD.left) / PLOT_W) * (bounds.xMax - bounds.xMin)
  }, [bounds])

  const effectiveCursor = clampDay(cursor ?? (bounds ? (bounds.xMin + bounds.xMax) / 2 : 0))
  const minSpan = bounds ? Math.max((bounds.xMax - bounds.xMin) * 0.015, 0.02) : 0.05

  const addRange = useCallback((a: number, b: number) => {
    setRanges(previous => {
      const cleaned = cleanTransitRanges([...previous, { x1: a, x2: b }])
      return cleaned.filter((range, index) => cleaned.findIndex(other => Math.abs(other.x1 - range.x1) < 0.0015 && Math.abs(other.x2 - range.x2) < 0.0015) === index)
    })
  }, [])

  const pointerDay = (event: React.PointerEvent<SVGSVGElement>): number => {
    if (!bounds) return 0
    const rect = event.currentTarget.getBoundingClientRect()
    const px = rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * VIEW_W : PAD.left
    return clampDay(round3(xToDay(px)))
  }

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!bounds || busy || result) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* older browsers */ }
    const day = pointerDay(event)
    dragStartRef.current = day
    setDragCurrent(day)
    setPendingStart(null)
    setPendingVerdict(null)
  }

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (dragStartRef.current == null) return
    setDragCurrent(pointerDay(event))
  }

  const handlePointerUp = (event: React.PointerEvent<SVGSVGElement>) => {
    const start = dragStartRef.current
    if (start == null) return
    dragStartRef.current = null
    const end = pointerDay(event)
    setDragCurrent(null)
    if (Math.abs(end - start) >= minSpan) addRange(start, end)
    else setCursor(end)
  }

  const handlePointerCancel = () => {
    dragStartRef.current = null
    setDragCurrent(null)
  }

  const handlePlotKeyDown = (event: React.KeyboardEvent<SVGSVGElement>) => {
    if (!bounds || busy || result) return
    const moveStep = Math.max((bounds.xMax - bounds.xMin) / 108, 0.01)
    switch (event.key) {
      case 'ArrowLeft':
        setCursor(clampDay(effectiveCursor - (event.shiftKey ? moveStep * 4 : moveStep)))
        event.preventDefault()
        break
      case 'ArrowRight':
        setCursor(clampDay(effectiveCursor + (event.shiftKey ? moveStep * 4 : moveStep)))
        event.preventDefault()
        break
      case 'Home':
        setCursor(clampDay(bounds.xMin))
        event.preventDefault()
        break
      case 'End':
        setCursor(clampDay(bounds.xMax))
        event.preventDefault()
        break
      case 'Enter':
      case ' ':
        if (pendingStart == null) {
          setPendingStart(effectiveCursor)
          setPendingVerdict(null)
        } else {
          if (Math.abs(effectiveCursor - pendingStart) >= minSpan) addRange(pendingStart, effectiveCursor)
          setPendingStart(null)
        }
        event.preventDefault()
        break
      case 'Backspace':
      case 'Delete':
        setRanges(previous => previous.slice(0, -1))
        event.preventDefault()
        break
      case 'Escape':
        setPendingStart(null)
        setPendingVerdict(null)
        break
      default:
        break
    }
  }

  const plot = useMemo(() => {
    if (!bounds) return null
    const stride = Math.max(1, Math.ceil(bounds.valid.length / 1200))
    const polyline = bounds.valid
      .filter((_, index) => index % stride === 0 || index === bounds.valid.length - 1)
      .map(point => {
        const x = PAD.left + ((point.x - bounds.xMin) / (bounds.xMax - bounds.xMin)) * PLOT_W
        const y = PAD.top + (1 - (point.y - bounds.yMin) / (bounds.yMax - bounds.yMin)) * PLOT_H
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')
    return { polyline }
  }, [bounds])

  const verdictBlockedReason = !hasCurve
    ? 'The brightness plot is unavailable for this observation. Mark it Unsure to skip it.'
    : ranges.length === 0
      ? 'Mark at least one dip on the curve before answering Possible planet.'
      : ''

  const chooseVerdict = (verdict: TessVerdict) => {
    if (busy || result) return
    setPendingVerdict(verdict)
    setPendingStart(null)
  }

  const submitVerdict = async () => {
    if (!currentCandidate || !pendingVerdict || busy) return
    setBusy(true)
    const subjectId = currentCandidate.id
    const label = observationLabel
    const verdict = pendingVerdict
    try {
      const response = await onClassify(subjectId, verdict, ranges)
      setResult({
        subjectId,
        label,
        verdict,
        ok: response.ok,
        status: response.status,
        message: response.message,
      })
      if (response.ok) {
        setRanges([])
        setPendingStart(null)
        setDragCurrent(null)
      }
      setPendingVerdict(null)
    } catch (error) {
      setResult({
        subjectId,
        label,
        verdict,
        ok: false,
        status: 'error',
        message: error instanceof Error ? error.message : 'Could not save this classification. Please try again.',
      })
      setPendingVerdict(null)
    } finally {
      setBusy(false)
    }
  }

  const clearResult = () => {
    setResult(null)
    setRanges([])
    setPendingStart(null)
    setPendingVerdict(null)
    setCursor(null)
  }

  const startPractice = () => {
    clearResult()
    setPracticeMode(true)
    setTab('classify')
  }

  const exitPractice = () => {
    clearResult()
    setPracticeMode(false)
  }

  const openClassifyForAvailable = () => {
    setTab('classify')
    if (unlocked && !telescopeOwned) onOpenProgram()
  }

  const renderClassify = () => {
    if (!unlocked) {
      return (
        <section className={styles.card} data-testid="planet-hunters-locked">
          <span className={styles.eyebrow}>Locked</span>
          <h2>Build an outpost first</h2>
          <p>Planet Hunters launches from your agency once an outpost is operating. Build your first outpost, then return here or open the Mission Board.</p>
          <div className={styles.actions}>
            <button type="button" className={`ln-btn ln-btn--primary ${styles.primary}`} data-testid="planet-hunters-open-board" onClick={onOpenProgram}>Open Mission Board</button>
          </div>
        </section>
      )
    }

    if (!telescopeOwned && !practiceMode) {
      return (
        <>
          <section className={styles.card} data-testid="planet-hunters-launch">
            <span className={styles.eyebrow}>Telescope not launched</span>
            <h2>Put the Planet Hunters telescope in Earth orbit</h2>
            <p>Your outpost is operating. Launch a space telescope from the Mission Board Storylines tab, then come back to inspect real TESS light curves.</p>
            <div className={styles.actions}>
              <button type="button" className={`ln-btn ln-btn--primary ${styles.primary}`} data-testid="planet-hunters-plan-launch" onClick={onOpenProgram}>Plan telescope launch</button>
              <button type="button" className={`ln-btn ln-btn--secondary ${styles.secondary}`} data-testid="planet-hunters-practice-start" onClick={startPractice}>Practice with a sample curve</button>
            </div>
            <p className={styles.note}>Practice uses a simulated curve and never earns science credit.</p>
          </section>
        </>
      )
    }

    if (result) {
      // A pending receipt settles in the background when the connection returns;
      // reflect the live receipt status on this card instead of stale text.
      const liveReceipt = result.status === 'pending' ? planetHunterReceipt(player, result.subjectId) : null
      const status: PlanetHunterSubmitStatus = liveReceipt && liveReceipt.status !== 'pending' ? liveReceipt.status : result.status
      const message = status === result.status
        ? result.message
        : status === 'accepted'
          ? 'Accepted by the shared science pipeline. Your verdict is recorded for this observation.'
          : 'The shared science pipeline did not accept this observation. Your previous verdict stays in your history.'
      const resultTone = status === 'accepted'
        ? styles.resultAccepted
        : status === 'pending'
          ? styles.resultPending
          : status === 'rejected' || status === 'error'
            ? styles.resultRejected
            : styles.resultPractice
      return (
        <section className={`${styles.card} ${styles.resultCard} ${resultTone}`} data-testid="planet-hunters-result" data-status={status}>
          <span className={styles.eyebrow} data-testid="planet-hunters-result-eyebrow">{RESULT_EYEBROW[status]}</span>
          <h2>{RESULT_TITLE[status]}</h2>
          <p className={styles.resultSubject}>{result.label} · {VERDICT_LABEL[result.verdict]}</p>
          <p data-testid="planet-hunters-result-message">{message}</p>
          {status === 'practice' && <p className={styles.note}>Practice curves are simulated. Practice never writes to the shared pipeline or counts toward weekly citizen science.</p>}
          {status === 'accepted' && <p className={styles.note}>Your verdict is recorded as one review signal in the shared science pipeline.</p>}
          {status === 'pending' && <p className={styles.note}>It is saved on this device and queued. The receipt updates to accepted or not accepted when the shared pipeline answers.</p>}
          {status === 'rejected' && <p className={styles.note}>The previous verdict stays in your history. Try another observation when you are ready.</p>}
          <p className={styles.disclaimer}>A candidate is not a confirmed exoplanet. Follow-up observations confirm planets.</p>
          <div className={styles.actions}>
            {status === 'practice'
              ? <button type="button" className={`ln-btn ln-btn--primary ${styles.primary}`} data-testid="planet-hunters-exit-practice" onClick={exitPractice}>Back to observations</button>
              : <button type="button" className={`ln-btn ln-btn--primary ${styles.primary}`} data-testid="planet-hunters-next" onClick={clearResult}>{remaining.length > 0 ? 'Next observation' : 'Done'}</button>}
            <button type="button" className={`ln-btn ln-btn--secondary ${styles.secondary}`} data-testid="planet-hunters-view-history" onClick={() => { clearResult(); setTab('history') }}>My classifications</button>
          </div>
        </section>
      )
    }

    if (practiceMode) {
      return (
        <>
          <div className={styles.practiceBanner} data-testid="planet-hunters-practice-banner">
            <div>
              <span className={styles.eyebrow}>Practice · no science credit</span>
              <p>This is a simulated light curve. It is not a real TESS observation and is never sent to the shared pipeline.</p>
            </div>
            <button type="button" className={`ln-btn ln-btn--secondary ${styles.secondary}`} data-testid="planet-hunters-exit-practice" onClick={exitPractice}>Exit practice</button>
          </div>
          {trainingRecord && (
            <p className={styles.notice} data-testid="planet-hunters-practice-done">
              You already answered this practice curve: {VERDICT_LABEL[trainingRecord.verdict]}. Practice attempts are kept on this device only.
            </p>
          )}
          {renderObservation(true, !!trainingRecord)}
        </>
      )
    }

    if (feedState === 'loading' || feedState === 'idle') {
      return (
        <section className={styles.card} data-testid="planet-hunters-loading">
          <p role="status">Loading shared observations…</p>
        </section>
      )
    }

    if (feedState === 'error') {
      return (
        <section className={styles.card} data-testid="planet-hunters-feed-error">
          <span className={styles.eyebrow}>Shared feed unavailable</span>
          <h2>Could not load observations</h2>
          <p role="alert">Check your connection and try again. Your previous classifications are safe.</p>
          <div className={styles.actions}>
            <button type="button" className={`ln-btn ln-btn--primary ${styles.primary}`} data-testid="planet-hunters-retry" onClick={() => setFeedToken(token => token + 1)}>Try again</button>
            <button type="button" className={`ln-btn ln-btn--secondary ${styles.secondary}`} data-testid="planet-hunters-practice-start" onClick={startPractice}>Practice with a sample curve</button>
          </div>
        </section>
      )
    }

    if (!currentCandidate) {
      return (
        <section className={styles.card} data-testid="planet-hunters-empty">
          <span className={styles.eyebrow}>All caught up</span>
          <h2>No unclassified observations right now</h2>
          <p>Your telescope feed has no open TESS subjects to review. New observations arrive daily, and your previous work stays in My classifications.</p>
          <div className={styles.actions}>
            <button type="button" className={`ln-btn ln-btn--primary ${styles.primary}`} data-testid="planet-hunters-retry" onClick={() => setFeedToken(token => token + 1)}>Check again</button>
            <button type="button" className={`ln-btn ln-btn--secondary ${styles.secondary}`} data-testid="planet-hunters-practice-start" onClick={startPractice}>Practice with a sample curve</button>
            <button type="button" className={`ln-btn ln-btn--secondary ${styles.secondary}`} data-testid="planet-hunters-view-history" onClick={() => setTab('history')}>My classifications</button>
          </div>
        </section>
      )
    }

    return renderObservation(false, false)
  }

  const renderObservation = (practice: boolean, practiceDone: boolean) => {
    if (!currentCandidate) return null
    const disabled = busy || practiceDone
    const showCursor = plotFocused || pendingStart != null || dragCurrent != null
    const pendingRange = pendingStart != null && bounds
      ? { x1: Math.min(pendingStart, effectiveCursor), x2: Math.max(pendingStart, effectiveCursor) }
      : dragCurrent != null && dragStartRef.current != null && bounds
        ? { x1: Math.min(dragStartRef.current, dragCurrent), x2: Math.max(dragStartRef.current, dragCurrent) }
        : null
    const shareLine = sharedUserId
      ? 'Your verdict is sent to the shared TESS review pipeline through your signed-in account.'
      : 'Sign in to submit real observations to the shared science pipeline.'

    return (
      <article className={styles.card} data-testid="planet-hunters-observation">
        <div className={styles.observationHead}>
          <div>
            <span className={styles.eyebrow}>{practice ? 'Practice sample' : 'Shared observation'}{!practice && remaining.length > 0 ? ` · ${candidates.length - remaining.length + 1} of ${candidates.length}` : ''}</span>
            <h2>{observationLabel}</h2>
            <p className={styles.meta}>
              Host {currentCandidate.host} · {currentCandidate.constellation} · {currentCandidate.sector} · S/N {currentCandidate.signalToNoise.toFixed(1)}
            </p>
          </div>
          <p className={styles.prompt}>Look for a repeating dip in the star&apos;s brightness. Does this look like a planet passing in front of the star?</p>
        </div>

        {!hasCurve ? (
          <div className={styles.noCurve} data-testid="planet-hunters-no-curve">
            <p>The brightness plot is unavailable for this observation. Mark it Unsure to skip it if there is not enough information to decide.</p>
          </div>
        ) : (
          <figure className={styles.plotFigure}>
            <svg
              className={styles.plot}
              viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
              role="img"
              tabIndex={0}
              aria-label={`Star brightness over time for ${observationLabel}. Drag to mark a dip. With the keyboard, use left and right arrows to move the cursor and Enter to start and finish a mark.`}
              aria-describedby="planet-hunters-plot-help"
              data-testid="planet-hunters-plot"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onKeyDown={handlePlotKeyDown}
              onFocus={() => setPlotFocused(true)}
              onBlur={() => setPlotFocused(false)}
            >
              <rect x={PAD.left} y={PAD.top} width={PLOT_W} height={PLOT_H} className={styles.plotWell} />
              {[0, 0.25, 0.5, 0.75, 1].map(fraction => {
                const y = PAD.top + fraction * PLOT_H
                return <line key={fraction} x1={PAD.left} x2={PAD.left + PLOT_W} y1={y} y2={y} className={styles.gridLine} />
              })}
              {[0, 0.25, 0.5, 0.75, 1].map(fraction => {
                const day = bounds!.xMin + fraction * (bounds!.xMax - bounds!.xMin)
                const x = PAD.left + fraction * PLOT_W
                return (
                  <text key={fraction} x={x} y={VIEW_H - 12} textAnchor="middle" className={styles.axisLabel}>
                    {day.toFixed(1)} d
                  </text>
                )
              })}
              {ranges.map((range, index) => (
                <rect
                  key={`${range.x1}-${range.x2}-${index}`}
                  x={dayToX(range.x1)}
                  y={PAD.top}
                  width={Math.max(1, dayToX(range.x2) - dayToX(range.x1))}
                  height={PLOT_H}
                  className={styles.rangeRect}
                  data-testid={`planet-hunters-mark-${index}`}
                />
              ))}
              {pendingRange && (
                <rect
                  x={dayToX(pendingRange.x1)}
                  y={PAD.top}
                  width={Math.max(1, dayToX(pendingRange.x2) - dayToX(pendingRange.x1))}
                  height={PLOT_H}
                  className={styles.pendingRect}
                />
              )}
              {showCursor && bounds && (
                <line
                  x1={dayToX(effectiveCursor)}
                  x2={dayToX(effectiveCursor)}
                  y1={PAD.top}
                  y2={PAD.top + PLOT_H}
                  className={styles.cursorLine}
                  data-testid="planet-hunters-cursor"
                />
              )}
              {plot && <polyline points={plot.polyline} className={styles.curve} vectorEffect="non-scaling-stroke" />}
            </svg>
            <figcaption id="planet-hunters-plot-help" className={styles.plotHelp}>
              Brightness over time · horizontal axis in days. Drag across the curve to mark a dip. Keyboard: arrows move the cursor (Shift jumps further), Enter starts and finishes a mark, Backspace removes the last mark, Esc clears the pending answer.
            </figcaption>
          </figure>
        )}

        {hasCurve && (
          <div className={styles.markTools}>
            <span data-testid="planet-hunters-mark-count">
              {ranges.length === 0 ? 'No dips marked yet' : `${ranges.length} dip${ranges.length === 1 ? '' : 's'} marked: ${ranges.map(range => `${range.x1.toFixed(2)}–${range.x2.toFixed(2)} d`).join(', ')}`}
            </span>
            <div className={styles.markButtons}>
              <button type="button" className={`ln-btn ln-btn--ghost ${styles.ghost}`} data-testid="planet-hunters-undo-mark" disabled={disabled || ranges.length === 0} onClick={() => setRanges(previous => previous.slice(0, -1))}>Undo last mark</button>
              <button type="button" className={`ln-btn ln-btn--ghost ${styles.ghost}`} data-testid="planet-hunters-clear-marks" disabled={disabled || (ranges.length === 0 && pendingStart == null)} onClick={() => { setRanges([]); setPendingStart(null) }}>Clear marks</button>
            </div>
          </div>
        )}

        <div className={styles.verdicts}>
          <button
            type="button"
            className={`ln-btn ln-btn--primary ${styles.verdictPlanet}`}
            data-testid="planet-hunters-verdict-planet"
            disabled={disabled || !hasCurve || ranges.length === 0 || pendingVerdict === 'planet'}
            aria-pressed={pendingVerdict === 'planet'}
            onClick={() => chooseVerdict('planet')}
          >Possible planet</button>
          <button
            type="button"
            className={`ln-btn ln-btn--secondary ${styles.verdictNeutral}`}
            data-testid="planet-hunters-verdict-not-planet"
            disabled={disabled || !hasCurve || pendingVerdict === 'not_planet'}
            aria-pressed={pendingVerdict === 'not_planet'}
            onClick={() => chooseVerdict('not_planet')}
          >No transit</button>
          <button
            type="button"
            className={`ln-btn ln-btn--secondary ${styles.verdictNeutral}`}
            data-testid="planet-hunters-verdict-unsure"
            disabled={disabled || pendingVerdict === 'unsure'}
            aria-pressed={pendingVerdict === 'unsure'}
            onClick={() => chooseVerdict('unsure')}
          >Unsure</button>
        </div>
        {verdictBlockedReason && !practiceDone && <p className={styles.hint} data-testid="planet-hunters-verdict-hint">{verdictBlockedReason}</p>}

        {pendingVerdict && (
          <div className={styles.confirm} data-testid="planet-hunters-confirm" role="group" aria-label="Confirm classification">
            <div>
              <span className={styles.eyebrow}>Confirm before sending</span>
              <p>
                {pendingVerdict === 'planet'
                  ? `Possible planet · ${ranges.length} dip${ranges.length === 1 ? '' : 's'} marked`
                  : pendingVerdict === 'not_planet'
                    ? `No transit${ranges.length > 0 ? ` · ${ranges.length} marked region${ranges.length === 1 ? '' : 's'} noted` : ''}`
                    : 'Unsure · skip this observation'}
              </p>
              <p className={styles.note}>One verdict per observation. You cannot change it after submitting. {practice ? 'Practice earns no science credit.' : shareLine}</p>
            </div>
            <div className={styles.actions}>
              <button type="button" className={`ln-btn ln-btn--primary ${styles.primary}`} data-testid="planet-hunters-confirm-submit" disabled={busy} onClick={() => void submitVerdict()}>{busy ? 'Submitting…' : 'Confirm and submit'}</button>
              <button type="button" className={`ln-btn ln-btn--secondary ${styles.secondary}`} data-testid="planet-hunters-confirm-cancel" disabled={busy} onClick={() => setPendingVerdict(null)}>Change answer</button>
            </div>
          </div>
        )}

        <p className={styles.disclaimer}>A candidate is not a confirmed exoplanet. Your answer is one review signal; follow-up observations confirm planets.</p>
        {!practice && !sharedUserId && <p className={styles.hint}>Sign in to submit real observations to the shared science pipeline.</p>}
      </article>
    )
  }

  const renderHistory = () => (
    <section className={styles.card} data-testid="planet-hunters-history">
      <div className={styles.sectionHead}>
        <div>
          <span className={styles.eyebrow}>My classifications</span>
          <h2>Previous observations</h2>
        </div>
        <span className={styles.countPill} data-testid="planet-hunters-history-count">{historyRecords.length}</span>
      </div>
      <p className={styles.note}>Every classification is kept, including records saved before the standalone mission returned. Older records stay as legacy entries and are never replaced.</p>
      {historyRecords.length === 0 ? (
        <div className={styles.empty}>
          <p>No classifications yet.</p>
          <button type="button" className={`ln-btn ln-btn--primary ${styles.primary}`} data-testid="planet-hunters-start-classifying" onClick={() => setTab('classify')}>Classify an observation</button>
        </div>
      ) : (
        <ol className={styles.historyList} data-testid="planet-hunters-history-list">
          {historyRecords.map(record => {
            const receipt = planetHunterReceipt(player, record.subjectId)
            const rangesForRecord = record.ranges ?? []
            return (
              <li key={record.subjectId} className={styles.historyItem} data-testid={`ph-history-${record.subjectId}`}>
                <div className={styles.historyHead}>
                  <strong>{subjectName(record.subjectId, knownLabels)}</strong>
                  <StatusBadge record={receipt} subjectId={record.subjectId} />
                </div>
                <div className={styles.historyMeta}>
                  <span>{VERDICT_LABEL[record.verdict] ?? record.verdict}</span>
                  <span>{formatUtcDate(record.submittedAt)}</span>
                  <span>{rangesForRecord.length > 0 ? `${rangesForRecord.length} dip mark${rangesForRecord.length === 1 ? '' : 's'} · ${rangesForRecord.map(range => `${Number(range.x1).toFixed(2)}–${Number(range.x2).toFixed(2)} d`).join(', ')}` : 'No dip marks'}</span>
                </div>
                {receipt?.reason && <p className={styles.historyReason}>{receipt.reason}</p>}
                {!receipt && !isPracticeSubjectId(record.subjectId) && (
                  <p className={styles.historyReason}>Legacy classification preserved from before the standalone mission. It still counts in your Mission Log.</p>
                )}
                {isPracticeSubjectId(record.subjectId) && (
                  <p className={styles.historyReason}>Practice curve · simulated observation, no science credit.</p>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )

  const renderWeek = () => (
    <section className={styles.card} data-testid="planet-hunters-week">
      <div className={styles.sectionHead}>
        <div>
          <span className={styles.eyebrow}>This week in research</span>
          <h2>Week of {summary.week}</h2>
          <p className={styles.meta}>Monday 00:00 UTC to Sunday 24:00 UTC · Research resets in {formatCountdown(summary.resetsAt - nowTick)}</p>
        </div>
      </div>

      <div className={styles.trackGrid}>
        <article className={styles.trackCard} data-testid="ph-week-game">
          <span className={styles.eyebrow}>Game research</span>
          <strong className={styles.trackCount} data-testid="ph-week-game-count">{summary.game.accepted}/{summary.game.quota}</strong>
          <div className={styles.progress} role="progressbar" aria-label="Game research progress" aria-valuemin={0} aria-valuemax={summary.game.quota} aria-valuenow={summary.game.accepted}>
            <span style={{ width: `${Math.min(100, (summary.game.accepted / summary.game.quota) * 100)}%` }} />
          </div>
          <p>{summary.game.missionIds.length > 0 ? `Accepted: ${summary.game.missionIds.join(', ')}` : 'No game research missions accepted yet.'}</p>
          {summary.game.pending > 0 && <p className={styles.pendingLine}>Pending: {summary.game.pendingMissionIds.join(', ')}</p>}
          {summary.game.rejectedReceiptIds.length > 0 && <p className={styles.rejectedLine}>Not accepted: {summary.game.rejectedReceiptIds.length}</p>}
          <p className={styles.note}>{summary.game.remaining.length > 0 ? `Open opportunities: ${summary.game.remaining.map(mission => mission.title).join(', ')}` : 'No open game research missions to start yet.'}</p>
        </article>
        <article className={styles.trackCard} data-testid="ph-week-science">
          <span className={styles.eyebrow}>Citizen science</span>
          <strong className={styles.trackCount} data-testid="ph-week-science-count">{summary.science.accepted}/{summary.science.quota}</strong>
          <div className={styles.progress} role="progressbar" aria-label="Citizen science progress" aria-valuemin={0} aria-valuemax={summary.science.quota} aria-valuenow={summary.science.accepted}>
            <span style={{ width: `${Math.min(100, (summary.science.accepted / summary.science.quota) * 100)}%` }} />
          </div>
          <p>{summary.science.missionIds.length > 0 ? `Accepted: ${summary.science.missionIds.join(', ')}` : 'No citizen science missions accepted yet.'}</p>
          {summary.science.pending > 0 && <p className={styles.pendingLine}>Pending confirmation: {summary.science.pendingMissionIds.join(', ')}</p>}
          {summary.science.rejectedReceiptIds.length > 0 && <p className={styles.rejectedLine}>Not accepted: {summary.science.rejectedReceiptIds.length}</p>}
          <p className={styles.note}>{summary.whyItMatters}</p>
        </article>
      </div>

      <section className={styles.rewardCard} data-testid="ph-week-reward" data-status={summary.reward.status}>
        <span className={styles.eyebrow}>Weekly reward</span>
        <h3>{summary.reward.label}</h3>
        <p>{summary.reward.detail}</p>
        <ul className={styles.blockers}>
          {summary.blockers.map(blocker => <li key={blocker}>{blocker}</li>)}
        </ul>
        <p className={styles.note}>Two different game research missions and two different validated citizen science missions are needed in the same Monday–Sunday UTC week. Repeating a mission keeps its history but never fills another slot.</p>
      </section>

      <section className={styles.opportunities} data-testid="ph-week-opportunities">
        <h3>Research opportunities this week</h3>
        <div className={styles.opportunityGrid}>
          {summary.game.catalog.concat(summary.science.catalog).map(mission => {
            const availabilityLabel = mission.availability === 'available' ? 'Open' : mission.availability === 'pilot' ? 'Pilot · not validated' : 'Not open yet'
            return (
              <article key={mission.id} className={styles.opportunityCard} data-testid={`ph-opportunity-${mission.id}`} data-availability={mission.availability}>
                <div className={styles.opportunityHead}>
                  <span className={styles.eyebrow}>{mission.track === 'game' ? 'Game research' : 'Citizen science'}</span>
                  <span className={`${styles.badge} ${mission.availability === 'available' ? styles.badgeAccepted : styles.badgeLegacy}`}>{availabilityLabel}</span>
                </div>
                <h4>{mission.title}</h4>
                <p>{mission.summary}</p>
                <p className={styles.note}>{mission.howToStart}</p>
                <p className={styles.why}><strong>Why it matters:</strong> {mission.whyItMatters}</p>
                {mission.id === 'planet-hunters' && mission.availability === 'available' && (
                  <div className={styles.actions}>
                    <button type="button" className={`ln-btn ln-btn--primary ${styles.primary}`} data-testid="ph-week-open-planet-hunters" onClick={openClassifyForAvailable}>
                      {!telescopeOwned && unlocked ? 'Plan telescope launch' : 'Classify an observation'}
                    </button>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      </section>

      <section className={styles.pastWeeks} data-testid="ph-week-past">
        <h3>Previous weeks</h3>
        {summary.pastWeeks.length === 0 ? (
          <p className={styles.note}>No earlier research weeks yet. Completed missions stay in your history after each weekly reset.</p>
        ) : summary.pastWeeks.map(past => (
          <article key={past.week} className={styles.pastWeek} data-testid={`ph-past-week-${past.week}`}>
            <h4>Week of {past.week}</h4>
            <p className={styles.meta}>Game research {past.accepted.game}/{summary.game.quota} · Citizen science {past.accepted.science}/{summary.science.quota}</p>
            <ul className={styles.pastList}>
              {past.records.map(record => (
                <li key={record.receiptId}>
                  <strong>{record.title ?? record.missionId}</strong>
                  {record.subjectId ? ` · ${subjectName(record.subjectId, knownLabels)}` : ''}
                  {record.verdict ? ` · ${VERDICT_LABEL[record.verdict as TessVerdict] ?? record.verdict}` : ''}
                  {' · '}{formatUtcDate(record.completedAt)}
                  {' · '}{record.track === 'science' ? RECEIPT_LABEL[record.status] : record.status}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>
    </section>
  )

  return (
    <section className={styles.screen} data-screen="tess-discovery" data-testid="planet-hunters-screen">
      <div className={styles.orbit} aria-hidden="true" />
      <div className={styles.frame}>
        <header className={styles.header}>
          <button type="button" className={`ln-btn ln-btn--secondary ${styles.back}`} data-testid="planet-hunters-back" onClick={onBack}>‹ Base</button>
          <div className={styles.titleBlock}>
            <span className={styles.kicker}>Citizen science · TESS · Earth orbit</span>
            <h1>Planet Hunters</h1>
          </div>
          <div className={styles.headerTools}>
            {help.button}
          </div>
        </header>

        <nav className={styles.tabs} aria-label="Planet Hunters views">
          <button type="button" className={styles.tab} aria-pressed={tab === 'classify'} data-testid="ph-tab-classify" onClick={() => setTab('classify')}>Classify</button>
          <button type="button" className={styles.tab} aria-pressed={tab === 'history'} data-testid="ph-tab-history" onClick={() => setTab('history')}>My classifications ({historyRecords.length})</button>
          <button type="button" className={styles.tab} aria-pressed={tab === 'week'} data-testid="ph-tab-week" onClick={() => setTab('week')}>This week · {summary.game.accepted}/{summary.game.quota} · {summary.science.accepted}/{summary.science.quota}</button>
        </nav>

        <main className={styles.content}>
          {tab === 'classify' && renderClassify()}
          {tab === 'history' && renderHistory()}
          {tab === 'week' && renderWeek()}
        </main>
      </div>
      {help.layer}
    </section>
  )
}
