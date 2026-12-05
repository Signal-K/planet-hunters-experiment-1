'use client'

import React, { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { isSurveyHeld, subscribeSurveyHold } from '@/lib/survey-gating'
import { SURVEY_DEFS, isSurveyRuntimeEnabled, submitSurveyResponse, trackSurveyShown, onSurveyDismissed, type Survey, type SurveyQuestion } from '@/lib/surveys'

type Responses = Record<string, string | number>
type SurveyTestWindow = Window & { __landnamTriggerSurvey?: (surveyKey: string) => void }

function RatingQuestion({ question, value, onChange }: { question: SurveyQuestion; value: number | undefined; onChange: (v: number) => void }) {
  const scale = question.scale ?? 5
  const labels: Record<number, string> = scale === 5
    ? { 1: 'Terrible', 2: 'Poor', 3: 'OK', 4: 'Good', 5: 'Great' }
    : {}
  return (
    <div>
      <div style={{ fontFamily: 'var(--ln-font-display)', fontSize: 14, color: 'var(--ln-text)', marginBottom: 14, lineHeight: 1.4 }}>
        {question.question}
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
        {Array.from({ length: scale }, (_, i) => i + 1).map(n => (
          <button
            key={n}
            type="button"
            data-testid={`survey-rating-${n}`}
            onClick={() => onChange(n)}
            style={{
              width: 48, height: 48, borderRadius: 12, border: 'none',
              background: value === n ? 'var(--ln-cyan)' : 'var(--ln-surface-2)',
              color: value === n ? 'var(--ln-text-on-cyan)' : 'var(--ln-text-dim)',
              fontFamily: 'var(--ln-font-display)', fontSize: 15, fontWeight: 800,
              cursor: 'pointer', transition: 'background 120ms, color 120ms',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
            }}
          >
            {n}
          </button>
        ))}
      </div>
      {value != null && labels[value] && (
        <div style={{ textAlign: 'center', marginTop: 8, fontFamily: 'var(--ln-font-display)', fontSize: 14, letterSpacing: '0.08em', color: 'var(--ln-cyan)', textTransform: 'uppercase' }}>
          {labels[value]}
        </div>
      )}
    </div>
  )
}

function MultipleChoiceQuestion({ question, value, onChange }: { question: SurveyQuestion; value: string | undefined; onChange: (v: string) => void }) {
  return (
    <div>
      <div style={{ fontFamily: 'var(--ln-font-display)', fontSize: 14, color: 'var(--ln-text)', marginBottom: 12, lineHeight: 1.4 }}>
        {question.question}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {(question.choices ?? []).map(choice => (
          <button
            key={choice}
            type="button"
            data-testid="survey-choice"
            onClick={() => onChange(choice)}
            style={{
              padding: '10px 14px', minHeight: 44, borderRadius: 10, border: 'none', textAlign: 'left',
              background: value === choice ? 'var(--ln-cyan-soft)' : 'var(--ln-surface)',
              color: value === choice ? 'var(--ln-cyan-bright)' : 'var(--ln-text-dim)',
              fontFamily: 'var(--ln-font-body)', fontSize: 14, cursor: 'pointer',
              outline: value === choice ? '1px solid var(--ln-cyan-border)' : '1px solid var(--ln-hairline)',
              transition: 'background 100ms, color 100ms',
            }}
          >
            {choice}
          </button>
        ))}
      </div>
    </div>
  )
}

function OpenQuestion({ question, value, onChange }: { question: SurveyQuestion; value: string | undefined; onChange: (v: string) => void }) {
  return (
    <div>
      <div style={{ fontFamily: 'var(--ln-font-display)', fontSize: 14, color: 'var(--ln-text)', marginBottom: 12, lineHeight: 1.4 }}>
        {question.question}
      </div>
      <textarea
        data-testid="survey-open-response"
        value={value ?? ''}
        onChange={e => onChange(e.target.value)}
        rows={3}
        placeholder="Optional — type here..."
        style={{
          width: '100%', padding: '10px 12px', boxSizing: 'border-box',
          background: 'var(--ln-void)', border: '1px solid var(--ln-hairline)',
          borderRadius: 10, resize: 'none', outline: 'none',
          fontFamily: 'var(--ln-font-body)', fontSize: 14, color: 'var(--ln-text)', lineHeight: 1.5,
        }}
      />
    </div>
  )
}

export default function SurveySheet({ blockWhile: screenBlocked }: { blockWhile?: boolean }) {
  // An open Base callout holds the card back as well (SSL-649); both mount points get it from here.
  const calloutHeld = useSyncExternalStore(subscribeSurveyHold, isSurveyHeld, () => false)
  const blockWhile = !!screenBlocked || calloutHeld
  const [surveyKey, setSurveyKey] = useState<string | null>(null)
  const [survey, setSurvey] = useState<Survey | null>(null)
  const [qIndex, setQIndex] = useState(0)
  const [responses, setResponses] = useState<Responses>({})
  const [expanded, setExpanded] = useState(false)
  const [thanksVisible, setThanksVisible] = useState(false)
  const [portalReady, setPortalReady] = useState(false)
  const thanksTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingKeyRef = React.useRef<string | null>(null)
  const blockWhileRef = React.useRef(blockWhile)
  blockWhileRef.current = blockWhile

  const showSurvey = React.useCallback((key: string) => {
    if (!isSurveyRuntimeEnabled()) return
    const def = SURVEY_DEFS[key]
    if (!def) return
    setSurveyKey(key)
    setSurvey(def)
    setQIndex(0)
    setResponses({})
    setExpanded(false)
    setThanksVisible(false)
    if (thanksTimerRef.current) clearTimeout(thanksTimerRef.current)
    trackSurveyShown(key)
  }, [])

  // Receive survey events; defer if a popup/coach/territory overlay is blocking
  useEffect(() => {
    const handler = (e: Event) => {
      const { surveyKey: key } = (e as CustomEvent<{ surveyKey: string }>).detail
      const def = SURVEY_DEFS[key]
      if (!def) return
      if (blockWhileRef.current) {
        pendingKeyRef.current = key
        return
      }
      showSurvey(key)
    }
    window.addEventListener('landnam:survey', handler)
    return () => window.removeEventListener('landnam:survey', handler)
  }, [showSurvey])

  useEffect(() => {
    if (!isSurveyRuntimeEnabled()) return
    const testWindow = window as SurveyTestWindow
    testWindow.__landnamTriggerSurvey = showSurvey
    return () => {
      delete testWindow.__landnamTriggerSurvey
    }
  }, [showSurvey])

  // When all overlays clear, show any deferred survey
  useEffect(() => {
    if (blockWhile || !pendingKeyRef.current || surveyKey) return
    const key = pendingKeyRef.current
    pendingKeyRef.current = null
    const def = SURVEY_DEFS[key]
    if (!def) return
    setTimeout(() => {
      showSurvey(key)
    }, 800)
  }, [blockWhile, surveyKey, showSurvey])

  useEffect(() => () => {
    if (thanksTimerRef.current) clearTimeout(thanksTimerRef.current)
  }, [])

  // Keep survey UI in the viewport coordinate space. Several game scenes use
  // transformed/clipped canvases, which otherwise move absolute overlays offscreen.
  useEffect(() => setPortalReady(true), [])

  // A coach callout or popup that opens after the card is up would sit over it (hiding SKIP), so the card waits.
  // Its state is kept, and it comes back when the overlay clears.
  const showSheet = !!survey && !!surveyKey && !blockWhile
  if (!portalReady || (!showSheet && (!thanksVisible || blockWhile))) return null

  const question = survey?.questions[qIndex]
  const currentValue = question ? responses[question.id] : undefined
  const isLast = !!survey && qIndex >= survey.questions.length - 1
  const canAdvance = question?.type === 'open' || currentValue != null

  function handleSetResponse(value: string | number) {
    if (!question) return
    setResponses(r => ({ ...r, [question.id]: value }))
  }

  function handleNext() {
    if (!isLast) {
      setQIndex(i => i + 1)
    } else {
      submitSurveyResponse(surveyKey!, responses)
      setSurveyKey(null)
      setSurvey(null)
      setThanksVisible(true)
      onSurveyDismissed()
      if (thanksTimerRef.current) clearTimeout(thanksTimerRef.current)
      thanksTimerRef.current = setTimeout(() => setThanksVisible(false), 1800)
    }
  }

  function handleSkip() {
    setSurveyKey(null)
    setSurvey(null)
    setThanksVisible(false)
    onSurveyDismissed()
  }

  return createPortal((
    <>
    {showSheet && !expanded && <aside data-testid="survey-prompt" className="survey-prompt" aria-label="Quick question">
      <span>Quick question</span>
      <button type="button" onClick={() => setExpanded(true)}>Answer</button>
      <button type="button" onClick={handleSkip}>Not now</button>
    </aside>}
    {showSheet && expanded && <aside data-testid="survey-sheet" className="survey-sheet" aria-label="Quick question" style={{
      pointerEvents: 'auto',
      background: 'var(--ln-panel)', border: '2px solid var(--ln-cyan-border)',
      padding: '16px 16px 24px', boxShadow: 'var(--ln-shadow-panel)',
    }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ fontFamily: 'var(--ln-font-display)', fontSize: 14, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--ln-cyan)', textTransform: 'uppercase' }}>
            Quick question {survey.questions.length > 1 ? `${qIndex + 1} / ${survey.questions.length}` : ''}
          </div>
          <button type="button" onClick={handleSkip} style={{ background: 'none', border: 'none', color: 'var(--ln-text-muted)', fontFamily: 'var(--ln-font-display)', fontSize: 14, letterSpacing: '0.08em', cursor: 'pointer', minWidth: 44, minHeight: 44, margin: '-12px -8px -12px 0', padding: '0 8px' }}>
            SKIP
          </button>
        </div>

        {question ? (
          <>
            {question.type === 'rating' && (
              <div data-testid="survey-question" data-question-id={question.id} data-question-type={question.type}>
                <RatingQuestion question={question} value={currentValue as number | undefined} onChange={handleSetResponse} />
              </div>
            )}
            {question.type === 'multiple_choice' && (
              <div data-testid="survey-question" data-question-id={question.id} data-question-type={question.type}>
                <MultipleChoiceQuestion question={question} value={currentValue as string | undefined} onChange={handleSetResponse} />
              </div>
            )}
            {question.type === 'open' && (
              <div data-testid="survey-question" data-question-id={question.id} data-question-type={question.type}>
                <OpenQuestion question={question} value={currentValue as string | undefined} onChange={handleSetResponse} />
              </div>
            )}

            <button
              type="button"
              data-testid="survey-next"
              onClick={handleNext}
              disabled={!canAdvance}
              style={{
                marginTop: 16, width: '100%', minHeight: 44, padding: 13, borderRadius: 10, border: 'none',
                background: canAdvance ? 'var(--ln-cyan)' : 'var(--ln-surface-2)',
                color: canAdvance ? 'var(--ln-text-on-cyan)' : 'var(--ln-text-muted)',
                fontFamily: 'var(--ln-font-display)', fontSize: 14, fontWeight: 800,
                letterSpacing: '0.14em', textTransform: 'uppercase',
                cursor: canAdvance ? 'pointer' : 'not-allowed',
                transition: 'background 150ms, color 150ms',
              }}
            >
              {isLast ? 'Send' : 'Next'}
            </button>
          </>
        ) : null}
    </aside>}
    {thanksVisible && !blockWhile && <p className="survey-thanks" data-testid="survey-thanks" role="status" aria-live="polite">Thanks — that helps a lot.</p>}
    </>
  ), document.body)
}
