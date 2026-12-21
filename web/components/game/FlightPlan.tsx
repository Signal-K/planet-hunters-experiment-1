'use client'

import { useEffect, useRef, useState } from 'react'
import type { TutorialStep, TrainingTryStep } from '@/lib/data'
import { useIsDesktop } from '@/lib/hooks/useIsDesktop'
import { UI_ZONES } from '@/lib/ui-zones'
import { useHelpOpen } from '@/lib/help/open-state'
import { trainingTryPosition } from '@/lib/data/tutorial'

interface FlightPlanProps {
  stepIndex: number
  total: number
  step: TutorialStep | TrainingTryStep
  onSkip: () => void
  hidden?: boolean
  onHiddenChange?: (hidden: boolean) => void
  hint?: string
  /** SSL-448: a labelled button that takes the player to the step's screen. */
  go?: { label: string; run: () => void }
  /** The player is on a screen unrelated to this step: show only the "?" chip until they ask for it. */
  offPath?: boolean
  /** Current screen, so a summoned strip folds away again when the player moves on. */
  screen?: string
}

/**
 * SSL-395 Flight Plan replaces the retired overlay guidance. It lives in layout
 * flow (a strip between the screen and the nav), so it never covers a control.
 * The target control is marked by its own outline via
 * `html[data-flight-target="…"] [data-coach-id="…"]` in globals.css.
 * Action gating is unchanged: steps still complete from real game actions;
 * `manual` steps get a Continue button here.
 */
