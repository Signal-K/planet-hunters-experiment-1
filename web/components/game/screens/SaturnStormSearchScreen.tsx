'use client'

import { useEffect, useMemo, useState } from 'react'
import { PrimaryBtn } from '@/components/ui/Button'
import { useHelp } from '@/components/ui/useHelp'
import EnceladusSurveyChart from '@/components/game/EnceladusSurveyChart'
import InstrumentViewport, { DEFAULT_QUICK_COMMANDS, InstrumentAnswerRow, InstrumentKnob, InstrumentLamp, InstrumentModuleKey, InstrumentStandbyViewport, InstrumentSwitch, InstrumentToolButton, type InstrumentReadoutRow } from '@/components/game/instrument-viewport/InstrumentViewport'
import type { InstrumentCommandResult, InstrumentView } from '@/lib/instrument-viewport/view'
import viewportStyles from '@/components/game/instrument-viewport/InstrumentViewport.module.css'
import {
  SATURN_QUESTION,
  type MoonSurveyChart,
  type SaturnCandidate,
  type SaturnVerdict,
} from '@/lib/data'
import { fetchReviewableSaturnCandidates } from '@/lib/saturn-subjects'
import { saturnSectorName } from '@/lib/research/paths'
import type { Player } from '@/lib/game-types'
import type { ConsensusReadout } from '@/lib/community/consensus'
import { instrumentDigestDateKey, pickInstrumentInspectCandidate, unresolvedSaturnInstrumentDigest } from '@/lib/systems/InstrumentFeedSystem'
import { captureStroke, composeImageCapture, queueClassificationCapture } from '@/lib/capture/classificationCapture'

/** Square tints on the stored marked-up frame. */
const SATURN_CAPTURE_COLORS: Record<'yes' | 'no' | 'maybe' | 'storm', string> = { yes: '#ec783c', no: '#3cc8ff', maybe: '#ffd60a', storm: '#c060ff' }

interface SaturnStormSearchScreenProps {
  player: Player
  inspectSubjectId?: string
  onBack: () => void
  onLaunchImager: () => void
  onPointImager: () => void
  onSubmit: (candidateId: string, cellIndex: number, verdict: SaturnVerdict, storm: boolean) => void
  /** SSL-746: share this finished frame, to ask for consensus or (when `reviewing`) to answer a review. */
  onShareReadout?: (subjectId: string, readout: ConsensusReadout) => void
  /** True when the player came here to do their own run on someone else's frame. */
  reviewing?: boolean
}

const VERDICT_ACTIONS: Array<{ id: SaturnVerdict; label: string; mark: string }> = [
  { id: 'yes', label: 'Yes', mark: 'Y' },
  { id: 'no', label: 'No', mark: 'N' },
  { id: 'maybe', label: 'Maybe', mark: 'M' },
]

/** Inline SVG filters the frame and loupe read: one colour map per palette, plus an unsharp kernel. */
function SaturnFilters() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      {SATURN_PALETTES.filter(p => p.table).map(p => (
        <filter key={p.id} id={`sat-${p.id}`} colorInterpolationFilters="sRGB">
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncR type="table" tableValues={p.table!.r} />
            <feFuncG type="table" tableValues={p.table!.g} />
            <feFuncB type="table" tableValues={p.table!.b} />
          </feComponentTransfer>
        </filter>
      ))}
      <filter id="sat-sharpen"><feConvolveMatrix order="3" kernelMatrix="0 -1 0 -1 5 -1 0 -1 0" preserveAlpha="true" /></filter>
    </svg>
  )
}

/** Readout rows kept on the simple console: what you found, and how many squares are left. */
const SIMPLE_READOUT = new Set(['Sector', 'Storms', 'Tally'])

type CellState = { answer: SaturnVerdict | null; storm: boolean }

function emptyCells(): CellState[] {
  return Array.from({ length: 9 }, () => ({ answer: null, storm: false }))
}

