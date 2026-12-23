'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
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
  planetHunterSectors,
  planetHunterWeeklyAim,
  planetHuntersTelescopeOwned,
  planetHuntersUnlocked,
  syntheticLightcurve,
  type PlanetHunterSubmitResult,
  type PlanetHunterSubmitStatus,
} from '@/lib/planet-hunters'
import { weeklyResearchSummary, type ResearchReceiptStatus } from '@/lib/research/weekly'
import { formatDec, formatRa } from '@/lib/research/sky-map'
import OrbitalScene, { type OrbitSceneMode } from './planet-hunters/OrbitalScene'
import ScopePlot, { PLOT_PAD, PLOT_W, VIEW_W, boundsFor } from './planet-hunters/ScopePlot'
import styles from './PlanetHuntersScreen.module.css'

interface PlanetHuntersScreenProps {
  player: Player
  visualCandidate?: TessCandidate
  onBack: () => void
  onOpenProgram: () => void
  onClassify: (subjectId: string, verdict: TessVerdict, ranges?: TransitRange[]) => Promise<PlanetHunterSubmitResult>
  onReconcile: () => Promise<void>
  onAim: (aim: { ra: number; dec: number }) => void
}

type Panel = 'classify' | 'history' | 'week'
type FeedState = 'idle' | 'loading' | 'ready' | 'error'

interface SubmitResultView {
  subjectId: string
  label: string
  verdict: TessVerdict
  status: PlanetHunterSubmitStatus
  message: string
}

const VERDICT_LABEL: Record<TessVerdict, string> = {
  planet: 'Possible planet',
  not_planet: 'No transit',
  unsure: 'Unsure',
}

const VERDICT_SUB: Record<TessVerdict, string> = {
  planet: 'Transit dip',
  not_planet: 'Flat curve',
  unsure: 'Skip',
}

// Fixed star field and chart links for the aiming viewport (same on every render).
const SKY_SURVEY_STARS: Array<{ x: number; y: number; r: number; o: number }> = (() => {
  const stars: Array<{ x: number; y: number; r: number; o: number }> = []
  let state = 0x1f2e3d4c
  const next = () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return ((state >>> 0) % 10000) / 10000
  }
  for (let i = 0; i < 56; i += 1) {
    stars.push({
      x: Math.round(next() * 7200) / 10,
      y: Math.round(next() * 4200) / 10,
      r: Math.round((0.7 + next() * 1.3) * 10) / 10,
      o: Math.round((0.3 + next() * 0.55) * 100) / 100,
    })
  }
  return stars
})()

const SKY_SURVEY_LINKS: Array<[number, number, number, number]> = [
  [120, 96, 196, 150],
  [196, 150, 286, 120],
  [286, 120, 340, 196],
  [340, 196, 250, 250],
  [430, 80, 520, 132],
  [520, 132, 610, 96],
  [610, 96, 668, 168],
  [96, 286, 170, 246],
  [170, 246, 250, 250],
]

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

function StatusChip({ record, subjectId }: { record: ReturnType<typeof planetHunterReceipt>; subjectId: string }) {
  if (isPracticeSubjectId(subjectId)) {
    return <span className={`${styles.chip} ${styles.chipPractice}`} data-testid={`ph-history-status-${subjectId}`}>Practice · no science credit</span>
  }
  if (!record) {
    return <span className={`${styles.chip} ${styles.chipLegacy}`} data-testid={`ph-history-status-${subjectId}`}>Legacy record · preserved</span>
  }
  const tone = record.status === 'accepted' ? styles.chipAccepted : record.status === 'pending' ? styles.chipPending : styles.chipRejected
  return <span className={`${styles.chip} ${tone}`} data-testid={`ph-history-status-${subjectId}`}>{RECEIPT_LABEL[record.status]}</span>
}