export default function FlightPlan({ stepIndex, total, step, onSkip, hidden: persistedHidden, onHiddenChange, hint, go, offPath = false, screen }: FlightPlanProps) {
  const isDesktop = useIsDesktop()
  // SSL-432: the beacon outline pauses while help is on screen.
  const helpOpen = useHelpOpen()
  const [expanded, setExpanded] = useState(false)
  const [hidden, setHidden] = useState(false)
  // Off-path, the strip is folded away; "?" summons it for this screen only.
  const [summoned, setSummoned] = useState(false)
  useEffect(() => { setSummoned(false) }, [screen, offPath, step.id])
  const folded = offPath && !summoned
  const stripRef = useRef<HTMLElement>(null)
  // SSL-442: a finished step reads "COPY · STEP n DONE" in the kicker for 1.5s.
  const [doneStep, setDoneStep] = useState<number | null>(null)
  const tryPosition = 'try' in step ? trainingTryPosition(step) : null
  const displayIndex = (tryPosition?.index ?? stepIndex + 1) - 1
  const displayTotal = tryPosition?.total ?? total
  const prevStep = useRef({ index: displayIndex, id: step.id })
  useEffect(() => {
    const prev = prevStep.current
    prevStep.current = { index: displayIndex, id: step.id }
    if (displayIndex <= prev.index || step.id === prev.id) return
    setDoneStep(prev.index + 1)
    const timer = window.setTimeout(() => setDoneStep(null), 1500)
    return () => window.clearTimeout(timer)
  }, [displayIndex, step.id])

  useEffect(() => { if (persistedHidden !== undefined) setHidden(persistedHidden) }, [persistedHidden])

  const isTryStep = 'try' in step
  const targetId = go ? 'flight-plan-go' : isTryStep ? step.beacon : ((isDesktop && step.desktopCoachId !== undefined) ? step.desktopCoachId : step.coachId)
  const body = isTryStep ? step.radio : ((isDesktop && step.desktopBody !== undefined) ? step.desktopBody : step.body)
  const action = isTryStep ? step.objective : ((isDesktop && step.desktopAction !== undefined)
    ? step.desktopAction
    : step.action ?? (step.manual && body ? body : (isDesktop ? 'Click ' : 'Tap ') + step.cta))

  useEffect(() => { setExpanded(false) }, [step.id, step.screen])

  useEffect(() => {
    if (hidden || folded || !targetId || helpOpen) return
    const html = document.documentElement
    html.setAttribute('data-flight-target', targetId.split('|').join(' '))
    return () => { html.removeAttribute('data-flight-target') }
  }, [hidden, folded, targetId, helpOpen])

  // Publish the strip's height so bottom-anchored status pills (the sync note)
  // sit above it instead of on top of its text.
  useEffect(() => {
    const el = stripRef.current
    if (hidden || folded || !el) return
    const root = document.documentElement
    const publish = () => root.style.setProperty('--flight-plan-h', `${el.offsetHeight}px`)
    publish()
    const observer = new ResizeObserver(publish)
    observer.observe(el)
    return () => { observer.disconnect(); root.style.removeProperty('--flight-plan-h') }
  }, [hidden, folded])

  if (hidden || folded) {
    return (
      <button
        type="button"
        className="ln-btn ln-btn--secondary ln-btn--icon flight-plan-chip"
        data-testid="flight-plan-chip"
        data-folded={folded ? 'true' : undefined}
        aria-label={`Show Ops guidance, training ${displayIndex + 1} of ${displayTotal}`}
        title="Show Ops guidance"
        onClick={() => { if (folded) setSummoned(true); else { setHidden(false); onHiddenChange?.(false) } }}
      >
        {/* SSL-748: "OPS", not "?", so it never reads as a second help button beside the screen's own. */}
        <span style={{ fontSize: 14 }}>OPS</span>
      </button>
    )
  }

  return (
    <section ref={stripRef} className="flight-plan" data-ui-zone={UI_ZONES.tutorialRail} data-testid="flight-plan" data-expanded={expanded} aria-label="Flight Plan">
      <div className="flight-plan-row">
        <button
          type="button"
          className="ln-btn ln-btn--ghost flight-plan-line"
          data-testid="flight-plan-objective"
          aria-expanded={expanded}
          onClick={() => setExpanded(v => !v)}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', whiteSpace: 'normal' }}>
            <span className="ops-badge" data-state={doneStep ? 'done' : 'live'} data-testid="ops-badge" aria-hidden="true">OPS<span className="ops-bars"><i /><i /><i /></span></span>
            <span className="flight-plan-text">
            <span key={`${step.id}-kicker-${doneStep ?? 'live'}`} className="flight-plan-kicker" data-state={doneStep ? 'done' : 'live'} data-testid="flight-plan-kicker">{doneStep ? `Copy · Step ${doneStep} done` : `${isTryStep ? step.try : step.title} Ops · Step ${displayIndex + 1}/${displayTotal}`}</span>
            <span key={`${step.id}-action-${doneStep ?? 'live'}`} className="flight-plan-action">{doneStep ? `+1 stitch · ${action}` : action}</span>
            </span>
          </span>
        </button>
        {go && <button type="button" className="ln-btn ln-btn--primary flight-plan-go" data-testid="flight-plan-go" data-coach-id="flight-plan-go" onClick={go.run}>{go.label}</button>}
        <button type="button" className="ln-btn ln-btn--ghost ln-btn--icon flight-plan-btn" data-testid="flight-plan-hide" aria-label="Hide Ops guidance" onClick={() => { if (offPath) setSummoned(false); else { setHidden(true); onHiddenChange?.(true) } }}>
          ×
        </button>
      </div>
      {hint && (
        <p className="flight-plan-hint-dock" data-testid="flight-plan-show-me">
          <button type="button" className="ln-btn ln-btn--secondary" onClick={() => setExpanded(open => !open)} aria-expanded={expanded}>Show me</button>
          <span>{hint}</span>
        </p>
      )}
      {expanded && (
        <div className="flight-plan-radio" data-testid="flight-plan-radio">
          <span className="flight-plan-kicker">{isTryStep ? step.try : step.title} · Ops radio</span>
          {body && <p>{body}</p>}
          {hint && <p className="flight-plan-hint">Hint: {hint}</p>}
          <button type="button" className="ln-btn ln-btn--ghost flight-plan-skip" data-testid="flight-plan-skip" onClick={onSkip}>
            Skip training
          </button>
        </div>
      )}
    </section>
  )
}