export default function SaturnStormSearchScreen({ player, inspectSubjectId, onBack, onLaunchImager, onPointImager, onSubmit, onShareReadout, reviewing }: SaturnStormSearchScreenProps) {
  const classifications = useMemo(() => player.saturnClassifications ?? {}, [player.saturnClassifications])
  const [candidate, setCandidate] = useState<SaturnCandidate | null>(null)
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(2)
  const [cells, setCells] = useState<CellState[]>(emptyCells)
  const [contrast, setContrast] = useState(1)
  const [palette, setPalette] = useState(0)
  const [sharpen, setSharpen] = useState(false)
  const [loupe, setLoupe] = useState(false)
  const [allControls, setAllControls] = useState(false)
  const [pendingAnswer, setPendingAnswer] = useState<SaturnVerdict | null>(null)
  const [imageState, setImageState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [imageRetry, setImageRetry] = useState(0)
  const pointed = !!saturnSectorName(player, Date.now())
  // SSL-754: the first frame opens on a simple console and plays the walkthrough.
  const firstClassification = Object.keys(classifications).length === 0
  const help = useHelp('saturn-storm-search', { firstVisit: firstClassification, firstVisitCoach: true })

  useEffect(() => {
    if (!player.freeOperations || !player.saturnImagerLaunchedAt || (!pointed && !reviewing)) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    fetchReviewableSaturnCandidates()
      .then(pool => {
        if (cancelled) return
        const digest = unresolvedSaturnInstrumentDigest(pool, player, instrumentDigestDateKey())
        const active = player.saturnActiveFrameId
          ? pool.find(item => item.id === player.saturnActiveFrameId) ?? digest.find(item => item.id === player.saturnActiveFrameId)
          : undefined
        // A review opens the requested frame itself, ahead of the player's own active frame.
        const requested = reviewing && inspectSubjectId ? pool.find(item => item.id === inspectSubjectId) : undefined
        setCandidate(requested ?? active ?? pickInstrumentInspectCandidate(digest, inspectSubjectId))
      })
      .catch(() => { if (!cancelled) setCandidate(null) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
    // Classifications stay out of the dependency list so a submission does not
    // clear the frame before the saved state can render (KES-116).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspectSubjectId, player.freeOperations, player.saturnImagerLaunchedAt, pointed, reviewing])

  useEffect(() => {
    setSelected(2)
    setCells(emptyCells())
    setImageState('loading')
  }, [candidate?.id])

  if (!player.freeOperations) {
    return (
      <InstrumentStandbyViewport
        testId="saturn-storm-standby"
        sceneClassName="ln-scene-asteroid-discovery"
        eyebrow="LOCKED"
        title="Saturn satellite"
        onBack={onBack}
        status="LOCKED"
        messageTitle="Free Operations Required"
        messageBody="Saturn satellite downlinks unlock after the starter contract arc."
      />
    )
  }

  if (!player.saturnImagerLaunchedAt) {
    return (
      <InstrumentStandbyViewport
        testId="saturn-storm-standby"
        sceneClassName="ln-scene-asteroid-discovery"
        eyebrow="IMAGER REQUIRED"
        title="Saturn satellite"
        onBack={onBack}
        status="NO IMAGER"
        messageTitle="Launch Saturn satellite"
        messageBody="Deploy the Saturn satellite from the Launchpad to start receiving Cassini frames."
        answers={<PrimaryBtn testId="launch-saturn-imager-btn" onClick={onLaunchImager}>PREPARE LAUNCH</PrimaryBtn>}
      />
    )
  }

  if (!pointed && !reviewing) {
    return <InstrumentStandbyViewport testId="saturn-storm-standby" sceneClassName="ln-scene-asteroid-discovery" eyebrow="POINTING REQUIRED" title="Saturn satellite" onBack={onBack} status="AWAITING TARGET" messageTitle="Choose a Saturn sector" messageBody="Point the satellite at Saturn this week before receiving its next downlink." answers={<PrimaryBtn testId="point-saturn-imager-btn" onClick={onPointImager}>POINT SATELLITE</PrimaryBtn>} />
  }

  if (loading) {
    return (
      <InstrumentStandbyViewport
        testId="saturn-storm-standby"
        sceneClassName="ln-scene-asteroid-discovery"
        eyebrow="DAILY DOWNLINK"
        title="Saturn satellite"
        onBack={onBack}
        status="ACQUIRING"
        messageTitle="Acquiring Signal"
        messageBody="Pulling today's Cassini frame."
      />
    )
  }

  if (!candidate) {
    return (
      <InstrumentStandbyViewport
        testId="saturn-storm-standby"
        sceneClassName="ln-scene-asteroid-discovery"
        eyebrow="DAILY DOWNLINK"
        title="Saturn satellite"
        onBack={onBack}
        status="EMPTY FEED"
        messageTitle="No Frame Available"
        messageBody="Every available Cassini frame is already classified. New frames arrive with the next downlink."
      />
    )
  }

  const classification = classifications[candidate.id]
  const savedCells = classification?.cells ?? {}
  const complete = !!classification && (!classification.cells || Object.keys(savedCells).length === 9)
  const pieces = Object.keys(savedCells).length
  const chart = player.moonSurveyCharts?.enceladus as MoonSurveyChart | undefined

  // The ninth square completes the frame: keep the whole frame as the player
  // imaged it (palette, sharpen, contrast), that frame with every square's
  // answer drawn on it, and the answers themselves. The overlay is the
  // fallback the server draws from if the browser cannot read the image.
  const captureFrame = (index: number, answer: SaturnVerdict, storm: boolean) => {
    if (savedCells[index] || Object.keys(savedCells).length !== 8) return
    const answers = Array.from({ length: 9 }, (_, i) => i === index
      ? { index: i, verdict: answer, storm }
      : { index: i, verdict: savedCells[i]?.verdict ?? null, storm: savedCells[i]?.storm ?? false })
    const shot = composeImageCapture(candidate.imageUrl, (ctx, w, h) => {
      const t = captureStroke(w)
      const cw = w / 3
      const ch = h / 3
      for (const cell of answers) {
        const color = SATURN_CAPTURE_COLORS[cell.storm ? 'storm' : cell.verdict ?? 'maybe']
        const x = (cell.index % 3) * cw
        const y = Math.floor(cell.index / 3) * ch
        ctx.globalAlpha = 0.12
        ctx.fillStyle = color
        ctx.fillRect(x, y, cw, ch)
        ctx.globalAlpha = 1
        ctx.strokeStyle = color
        ctx.lineWidth = t
        ctx.strokeRect(x + t * 1.5, y + t * 1.5, cw - t * 3, ch - t * 3)
        ctx.font = `600 ${Math.round(ch / 9)}px system-ui, sans-serif`
        ctx.textBaseline = 'top'
        const label = `${cell.index + 1} ${cell.storm ? 'STORM' : (cell.verdict ?? '—').toUpperCase()}`
        ctx.fillStyle = 'rgba(0,0,0,0.6)'
        ctx.fillRect(x + t * 3, y + t * 3, ctx.measureText(label).width + t * 3, Math.round(ch / 9) + t * 2)
        ctx.fillStyle = color
        ctx.fillText(label, x + t * 4, y + t * 4)
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.65)'
      ctx.lineWidth = Math.max(1, t / 2)
      for (let i = 1; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(i * cw, 0); ctx.lineTo(i * cw, h); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(0, i * ch); ctx.lineTo(w, i * ch); ctx.stroke()
      }
    }, imageFilter)
    void shot.then(({ image, annotated }) => queueClassificationCapture({
      kind: 'saturn',
      subject: candidate.id,
      recordCollection: 'ss_saturn_storm_classifications',
      sourceUrl: candidate.imageUrl,
      annotations: {
        verdict: answer,
        cells: answers,
        candidate,
        imaging: { palette: SATURN_PALETTES[palette].name, contrast, sharpen, loupe },
      },
      overlay: {
        width: 3,
        height: 3,
        grid: { cols: 3, rows: 3, cells: answers.map(cell => ({ index: cell.index, color: SATURN_CAPTURE_COLORS[cell.storm ? 'storm' : cell.verdict ?? 'maybe'] })) },
      },
      image,
      annotatedImage: annotated,
    }))
  }

  // Pick an answer, then BACK or CONFIRM: nothing is sent until the player confirms the square.
  const paint = (answer: SaturnVerdict) => {
    if (imageState !== 'ready' || savedCells[selected] || complete) return
    setPendingAnswer(answer)
  }
  const confirmAnswer = () => {
    const answer = pendingAnswer
    if (imageState !== 'ready' || !answer || savedCells[selected] || complete) return
    setPendingAnswer(null)
    setCells(prev => prev.map((cell, index) => index === selected ? { ...cell, answer } : cell))
    help.reportAction('submit')
    captureFrame(selected, answer, cells[selected]?.storm ?? false)
    onSubmit(candidate.id, selected, answer, cells[selected]?.storm ?? false)
  }

  const imageFilter = [
    SATURN_PALETTES[palette].table ? `url(#sat-${SATURN_PALETTES[palette].id})` : '',
    sharpen ? 'url(#sat-sharpen)' : '',
    `contrast(${contrast.toFixed(2)})`,
  ].filter(Boolean).join(' ')
  const onCommand = (line: string, view: InstrumentView): InstrumentCommandResult | null => {
    const [verb, arg] = line.trim().toUpperCase().split(/\s+/)
    if (verb === 'PALETTE') {
      const i = arg ? SATURN_PALETTES.findIndex(p => p.name === arg) : (palette + 1) % SATURN_PALETTES.length
      if (i < 0) return { view, lines: [`> PALETTE  USE ${SATURN_PALETTES.map(p => p.name).join(' ')}`] }
      setPalette(i); return { view, lines: [`> PALETTE  ${SATURN_PALETTES[i].name}`] }
    }
    if (verb === 'CONTRAST') {
      const n = Number(arg)
      if (!arg || !Number.isFinite(n)) return { view, lines: [`> CONTRAST  ${contrast.toFixed(1)}`] }
      const next = Math.min(3, Math.max(0.5, n)); setContrast(next); return { view, lines: [`> CONTRAST  ${next.toFixed(1)}`] }
    }
    if (verb === 'SHARPEN') { setSharpen(on => !on); return { view, lines: [`> SHARPEN  ${sharpen ? 'OFF' : 'ON'}`] } }
    if (verb === 'LOUPE') { setLoupe(on => !on); return { view, lines: [`> LOUPE  ${loupe ? 'OFF' : 'ON'}`] } }
    if (verb === 'CONSENSUS' && complete && onShareReadout) {
      onShareReadout(candidate.id, { verdict: `${tally('yes')} YES · ${tally('no')} NO · ${tally('maybe')} MAYBE`, rows: readoutRows.map(({ label, value }) => ({ label, value })) })
      return { view, lines: [reviewing ? '> REVIEW  SENT' : '> CONSENSUS  REQUESTED'] }
    }
    return null
  }

  // SSL-747: the frame as the player has read it, square by square, plus the imaging they used.
  const cellAt = (index: number): CellState => {
    const saved = savedCells[index]
    return saved ? { answer: saved.verdict, storm: saved.storm } : (cells[index] ?? { answer: null, storm: false })
  }
  const allCells = Array.from({ length: 9 }, (_, index) => cellAt(index))
  const mark = (cell: CellState) => cell.answer ? `${cell.answer === 'yes' ? 'Y' : cell.answer === 'no' ? 'N' : 'M'}${cell.storm ? '★' : ''}` : '—'
  const tally = (answer: SaturnVerdict) => allCells.filter(cell => cell.answer === answer).length
  const storms = allCells.flatMap((cell, index) => cell.storm ? [`SQ ${index + 1}`] : [])
  // Context only: the Cassini frames carry no region, so the week's sector labels the readout and does not filter frames.
  const sectorName = saturnSectorName(player, Date.now())
  const readoutRows: InstrumentReadoutRow[] = [
    ...[0, 1, 2].map(row => ({
      label: `Row ${row + 1}`,
      value: [0, 1, 2].map(col => mark(allCells[row * 3 + col])).join('  ·  '),
      testId: `saturn-readout-row-${row + 1}`,
    })),
    ...(sectorName ? [{ label: 'Sector', value: sectorName.toUpperCase(), testId: 'saturn-readout-sector' }] : []),
    { label: 'Storms', value: storms.length ? storms.join(' · ') : 'NONE MARKED', testId: 'saturn-readout-storms' },
    { label: 'Tally', value: `${tally('yes')} YES · ${tally('no')} NO · ${tally('maybe')} MAYBE · ${allCells.filter(cell => !cell.answer).length} LEFT`, testId: 'saturn-readout-tally' },
    { label: 'Imaging', value: `${SATURN_PALETTES[palette].name} · ${contrast.toFixed(1)}× · ${sharpen ? 'SHARP' : 'SOFT'}${loupe ? ' · LOUPE' : ''}` },
  ]

  // The simple console lasts through the whole first frame, so the lesson does not end in a wall of panels.
  // SSL-805: the simple console is the default for everyone; ALL CONTROLS is one tap away.
  const simpleEligible = true
  const simpleConsole = simpleEligible && !allControls

  // Simple console: one step per square. Mark a storm, or skip it; either commits the square and moves to the next open one.
  const advanceFrom = (from: number) => {
    for (let step = 1; step < 9; step += 1) {
      const next = (from + step) % 9
      if (!savedCells[next] && !cells[next]?.answer) { setSelected(next); return }
    }
  }
  const markStorm = () => {
    if (imageState !== 'ready' || savedCells[selected] || complete) return
    const storm = simpleConsole ? true : !cells[selected]?.storm
    const answer = cells[selected]?.answer ?? 'yes'
    setCells(prev => prev.map((cell, index) => index === selected ? { ...cell, storm, answer } : cell))
    help.reportAction('submit')
    captureFrame(selected, answer, storm)
    onSubmit(candidate.id, selected, answer, storm)
    if (simpleConsole) advanceFrom(selected)
  }
  const answerSquare = (answer: 'no' | 'maybe') => {
    if (imageState !== 'ready' || savedCells[selected] || complete) return
    setPendingAnswer(null)
    setCells(prev => prev.map((cell, index) => index === selected ? { ...cell, answer, storm: false } : cell))
    help.reportAction('submit')
    captureFrame(selected, answer, false)
    onSubmit(candidate.id, selected, answer, false)
    advanceFrom(selected)
  }
  const skipSquare = () => answerSquare('no')

  return (
    <InstrumentViewport
      instrumentId="saturn-imager"
      level={Math.max(player.transitSatelliteLevel ?? 1, player.deepSpaceTelescopeLevel ?? 1)}
      testId="saturn-storm-search-screen"
      sceneClassName="ln-scene-asteroid-discovery"
      eyebrow="SATURN DOWNLINK"
      title={candidate.opusId.toUpperCase()}
      onBack={onBack}
      status={complete ? 'FRAME COMPLETE' : `PIECES ${pieces} / 9`}
      onCommand={onCommand}
      quickCommands={complete && onShareReadout ? [...DEFAULT_QUICK_COMMANDS, { label: reviewing ? 'SEND FOR REVIEW' : 'ASK COMMUNITY', line: 'CONSENSUS', testId: 'saturn-cmd-consensus' }] : undefined}
      help={help.button}
      helpLayer={help.layer}
      simple={simpleConsole}
      module={{
        name: 'IMAGING · SI-04',
        testId: 'saturn-imaging',
        lights: <>
          <InstrumentLamp label="SHRP" on={sharpen} />
          <InstrumentLamp label="LOUPE" on={loupe} tone="amber" />
        </>,
        content: <>
          <InstrumentKnob label="CONTRAST" testId="saturn-contrast" min={0.5} max={3} step={0.05} value={contrast} readout={`${contrast.toFixed(1)}×`} onChange={setContrast} />
          <InstrumentModuleKey testId="saturn-palette" label="PALETTE" readout={SATURN_PALETTES[palette].name} pressed={palette > 0} onClick={() => setPalette(i => (i + 1) % SATURN_PALETTES.length)} />
          <InstrumentSwitch label="SHARPEN" testId="saturn-sharpen" pressed={sharpen} onToggle={() => setSharpen(on => !on)} />
          <InstrumentModuleKey testId="saturn-next-square" label="NEXT SQ" readout={`SQ ${selected + 1}`} disabled={complete} onClick={() => setSelected(i => (i + 1) % 9)} />
          <InstrumentSwitch label="LOUPE" testId="saturn-loupe" pressed={loupe} onToggle={() => setLoupe(on => !on)} />
        </>,
      }}
      readout={{ name: 'READOUT · YOUR FRAME', testId: 'saturn-readout', rows: simpleConsole ? readoutRows.filter(row => SIMPLE_READOUT.has(row.label)) : readoutRows }}
      viewportChrome={loupe && !complete ? (
        <span className={viewportStyles.loupeTag} data-testid="saturn-loupe-tag">SQ {selected + 1} · 3×</span>
      ) : undefined}
      briefing={{ speaker: 'Saturn desk', lines: SATURN_BRIEFING, startOpen: Object.keys(classifications).length === 0 }}
      caption={(
        <p className={viewportStyles.caption} data-testid="saturn-question">{SATURN_QUESTION}</p>
      )}
      viewport={(
        <>
          <SaturnFilters />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={`${candidate.id}-${imageRetry}`}
            className={viewportStyles.frameImage}
            data-testid="saturn-frame"
            src={candidate.imageUrl}
            onLoad={() => setImageState('ready')}
            onError={() => setImageState('error')}
            alt={`Cassini frame ${candidate.opusId}`}
            style={{ filter: imageFilter, visibility: loupe && !complete ? 'hidden' : undefined }}
          />
          {imageState !== 'ready' && <div role="status" style={{ position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', textAlign: 'center', background: '#101e34', color: 'white', zIndex: 3, padding: 20 }}>{imageState === 'loading' ? 'Loading Cassini image…' : <><span>Image unavailable. Check your connection and try again.</span><button type="button" onClick={() => { setImageState('loading'); setImageRetry(n => n + 1) }}>Retry image</button></>}</div>}
          {loupe && !complete && (
            /* LOUPE: the selected square fills the well at 3×. Same aspect and cover crop as the frame, so it matches the grid square exactly. */
            <div className={viewportStyles.loupe} data-testid="saturn-loupe-view">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={candidate.imageUrl} alt={`Square ${selected + 1} of Cassini frame ${candidate.opusId}, magnified`} style={{ filter: imageFilter, left: `${-(selected % 3) * 100}%`, top: `${-Math.floor(selected / 3) * 100}%` }} />
            </div>
          )}
        </>
      )}
      overlay={loupe && !complete ? undefined : (
        <div className={viewportStyles.saturnGrid} data-testid="saturn-grid" data-coach-target="saturn-frame">
          {cells.map((cell, index) => {
            const saved = savedCells[index]
            const value: CellState = saved ? { answer: saved.verdict, storm: saved.storm } : cell
            return (
            <button
              key={index}
              type="button"
              className={viewportStyles.saturnCell}
              data-testid={`saturn-cell-${index}`}
              data-coach-target={selected === index ? 'saturn-square' : undefined}
              aria-pressed={selected === index}
              aria-label={`Square ${index + 1}${value.storm ? ', storm marked' : ''}${value.answer ? `, ${value.answer}` : ''}`}
              disabled={!!saved || complete}
              onClick={() => { setSelected(index); setPendingAnswer(null); help.reportAction('select') }}
            >
              {value.answer && <span className={viewportStyles.cellTag}>{VERDICT_ACTIONS.find(action => action.id === value.answer)?.mark}</span>}
              {value.storm && <span className={viewportStyles.stormMark} data-testid={`saturn-storm-${index}`} />}
            </button>
            )
          })}
        </div>
      )}
      answers={complete ? (
        <div className={viewportStyles.saved} data-testid="saturn-frame-complete" style={{ display: 'grid', gap: 12, justifyItems: 'center' }}>
          {chart && <EnceladusSurveyChart chart={chart} classification={classification} />}
          {chart?.tier === 'gold' ? 'GOLD ATLAS RECORDED · RESEARCH XP AWARDED' : 'MOON ATLAS RECORDED · RESEARCH XP AWARDED'}
          <InstrumentAnswerRow
            groupTestId="saturn-readout-actions"
            actions={[
              { id: 'hub', label: 'DATA HUB', testId: 'saturn-readout-hub', primary: true, onClick: onBack },
              ...(onShareReadout ? [{ id: 'ask', label: reviewing ? 'SEND FOR REVIEW' : 'ASK COMMUNITY', testId: 'saturn-readout-ask', onClick: () => onShareReadout(candidate.id, { verdict: `${tally('yes')} YES · ${tally('no')} NO · ${tally('maybe')} MAYBE`, rows: readoutRows.map(({ label, value }) => ({ label, value })) }) }] : []),
            ]}
          />
        </div>
      ) : simpleConsole ? (
        <InstrumentAnswerRow
          coachTarget="saturn-verdicts"
          actions={[
            { id: 'skip', label: 'NO STORM · NEXT', testId: 'saturn-skip', onClick: skipSquare },
            { id: 'maybe', label: 'MAYBE · NEXT', testId: 'saturn-maybe', onClick: () => answerSquare('maybe') },
          ]}
        />
      ) : pendingAnswer ? (
        <InstrumentAnswerRow
          groupTestId="saturn-readout-confirm"
          actions={[
            { id: 'back', label: 'BACK', testId: 'saturn-readout-back', onClick: () => setPendingAnswer(null) },
            { id: 'confirm', label: `CONFIRM ${pendingAnswer.toUpperCase()}`, testId: 'saturn-readout-confirm-btn', primary: true, onClick: confirmAnswer },
          ]}
        />
      ) : (
        <InstrumentAnswerRow
          coachTarget="saturn-verdicts"
          actions={VERDICT_ACTIONS.map(action => ({
            id: action.id,
            label: action.label,
            testId: `saturn-verdict-${action.id}`,
            onClick: () => paint(action.id),
          }))}
        />
      )}
      toolStepLabels={{ find: simpleConsole ? 'Is there a storm in this square?' : 'Spot a storm in the clouds', answer: 'Is there a storm here?' }}
      singleStep={simpleConsole}
      done={complete}
      tool={(
        <InstrumentToolButton
          testId="saturn-mark-storm"
          label="Mark storm"
          pressed={cells[selected]?.storm}
          disabled={!!savedCells[selected] || complete}
          onClick={markStorm}
          coachTarget="saturn-mark-storm"
        />
      )}
      footer={simpleEligible && !complete ? (
        <button type="button" className={viewportStyles.quickKey} data-testid="saturn-all-controls" aria-pressed={allControls} onClick={() => setAllControls(on => !on)}>
          {allControls ? 'Simple view' : 'All controls'}
        </button>
      ) : undefined}
    />
  )
}

/** The Saturn desk briefs the player on their first frame (notes/decisions "Instruments are controls you look through"). */
const SATURN_BRIEFING = [
  'Saturn desk here. This is a real Cassini frame of Saturn\'s clouds, cut into nine squares. Your satellite sends one a day.',
  'Tap a square to look at it. The white box shows the square you picked. Aim, zoom and exposure on the left help you see detail.',
  'A storm is a bright, round knot or swirl in the cloud bands. If you see one, tap MARK STORM, then answer YES.',
  'Smooth bands with no knot are NO. If you cannot tell, answer MAYBE. Each answer is saved straight away. Answer all nine squares to finish the frame.',
] as const

/**
 * SSL-745: false-colour maps for the greyscale Cassini frame. Brightness becomes colour, so a
 * bright storm knot stands out from the bands. Mirrored by native `SaturnPalette`.
 */
const SATURN_PALETTES = [
  { id: 'clr', name: 'CLR', table: null },
  { id: 'heat', name: 'HEAT', table: { r: '0 0.7 1 1', g: '0 0.1 0.65 1', b: '0 0.15 0.1 0.9' } },
  { id: 'ice', name: 'ICE', table: { r: '0 0.05 0.4 1', g: '0 0.3 0.85 1', b: '0.08 0.7 1 1' } },
  { id: 'mt', name: 'MT', table: { r: '0 0.45 0.95 1', g: '0 0.05 0.35 1', b: '0.1 0.6 0.9 1' } },
] as const