export default function PlanetHuntersScreen({
  player,
  visualCandidate,
  onBack,
  onOpenProgram,
  onClassify,
  onReconcile,
  onAim,
}: PlanetHuntersScreenProps) {
  const help = useHelp('tess-discovery')
  const [panel, setPanel] = useState<Panel>('classify')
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
  const screenRef = useRef<HTMLElement | null>(null)
  const displayRef = useRef<HTMLDivElement | null>(null)
  const wasAimedRef = useRef<boolean | null>(null)
  const confirmSubmitRef = useRef<HTMLButtonElement | null>(null)
  const resultRef = useRef<HTMLElement | null>(null)
  const verdictRefs = useRef<Record<TessVerdict, HTMLButtonElement | null>>({ planet: null, not_planet: null, unsure: null })
  const lastVerdictRef = useRef<TessVerdict | null>(null)
  const restoreFocusRef = useRef(false)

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

  // The confirm plate is taller than the verdict keys. Bring it fully into
  // view on short screens so the submit key is never below the fold.
  const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

  useEffect(() => {
    if (!pendingVerdict) return
    const timer = window.setTimeout(() => {
      const el = screenRef.current
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      confirmSubmitRef.current?.focus({ preventScroll: true })
    }, 60)
    return () => window.clearTimeout(timer)
  }, [pendingVerdict])

  // Closing the confirm plate returns focus to the verdict key that opened it.
  useEffect(() => {
    if (pendingVerdict || !restoreFocusRef.current) return
    restoreFocusRef.current = false
    const verdict = lastVerdictRef.current
    if (verdict) verdictRefs.current[verdict]?.focus({ preventScroll: true })
  }, [pendingVerdict])

  // A submitted verdict replaces the console with the receipt; start at the top
  // and put focus on the receipt so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (!result) return
    const timer = window.setTimeout(() => {
      screenRef.current?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      resultRef.current?.focus({ preventScroll: true })
    }, 60)
    return () => window.clearTimeout(timer)
  }, [result])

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
  // The telescope locks onto one patch of sky per UTC week (same key as research).
  const weeklyAim = useMemo(() => planetHunterWeeklyAim(player, nowTick), [player, nowTick])
  // Landmark sky sectors for the aiming panel, ordered by right ascension, with
  // scan state from the player's lasting sky map.
  const sectors = useMemo(() => planetHunterSectors(player.skyMap), [player.skyMap])
  const scannedCount = sectors.filter(sector => sector.scanned).length
  const patchName = weeklyAim?.name ?? null
  const patchSeed = practiceMode ? 'training-field' : weeklyAim?.seed ?? `week-${summary.week}`
  const aimedThisWeek = weeklyAim != null
  const historyRecords = useMemo(
    () => Object.values(player.tessClassifications ?? {})
      .filter(record => record && typeof record.subjectId === 'string')
      .sort((a, b) => b.submittedAt - a.submittedAt),
    [player.tessClassifications],
  )

  // Locking the weekly aim replaces the chooser with the scope. Bring the top
  // rail back into view and move focus into the display so keyboard and
  // screen-reader users land on the new observation instead of the page body.
  useEffect(() => {
    const wasAimed = wasAimedRef.current
    wasAimedRef.current = aimedThisWeek
    if (wasAimed !== false || !aimedThisWeek || practiceMode) return
    const timer = window.setTimeout(() => {
      const el = screenRef.current
      if (el && typeof el.scrollTo === 'function') el.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      displayRef.current?.focus({ preventScroll: true })
    }, 60)
    return () => window.clearTimeout(timer)
  }, [aimedThisWeek, practiceMode])

  const clampDay = useCallback((day: number): number => {
    if (!bounds) return day
    return Math.min(bounds.xMax, Math.max(bounds.xMin, round3(day)))
  }, [bounds])

  const xToDay = useCallback((px: number): number => {
    if (!bounds) return 0
    const clamped = Math.min(VIEW_W - PLOT_PAD.right, Math.max(PLOT_PAD.left, px))
    return bounds.xMin + ((clamped - PLOT_PAD.left) / PLOT_W) * (bounds.xMax - bounds.xMin)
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
    const px = rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * VIEW_W : PLOT_PAD.left
    return clampDay(round3(xToDay(px)))
  }

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!bounds || busy || result || pendingVerdict || (practiceMode && trainingRecord)) return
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
  }

  const handlePointerCancel = () => {
    dragStartRef.current = null
    setDragCurrent(null)
  }

  const handlePlotKeyDown = (event: React.KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'Escape') {
      setPendingStart(null)
      setPendingVerdict(null)
      return
    }
    if (!bounds || busy || result || pendingVerdict || (practiceMode && trainingRecord)) return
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
      default:
        break
    }
  }

  const verdictBlockedReason = !hasCurve
    ? 'The brightness plot is unavailable for this observation. Mark it Unsure to skip it.'
    : ranges.length === 0
      ? 'Mark at least one dip on the curve before answering Possible planet.'
      : ''

  const chooseVerdict = (verdict: TessVerdict) => {
    if (busy || result || pendingVerdict) return
    lastVerdictRef.current = verdict
    setPendingVerdict(verdict)
    setPendingStart(null)
  }

  const cancelVerdict = () => {
    restoreFocusRef.current = true
    setPendingVerdict(null)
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
    setPanel('classify')
  }

  const exitPractice = () => {
    clearResult()
    setPracticeMode(false)
  }

  const openClassifyForAvailable = () => {
    setPanel('classify')
    if (unlocked && !telescopeOwned) onOpenProgram()
  }

  const sceneMode: OrbitSceneMode = !unlocked ? 'locked' : practiceMode ? 'practice' : !telescopeOwned ? 'launch' : 'active'
  const practiceDone = practiceMode && !!trainingRecord
  const observationActive = unlocked && (telescopeOwned || practiceMode) && !result
    && (practiceMode || (aimedThisWeek && feedState === 'ready' && !!currentCandidate))
  const controlsDisabled = busy || practiceDone
  const showCursor = plotFocused || pendingStart != null || dragCurrent != null
  const pendingRange = pendingStart != null && bounds
    ? { x1: Math.min(pendingStart, effectiveCursor), x2: Math.max(pendingStart, effectiveCursor) }
    : dragCurrent != null && dragStartRef.current != null && bounds
      ? { x1: Math.min(dragStartRef.current, dragCurrent), x2: Math.max(dragStartRef.current, dragCurrent) }
      : null

  const renderObservation = (practice: boolean, done: boolean) => {
    if (!currentCandidate) return null
    return (
      <article className={styles.observation} data-testid="planet-hunters-observation">
        <div className={styles.scopeHead}>
          <div className={styles.scopeTarget}>
            <span className={styles.scopeKicker}>
              {practice ? (
                'Training curve'
              ) : (
                <>
                  <span className={styles.scopePatch} data-testid="planet-hunters-aim">{patchName}</span>
                  {' · Shared observation'}
                  {remaining.length > 0 ? ` · ${candidates.length - remaining.length + 1} of ${candidates.length}` : ''}
                </>
              )}
            </span>
            <h2>{observationLabel}</h2>
            <p className={styles.scopeMeta}>
              Host {currentCandidate.host} · {currentCandidate.constellation} · {currentCandidate.sector} · S/N {currentCandidate.signalToNoise.toFixed(1)}
            </p>
          </div>
          <p className={styles.scopePrompt}>Look for a repeating dip in the star&apos;s brightness. Does this look like a planet passing in front of the star?</p>
        </div>

        {!hasCurve ? (
          <div className={styles.noCurve} data-testid="planet-hunters-no-curve">
            <p>The brightness plot is unavailable for this observation. Mark it Unsure to skip it if there is not enough information to decide.</p>
          </div>
        ) : (
          <ScopePlot
            bounds={bounds!}
            observationLabel={observationLabel}
            ranges={ranges}
            pendingRange={pendingRange}
            cursorDay={showCursor && bounds ? effectiveCursor : null}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onKeyDown={handlePlotKeyDown}
            onFocus={event => setPlotFocused(event.currentTarget.matches(':focus-visible'))}
            onBlur={() => setPlotFocused(false)}
          />
        )}

        {hasCurve && (
          <div className={styles.tapeRow}>
            <div className={styles.tapeReadout}>
              <span className={styles.tapeMark} data-testid="planet-hunters-mark-count" aria-live="polite">
                {ranges.length === 0 ? 'No dips marked yet' : `${ranges.length} dip${ranges.length === 1 ? '' : 's'} marked: ${ranges.map(range => `${range.x1.toFixed(2)}–${range.x2.toFixed(2)} d`).join(', ')}`}
              </span>
              <span className={styles.tapeHint}>Drag across the curve to mark a dip · keyboard: arrows, Enter</span>
            </div>
            <div className={styles.markKeys}>
              <button
                type="button"
                className={`${styles.key} ${styles.padKey} ${styles.padCream}`}
                data-testid="planet-hunters-undo-mark"
                disabled={done || busy || ranges.length === 0 || pendingVerdict != null}
                onClick={() => setRanges(previous => previous.slice(0, -1))}
              >
                <span className={styles.keyLed} aria-hidden="true" />
                <span className={styles.padKeyText}>
                  <span className={styles.padKeyLabel}>Undo mark</span>
                  <span className={styles.padKeySub}>Remove last dip</span>
                </span>
              </button>
              <button
                type="button"
                className={`${styles.key} ${styles.padKey} ${styles.padCyan}`}
                data-testid="planet-hunters-clear-marks"
                disabled={done || busy || pendingVerdict != null || (ranges.length === 0 && pendingStart == null)}
                onClick={() => { setRanges([]); setPendingStart(null) }}
              >
                <span className={styles.keyLed} aria-hidden="true" />
                <span className={styles.padKeyText}>
                  <span className={styles.padKeyLabel}>Clear marks</span>
                  <span className={styles.padKeySub}>Remove all dips</span>
                </span>
              </button>
            </div>
          </div>
        )}
      </article>
    )
  }

  const renderResult = (view: SubmitResultView) => {
    // A pending receipt settles in the background when the connection returns;
    // reflect the live receipt status on the readout instead of stale text.
    const liveReceipt = view.status === 'pending' ? planetHunterReceipt(player, view.subjectId) : null
    const status: PlanetHunterSubmitStatus = liveReceipt && liveReceipt.status !== 'pending' ? liveReceipt.status : view.status
    const message = status === view.status
      ? view.message
      : status === 'accepted'
        ? 'Accepted by the shared science pipeline. Your verdict is recorded for this observation.'
        : 'The shared science pipeline did not accept this observation. Your previous verdict stays in your history.'
    return (
      <section ref={resultRef} tabIndex={-1} className={styles.statusWell} data-testid="planet-hunters-result" data-status={status}>
        <span className={styles.statusLamp} aria-hidden="true" />
        <span className={styles.statusKicker} data-testid="planet-hunters-result-eyebrow">{RESULT_EYEBROW[status]}</span>
        <h2>{RESULT_TITLE[status]}</h2>
        <p className={styles.resultSubject}>{view.label} · {VERDICT_LABEL[view.verdict]}</p>
        <p className={styles.statusMessage} data-testid="planet-hunters-result-message">{message}</p>
        {status === 'practice' && <p className={styles.statusNote}>Practice curves are simulated. Practice never writes to the shared pipeline or counts toward weekly citizen science.</p>}
        {status === 'accepted' && <p className={styles.statusNote}>Your verdict is recorded as one review signal in the shared science pipeline.</p>}
        {status === 'pending' && <p className={styles.statusNote}>It is saved on this device and queued. The receipt updates to accepted or not accepted when the shared pipeline answers.</p>}
        {status === 'rejected' && <p className={styles.statusNote}>The previous verdict stays in your history. Try another observation when you are ready.</p>}
        <p className={styles.disclaimer}>A candidate is not a confirmed exoplanet. Follow-up observations confirm planets.</p>
        <div className={styles.statusKeys}>
          {status === 'practice'
            ? <button type="button" className={`${styles.key} ${styles.keyGo}`} data-testid="planet-hunters-exit-practice" onClick={exitPractice}>Back to observations</button>
            : <button type="button" className={`${styles.key} ${styles.keyGo}`} data-testid="planet-hunters-next" onClick={clearResult}>{remaining.length > 0 ? 'Next observation' : 'Done'}</button>}
          <button type="button" className={`${styles.key} ${styles.keySteel}`} data-testid="planet-hunters-view-history" onClick={() => { clearResult(); setPanel('history') }}>My classifications</button>
        </div>
      </section>
    )
  }

  const renderAimChooser = () => {
    const openCount = sectors.length - scannedCount
    return (
      <section className={styles.aimChooser} data-testid="planet-hunters-aim-picker">
        <div className={styles.aimHead}>
          <div>
            <span className={styles.scopeKicker}>PH-1 telescope control</span>
            <h2>Point the telescope</h2>
          </div>
          <span className={styles.aimStatus} data-open={openCount > 0}>
            <span className={styles.aimStatusLamp} aria-hidden="true" />
            {openCount > 0 ? `${openCount} unscanned` : 'All scanned'}
          </span>
        </div>
        <p className={styles.scopePrompt}>Pick an unscanned sky sector for PH-1 to survey this week. Shared anomalies arrive in your feed through the week for you to classify. The aim locks until Monday 00:00 UTC.</p>

        <div className={styles.aimViewport} data-testid="planet-hunters-aim-viewport">
          <svg className={styles.aimChartGrid} viewBox="0 0 960 420" preserveAspectRatio="none" aria-hidden="true">
            <path className={styles.aimMilky} d="M-20 320 C 220 236 420 276 610 178 C 748 108 872 128 980 74" />
            {[120, 240, 360, 480, 600, 720, 840].map(x => (
              <line key={`x-${x}`} x1={x} x2={x} y1={0} y2={420} className={x === 480 ? styles.aimGridMajor : styles.aimGridLine} />
            ))}
            {[70, 140, 210, 280, 350].map(y => (
              <line key={`y-${y}`} x1={0} x2={960} y1={y} y2={y} className={y === 210 ? styles.aimGridMajor : styles.aimGridLine} />
            ))}
          </svg>
          <svg className={styles.aimChartStars} viewBox="0 0 720 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            {SKY_SURVEY_LINKS.map(([x1, y1, x2, y2], index) => (
              <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} className={styles.aimLink} />
            ))}
            {SKY_SURVEY_STARS.map((star, index) => (
              <circle key={index} cx={star.x} cy={star.y} r={star.r} fill="#e6e0ff" opacity={star.o} />
            ))}
          </svg>
          <span className={styles.aimScanline} aria-hidden="true" />
          <span className={styles.aimCorner} data-corner="tl" aria-hidden="true" />
          <span className={styles.aimCorner} data-corner="tr" aria-hidden="true" />
          <span className={styles.aimCorner} data-corner="bl" aria-hidden="true" />
          <span className={styles.aimCorner} data-corner="br" aria-hidden="true" />

          <div className={styles.aimBar}>
            <span className={styles.aimBarTitle}>PH-1 · Sky survey</span>
            <span className={styles.aimBarMeta} data-testid="planet-hunters-aim-coverage">
              {sectors.map(sector => (
                <i key={sector.landmark.id} data-lit={sector.scanned} aria-hidden="true" />
              ))}
              <span>{scannedCount}/{sectors.length} scanned</span>
            </span>
          </div>

          <ul className={styles.aimSectors} aria-label="Sky sectors">
            {sectors.map(({ landmark, scanned }, index) => (
              <li key={landmark.id} className={styles.aimSector}>
                <button
                  type="button"
                  className={`${styles.key} ${styles.sectorKey}`}
                  data-testid={`planet-hunters-aim-${landmark.id}`}
                  data-scanned={scanned ? 'true' : 'false'}
                  onClick={() => onAim({ ra: landmark.ra, dec: landmark.dec })}
                >
                  <span className={styles.sectorTop}>
                    <span className={styles.sectorLed} aria-hidden="true" />
                    <span className={styles.sectorState}>{scanned ? 'Scanned' : 'Open'}</span>
                    <span className={styles.sectorNum}>{String(index + 1).padStart(2, '0')}</span>
                  </span>
                  <span className={styles.sectorName}>{landmark.name}</span>
                  <span className={styles.sectorCoords}>{formatRa(landmark.ra)} · {formatDec(landmark.dec)}</span>
                  <span className={styles.sectorNote}>{scanned ? 'Already charted. Aim here for a repeat scan.' : landmark.note}</span>
                </button>
              </li>
            ))}
          </ul>

          <div className={styles.aimAxis} aria-hidden="true">
            <span>RA 00h</span>
            <span>Dec +90° north to −90° south</span>
            <span>RA 24h</span>
          </div>
        </div>

        <p className={styles.aimFootnote}>
          {openCount > 0
            ? `${openCount} unscanned sector${openCount === 1 ? '' : 's'} open. Scanned sectors can be aimed at again for a repeat scan.`
            : 'All charted sectors are scanned. Pick any sector for a repeat scan.'}
        </p>
      </section>
    )
  }

  const renderScope = () => {
    if (!unlocked) {
      return (
        <section className={styles.statusWell} data-testid="planet-hunters-locked">
          <span className={styles.statusKicker}>Outpost required</span>
          <h2>Build an outpost first</h2>
          <p className={styles.statusMessage}>Planet Hunters launches from your agency once an outpost is operating. Build your first outpost, then return here or open the Mission Board.</p>
          <div className={styles.statusKeys}>
            <button type="button" className={`${styles.key} ${styles.keyGo}`} data-testid="planet-hunters-open-board" onClick={onOpenProgram}>Open Mission Board</button>
          </div>
        </section>
      )
    }

    if (!telescopeOwned && !practiceMode) {
      return (
        <section className={styles.statusWell} data-testid="planet-hunters-launch">
          <span className={styles.statusKicker}>Telescope not launched</span>
          <h2>Put the Planet Hunters telescope in Earth orbit</h2>
          <p className={styles.statusMessage}>Your outpost is operating. Launch a space telescope from the Mission Board Storylines tab, then come back to inspect real TESS light curves.</p>
          <div className={styles.statusKeys}>
            <button type="button" className={`${styles.key} ${styles.keyGo}`} data-testid="planet-hunters-plan-launch" onClick={onOpenProgram}>Plan telescope launch</button>
            <button type="button" className={`${styles.key} ${styles.keySteel}`} data-testid="planet-hunters-practice-start" onClick={startPractice}>Practice with a sample curve</button>
          </div>
          <p className={styles.statusNote}>Practice uses a simulated curve and never earns science credit.</p>
        </section>
      )
    }

    if (result) return renderResult(result)

    if (practiceMode) {
      return (
        <div className={styles.scopeStack}>
          <div className={styles.simBanner} data-testid="planet-hunters-practice-banner">
            <div className={styles.simTape}>
              <span className={styles.simKicker}>Practice · no science credit</span>
              <p>This is a simulated light curve. It is not a real TESS observation and is never sent to the shared pipeline.</p>
            </div>
            <button type="button" className={`${styles.key} ${styles.padKey} ${styles.padCream}`} data-testid="planet-hunters-exit-practice" onClick={exitPractice}>
              <span className={styles.keyLed} aria-hidden="true" />
              <span className={styles.padKeyText}>
                <span className={styles.padKeyLabel}>Exit practice</span>
                <span className={styles.padKeySub}>Back to real sky</span>
              </span>
            </button>
          </div>
          {trainingRecord && (
            <p className={styles.simNotice} data-testid="planet-hunters-practice-done">
              You already answered this practice curve: {VERDICT_LABEL[trainingRecord.verdict]}. Practice attempts are kept on this device only.
            </p>
          )}
          {renderObservation(true, !!trainingRecord)}
        </div>
      )
    }

    if (!aimedThisWeek) return renderAimChooser()

    if (feedState === 'loading' || feedState === 'idle') {
      return (
        <section className={`${styles.statusWell} ${styles.statusLoading}`} data-testid="planet-hunters-loading">
          <span className={styles.radar} aria-hidden="true"><i /><i /><i /></span>
          <p role="status">Loading shared observations…</p>
        </section>
      )
    }

    if (feedState === 'error') {
      return (
        <section className={styles.statusWell} data-testid="planet-hunters-feed-error">
          <span className={styles.statusLamp} aria-hidden="true" />
          <span className={styles.statusKicker}>Shared feed unavailable</span>
          <h2>Could not load observations</h2>
          <p className={styles.statusMessage} role="alert">Check your connection and try again. Your previous classifications are safe.</p>
          <div className={styles.statusKeys}>
            <button type="button" className={`${styles.key} ${styles.keyGo}`} data-testid="planet-hunters-retry" onClick={() => setFeedToken(token => token + 1)}>Try again</button>
            <button type="button" className={`${styles.key} ${styles.keySteel}`} data-testid="planet-hunters-practice-start" onClick={startPractice}>Practice with a sample curve</button>
          </div>
        </section>
      )
    }

    if (!currentCandidate) {
      return (
        <section className={styles.statusWell} data-testid="planet-hunters-empty">
          <span className={styles.statusLamp} data-idle="true" aria-hidden="true" />
          <span className={styles.statusKicker}>All caught up</span>
          <h2>No unclassified observations right now</h2>
          <p className={styles.statusMessage}>Your telescope feed has no open TESS subjects to review. New observations arrive daily, and your previous work stays in My classifications.</p>
          <div className={styles.statusKeys}>
            <button type="button" className={`${styles.key} ${styles.keyGo}`} data-testid="planet-hunters-retry" onClick={() => setFeedToken(token => token + 1)}>Check again</button>
            <button type="button" className={`${styles.key} ${styles.keySteel}`} data-testid="planet-hunters-practice-start" onClick={startPractice}>Practice with a sample curve</button>
            <button type="button" className={`${styles.key} ${styles.keySteel}`} data-testid="planet-hunters-view-history" onClick={() => setPanel('history')}>My classifications</button>
          </div>
        </section>
      )
    }

    return renderObservation(false, false)
  }

  const renderDeck = () => {
    if (!observationActive || !currentCandidate) return null
    return (
      <div className={styles.deck}>
        {!pendingVerdict && (
          <>
            <div className={styles.verdictDeck}>
              <button
                type="button"
                className={`${styles.key} ${styles.verdictKey} ${styles.keyPlanet}`}
                data-testid="planet-hunters-verdict-planet"
                ref={el => { verdictRefs.current.planet = el }}
                disabled={controlsDisabled || !hasCurve || ranges.length === 0}
                onClick={() => chooseVerdict('planet')}
              >
                <span className={styles.keyLed} aria-hidden="true" />
                <span className={styles.keyLabel}>Possible planet</span>
                <span className={styles.keySub}>{VERDICT_SUB.planet}</span>
              </button>
              <button
                type="button"
                className={`${styles.key} ${styles.verdictKey} ${styles.keyFlat}`}
                data-testid="planet-hunters-verdict-not-planet"
                ref={el => { verdictRefs.current.not_planet = el }}
                disabled={controlsDisabled || !hasCurve}
                onClick={() => chooseVerdict('not_planet')}
              >
                <span className={styles.keyLed} aria-hidden="true" />
                <span className={styles.keyLabel}>No transit</span>
                <span className={styles.keySub}>{VERDICT_SUB.not_planet}</span>
              </button>
              <button
                type="button"
                className={`${styles.key} ${styles.verdictKey} ${styles.keyUnsure}`}
                data-testid="planet-hunters-verdict-unsure"
                ref={el => { verdictRefs.current.unsure = el }}
                disabled={controlsDisabled}
                onClick={() => chooseVerdict('unsure')}
              >
                <span className={styles.keyLed} aria-hidden="true" />
                <span className={styles.keyLabel}>Unsure</span>
                <span className={styles.keySub}>{VERDICT_SUB.unsure}</span>
              </button>
            </div>

            {verdictBlockedReason && !practiceDone && <p className={styles.deckHint} data-testid="planet-hunters-verdict-hint">{verdictBlockedReason}</p>}

            <p className={styles.disclaimer}>A candidate is not a confirmed exoplanet. Your answer is one review signal; follow-up observations confirm planets.</p>
            {!practiceMode && !sharedUserId && <p className={styles.deckHint}>Sign in to submit real observations to the shared science pipeline.</p>}
          </>
        )}

        {pendingVerdict && (
          <div className={styles.guard} data-testid="planet-hunters-confirm" role="group" aria-label="Confirm classification">
            <span className={styles.guardStripe} aria-hidden="true" />
            <div className={styles.guardText}>
              <span className={styles.guardKicker}>Confirm before sending</span>
              <p className={styles.guardChoice}>
                {pendingVerdict === 'planet'
                  ? `Possible planet · ${ranges.length} dip${ranges.length === 1 ? '' : 's'} marked`
                  : pendingVerdict === 'not_planet'
                    ? `No transit${ranges.length > 0 ? ` · ${ranges.length} marked region${ranges.length === 1 ? '' : 's'} noted` : ''}`
                    : 'Unsure · skip this observation'}
              </p>
              <p className={styles.guardNote}>
                One verdict per observation. You cannot change it after submitting.{' '}
                {practiceMode ? 'Practice earns no science credit.' : sharedUserId
                  ? 'Your verdict is sent to the shared TESS review pipeline through your signed-in account.'
                  : 'Sign in to submit real observations to the shared science pipeline.'}
              </p>
            </div>
            <div className={styles.guardKeys}>
              <button type="button" ref={confirmSubmitRef} className={`${styles.key} ${styles.keyGo}`} data-testid="planet-hunters-confirm-submit" disabled={busy} onClick={() => void submitVerdict()}>
                {busy ? 'Submitting…' : 'Confirm and submit'}
              </button>
              <button type="button" className={`${styles.key} ${styles.keySteel}`} data-testid="planet-hunters-confirm-cancel" disabled={busy} onClick={cancelVerdict}>
                Change answer
              </button>
            </div>
            <p className={styles.disclaimer}>A candidate is not a confirmed exoplanet. Your answer is one review signal; follow-up observations confirm planets.</p>
          </div>
        )}
      </div>
    )
  }

  const renderHistory = () => (
    <section className={styles.logbook} data-testid="planet-hunters-history">
      <div className={styles.boardHead}>
        <div>
          <span className={styles.scopeKicker}>Observation logbook</span>
          <h2>Previous observations</h2>
        </div>
        <span className={styles.countPlate} data-testid="planet-hunters-history-count">{historyRecords.length}</span>
      </div>
      <p className={styles.boardNote}>Every classification is kept, including records saved before the standalone mission returned. Older records stay as legacy entries and are never replaced.</p>
      {historyRecords.length === 0 ? (
        <div className={styles.logEmpty}>
          <p>No classifications yet.</p>
          <button type="button" className={`${styles.key} ${styles.keyGo}`} data-testid="planet-hunters-start-classifying" onClick={() => setPanel('classify')}>Classify an observation</button>
        </div>
      ) : (
        <ol className={styles.logList} data-testid="planet-hunters-history-list">
          {historyRecords.map(record => {
            const receipt = planetHunterReceipt(player, record.subjectId)
            const rangesForRecord = record.ranges ?? []
            return (
              <li key={record.subjectId} className={styles.logItem} data-testid={`ph-history-${record.subjectId}`}>
                <div className={styles.logHead}>
                  <strong>{subjectName(record.subjectId, knownLabels)}</strong>
                  <StatusChip record={receipt} subjectId={record.subjectId} />
                </div>
                <div className={styles.logMeta}>
                  <span className={styles.logVerdict}>{VERDICT_LABEL[record.verdict] ?? record.verdict}</span>
                  <span>{formatUtcDate(record.submittedAt)}</span>
                  <span>{rangesForRecord.length > 0 ? `${rangesForRecord.length} dip mark${rangesForRecord.length === 1 ? '' : 's'} · ${rangesForRecord.map(range => `${Number(range.x1).toFixed(2)}–${Number(range.x2).toFixed(2)} d`).join(', ')}` : 'No dip marks'}</span>
                </div>
                {receipt?.reason && <p className={styles.logReason}>{receipt.reason}</p>}
                {!receipt && !isPracticeSubjectId(record.subjectId) && (
                  <p className={styles.logReason}>Legacy classification preserved from before the standalone mission. It still counts in your Mission Log.</p>
                )}
                {isPracticeSubjectId(record.subjectId) && (
                  <p className={styles.logReason}>Practice curve · simulated observation, no science credit.</p>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )

  const renderWeek = () => (
    <section className={styles.week} data-testid="planet-hunters-week">
      <div className={styles.boardHead}>
        <div>
          <span className={styles.scopeKicker}>Weekly research</span>
          <h2>Week of {summary.week}</h2>
          <p className={styles.scopeMeta}>Monday 00:00 UTC to Sunday 24:00 UTC · Research resets in {formatCountdown(summary.resetsAt - nowTick)}</p>
        </div>
      </div>

      {unlocked && telescopeOwned && (
        <section className={styles.skyPlate} data-testid="ph-week-sky">
          <div className={styles.skyPlateHead}>
            <span className={styles.scopeKicker}>Sky patch this week</span>
            <span className={`${styles.chip} ${aimedThisWeek ? styles.chipAccepted : styles.chipPending}`}>
              {aimedThisWeek ? 'Telescope pointed' : 'Not chosen'}
            </span>
          </div>
          {aimedThisWeek && weeklyAim ? (
            <>
              <h3>{patchName}</h3>
              <p className={styles.skyCoords}>{formatRa(weeklyAim.aim.ra)} · {formatDec(weeklyAim.aim.dec)}</p>
              <p>{weeklyAim.landmark?.note ?? 'A custom patch of sky, locked for this week.'}</p>
              <p className={styles.counterNote}>
                PH-1 stays pointed here until Monday 00:00 UTC. Open anomalies in your feed:{' '}
                {feedState === 'ready' ? remaining.length : feedState === 'loading' || feedState === 'idle' ? 'loading' : 'feed unavailable'}. New shared observations arrive through the week.
              </p>
            </>
          ) : (
            <>
              <p>Each week you choose where PH-1 points. Shared anomalies arrive in the feed through the week for you to classify.</p>
              <div className={styles.slotKeys}>
                <button type="button" className={`${styles.key} ${styles.keyGo}`} data-testid="ph-week-choose-sky" onClick={() => setPanel('classify')}>Choose a sky patch</button>
              </div>
            </>
          )}
        </section>
      )}

      <div className={styles.counterGrid}>
        <article className={styles.counterPlate} data-testid="ph-week-game">
          <span className={styles.counterLabel}>Game research</span>
          <strong className={styles.counterDigits} data-testid="ph-week-game-count">{summary.game.accepted}/{summary.game.quota}</strong>
          <div className={styles.counterBar} role="progressbar" aria-label="Game research progress" aria-valuemin={0} aria-valuemax={summary.game.quota} aria-valuenow={summary.game.accepted}>
            {Array.from({ length: summary.game.quota }).map((_, index) => <span key={index} data-lit={index < summary.game.accepted} />)}
          </div>
          <p className={styles.counterLine}>{summary.game.missionIds.length > 0 ? `Accepted: ${summary.game.missionIds.join(', ')}` : 'No game research missions accepted yet.'}</p>
          {summary.game.pending > 0 && <p className={styles.counterPending}>Pending: {summary.game.pendingMissionIds.join(', ')}</p>}
          {summary.game.rejectedReceiptIds.length > 0 && <p className={styles.counterBad}>Not accepted: {summary.game.rejectedReceiptIds.length}</p>}
          <p className={styles.counterNote}>{summary.game.remaining.length > 0 ? `Open opportunities: ${summary.game.remaining.map(mission => mission.title).join(', ')}` : 'No open game research missions to start yet.'}</p>
        </article>
        <article className={styles.counterPlate} data-testid="ph-week-science">
          <span className={styles.counterLabel}>Citizen science</span>
          <strong className={styles.counterDigits} data-testid="ph-week-science-count">{summary.science.accepted}/{summary.science.quota}</strong>
          <div className={styles.counterBar} role="progressbar" aria-label="Citizen science progress" aria-valuemin={0} aria-valuemax={summary.science.quota} aria-valuenow={summary.science.accepted}>
            {Array.from({ length: summary.science.quota }).map((_, index) => <span key={index} data-lit={index < summary.science.accepted} />)}
          </div>
          <p className={styles.counterLine}>{summary.science.missionIds.length > 0 ? `Accepted: ${summary.science.missionIds.join(', ')}` : 'No citizen science missions accepted yet.'}</p>
          {summary.science.pending > 0 && <p className={styles.counterPending}>Pending confirmation: {summary.science.pendingMissionIds.join(', ')}</p>}
          {summary.science.rejectedReceiptIds.length > 0 && <p className={styles.counterBad}>Not accepted: {summary.science.rejectedReceiptIds.length}</p>}
          <p className={styles.counterNote}>{summary.whyItMatters}</p>
        </article>
      </div>

      <section className={styles.rewardPlate} data-testid="ph-week-reward" data-status={summary.reward.status}>
        <div className={styles.rewardHead}>
          <span className={styles.rewardLamp} aria-hidden="true" />
          <div>
            <span className={styles.scopeKicker}>Weekly reward</span>
            <h3>{summary.reward.label}</h3>
          </div>
        </div>
        <p>{summary.reward.detail}</p>
        <ul className={styles.blockers}>
          {summary.blockers.map(blocker => <li key={blocker}>{blocker}</li>)}
        </ul>
        <p className={styles.counterNote}>Two different game research missions and two different validated citizen science missions are needed in the same Monday–Sunday UTC week. Repeating a mission keeps its history but never fills another slot.</p>
      </section>

      <section className={styles.opportunities} data-testid="ph-week-opportunities">
        <h3 className={styles.subHead}>Research opportunities this week</h3>
        <div className={styles.opportunityGrid}>
          {summary.game.catalog.concat(summary.science.catalog).map(mission => {
            const availabilityLabel = mission.availability === 'available' ? 'Open' : mission.availability === 'pilot' ? 'Pilot · not validated' : 'Not open yet'
            return (
              <article key={mission.id} className={styles.slot} data-testid={`ph-opportunity-${mission.id}`} data-availability={mission.availability}>
                <div className={styles.slotHead}>
                  <span className={styles.slotTrack}>{mission.track === 'game' ? 'Game research' : 'Citizen science'}</span>
                  <span className={styles.chip} data-open={mission.availability === 'available'}>{availabilityLabel}</span>
                </div>
                <h4>{mission.title}</h4>
                <p>{mission.summary}</p>
                <p className={styles.slotNote}>{mission.howToStart}</p>
                <p className={styles.slotWhy}><strong>Why it matters:</strong> {mission.whyItMatters}</p>
                {mission.id === 'planet-hunters' && mission.availability === 'available' && (
                  <div className={styles.slotKeys}>
                    <button type="button" className={`${styles.key} ${styles.keyGo}`} data-testid="ph-week-open-planet-hunters" onClick={openClassifyForAvailable}>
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
        <h3 className={styles.subHead}>Previous weeks</h3>
        {summary.pastWeeks.length === 0 ? (
          <p className={styles.counterNote}>No earlier research weeks yet. Completed missions stay in your history after each weekly reset.</p>
        ) : summary.pastWeeks.map(past => (
          <article key={past.week} className={styles.pastWeek} data-testid={`ph-past-week-${past.week}`}>
            <h4>Week of {past.week}</h4>
            <p className={styles.scopeMeta}>Game research {past.accepted.game}/{summary.game.quota} · Citizen science {past.accepted.science}/{summary.science.quota}</p>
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

  const chooserActive = panel === 'classify' && unlocked && telescopeOwned && !practiceMode && !result && !aimedThisWeek

  const lipState = sceneMode === 'locked'
    ? 'SYSTEM LOCKED'
    : sceneMode === 'launch'
      ? 'NO ORBIT ASSET'
      : sceneMode === 'practice'
        ? 'SIMULATION MODE'
        : 'TELESCOPE ONLINE'

  return (
    <section
      ref={screenRef}
      className={styles.screen}
      data-screen="tess-discovery"
      data-testid="planet-hunters-screen"
      data-panel={panel}
      data-scene={sceneMode}
      data-chooser={chooserActive ? 'true' : 'false'}
    >
      <OrbitalScene mode={sceneMode} patch={patchSeed} aimed={practiceMode || aimedThisWeek} chooser={chooserActive} />
      <p className={styles.srOnly} role="status" aria-live="polite">
        {weeklyAim && !practiceMode ? `Telescope aimed at ${weeklyAim.name} until Monday.` : ''}
      </p>

      <div className={styles.rig}>
        <header className={styles.topRail}>
          <button type="button" className={styles.backKey} data-testid="planet-hunters-back" onClick={onBack}>‹ Base</button>
          <div className={styles.nameplate}>
            <h1>Planet Hunters</h1>
          </div>
          <div className={styles.railTools}>{help.button}</div>
        </header>

        <div className={styles.stage}>
          <div className={styles.sceneColumn} aria-hidden="true" />

          <div className={styles.console} data-panel={panel}>
            <span className={styles.screw} data-corner="tl" aria-hidden="true" />
            <span className={styles.screw} data-corner="tr" aria-hidden="true" />
            <span className={styles.screw} data-corner="bl" aria-hidden="true" />
            <span className={styles.screw} data-corner="br" aria-hidden="true" />

            <div className={styles.consoleLip}>
              <span className={styles.lipLabel}>PH-1 · Orbital photometer</span>
              <span className={styles.lipState} data-warn={sceneMode === 'locked' || sceneMode === 'launch'} data-sim={practiceMode}>
                <span className={styles.lipLamp} data-on={sceneMode === 'active' || sceneMode === 'practice'} />
                {lipState}
              </span>
            </div>

            <nav className={styles.selector} aria-label="Planet Hunters instrument mode">
              <button
                type="button"
                className={styles.rocker}
                aria-pressed={panel === 'classify'}
                data-testid="ph-tab-classify"
                onClick={() => setPanel('classify')}
              >
                <span className={styles.rockerLamp} data-on={panel === 'classify'} aria-hidden="true" />
                <span className={styles.rockerLabel}>Scope</span>
              </button>
              <button
                type="button"
                className={styles.rocker}
                aria-pressed={panel === 'history'}
                data-testid="ph-tab-history"
                onClick={() => setPanel('history')}
              >
                <span className={styles.rockerLamp} data-on={panel === 'history'} aria-hidden="true" />
                <span className={styles.rockerLabel}>Logbook <span className={styles.rockerNum}>{historyRecords.length}</span></span>
              </button>
              <button
                type="button"
                className={styles.rocker}
                aria-pressed={panel === 'week'}
                data-testid="ph-tab-week"
                onClick={() => setPanel('week')}
              >
                <span className={styles.rockerLamp} data-on={panel === 'week'} aria-hidden="true" />
                <span className={styles.rockerLabel}>Week <span className={styles.rockerNum}>{summary.game.accepted}/{summary.game.quota} · {summary.science.accepted}/{summary.science.quota}</span></span>
              </button>
            </nav>

            <div className={styles.displayFrame}>
              <div className={styles.display} data-panel={panel} ref={displayRef} tabIndex={-1}>
                {panel === 'classify' && renderScope()}
                {panel === 'history' && renderHistory()}
                {panel === 'week' && renderWeek()}
              </div>
            </div>

            {panel === 'classify' && renderDeck()}
          </div>
        </div>
      </div>
      {help.layer}
    </section>
  )
}
