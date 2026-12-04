import { captureGameEvent, initPostHog, posthog } from '@/lib/posthog'
import { pbShared } from '@/lib/pb'
import { queueCreate } from '@/lib/offline/pbOutbox'
import { SURVEY_DEFS, type Survey, } from '@/lib/survey-defs'

export { SURVEY_DEFS, type Survey, type SurveyQuestion } from '@/lib/survey-defs'

type SurveyResponseValue = string | number
type SurveyResponses = Record<string, SurveyResponseValue>

const SHOWN_STORAGE_KEY = 'landnam-surveys-shown'
const SURVEY_OPT_IN_KEY = 'landnam-survey-opt-in'
const LAST_SURVEY_KEY = 'landnam-survey-last-shown'
const SURVEY_INTERVAL_MS = 24 * 60 * 60 * 1000

/** Optional questions are off until the player explicitly enables them on this device. */
export function surveyOptedIn(): boolean {
  if (typeof window === 'undefined') return false
  try { return localStorage.getItem(SURVEY_OPT_IN_KEY) === 'yes' } catch { return false }
}

export function setSurveyOptIn(enabled: boolean) {
  if (typeof window === 'undefined') return
  try { localStorage.setItem(SURVEY_OPT_IN_KEY, enabled ? 'yes' : 'no') } catch { /* Remain opted out if storage is unavailable. */ }
  window.dispatchEvent(new Event('landnam:survey-preference'))
}

export function isSurveyRuntimeEnabled(): boolean {
  return process.env.NODE_ENV === 'production'
}

function getShownSurveys(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    const raw = localStorage.getItem(SHOWN_STORAGE_KEY)
    return new Set(raw ? JSON.parse(raw) : [])
  } catch {
    return new Set()
  }
}

function markSurveyShown(surveyKey: string) {
  if (typeof window === 'undefined') return
  const shown = getShownSurveys()
  shown.add(surveyKey)
  localStorage.setItem(SHOWN_STORAGE_KEY, JSON.stringify([...shown]))
}

const surveyQueue: string[] = []
let queueDispatching = false

function tryDispatch() {
  if (queueDispatching || surveyQueue.length === 0) return
  if (!surveyOptedIn()) { surveyQueue.length = 0; return }
  try {
    if (Date.now() - Number(localStorage.getItem(LAST_SURVEY_KEY) || 0) < SURVEY_INTERVAL_MS) {
      surveyQueue.length = 0
      return
    }
    localStorage.setItem(LAST_SURVEY_KEY, String(Date.now()))
  } catch { surveyQueue.length = 0; return }
  const key = surveyQueue.shift()!
  // Milestone events often arrive together. Keep only one question rather
  // than interrupting the player with an old backlog on subsequent days.
  surveyQueue.length = 0
  markSurveyShown(key)
  queueDispatching = true
  window.dispatchEvent(new CustomEvent('landnam:survey', { detail: { surveyKey: key } }))
}

// Gap before the next queued survey is allowed to appear. Several surveys
// can legitimately queue back-to-back (e.g. M1-complete + progression-feel +
// M2's client-pick all landing within a few seconds of each other) —
// without a real gap they'd stack into a rapid-fire interrogation the moment
// the player reaches a quiet screen. This spaces them out instead.
const NEXT_SURVEY_GAP_MS = 60_000

export function onSurveyDismissed() {
  queueDispatching = false
  setTimeout(tryDispatch, NEXT_SURVEY_GAP_MS)
}

export function enqueueSurvey(surveyKey: string, delayMs = 1800) {
  if (!isSurveyRuntimeEnabled() || !surveyOptedIn()) return
  const def = SURVEY_DEFS[surveyKey]
  if (!def) return
  if (getShownSurveys().has(surveyKey)) return
  if (surveyQueue.includes(surveyKey)) return
  surveyQueue.push(surveyKey)
  setTimeout(tryDispatch, delayMs)
}

const ONBOARDING_MISSION_ID: Record<string, string> = {
  lnm_m1_complete: 'm1',
  // Split 2026-08-27 (KES-262) — one 4-question m2/m3 survey each became 4
  // single-question surveys; all still bucket under the same milestone id.
  lnm_m2_mission_choice: 'm2',
  lnm_m2_rocket_clarity: 'm2',
  lnm_m2_rating: 'm2',
  lnm_m2_freetext: 'm2',
  lnm_m3_transport_clarity: 'm3',
  lnm_m3_client_choice: 'm3',
  lnm_m3_rating: 'm3',
  lnm_m3_freetext: 'm3',
  lnm_end_of_content: 'end_of_content',
}

function storeSurveyInPb(missionId: string, responses: SurveyResponses, dismissed: boolean) {
  if (typeof window === 'undefined') return
  const userId = pbShared.authStore.record?.id ?? null
  const ratingVal = Object.values(responses).find(v => typeof v === 'number')
  const textVals = Object.values(responses).filter(v => typeof v === 'string')
  const freetext = textVals.find(v => (v as string).length > 10) ?? null
  const optionChoice = textVals.find(v => (v as string).length <= 80) ?? null
  queueCreate('onboarding_feedback', {
    user_id: userId ?? '',
    mission_id: missionId,
    rating: ratingVal ?? null,
    freetext: freetext ?? null,
    option_choice: optionChoice ?? null,
    dismissed,
  })
}

function createSurveySubmissionId(surveyId: string) {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${surveyId}-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function buildPostHogSurveyPayload(def: Survey, responses: SurveyResponses) {
  const responsePayload: Record<string, SurveyResponseValue> = {}
  const questions = def.questions.map((q, i) => {
    const value = responses[q.id]
    if (value != null) {
      responsePayload[`$survey_response_${q.id}`] = value
      responsePayload[i === 0 ? '$survey_response' : `$survey_response_${i}`] = value
    }
    return {
      id: q.id,
      question: q.question,
      response: value,
    }
  })

  return {
    $survey_id: def.id,
    $survey_name: def.name,
    $survey_completed: true,
    $survey_submission_id: createSurveySubmissionId(def.id),
    $survey_questions: questions,
    ...responsePayload,
  }
}

export function submitSurveyResponse(surveyKey: string, responses: SurveyResponses) {
  const def = SURVEY_DEFS[surveyKey]
  if (!def) return
  initPostHog()
  const payload = buildPostHogSurveyPayload(def, responses)
  const fallbackCapture = () => captureGameEvent('survey sent', payload)

  fetch('/api/surveys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload, distinctId: posthog.get_distinct_id?.() }),
    keepalive: true,
  }).then(response => {
    if (!response.ok) fallbackCapture()
  }).catch(fallbackCapture)

  const missionId = ONBOARDING_MISSION_ID[surveyKey]
  if (missionId) {
    storeSurveyInPb(missionId, responses, false)
    const values = Object.values(responses)
    const rating = (values.find(v => typeof v === 'number') as number | undefined) ?? null
    const textVals = values.filter((v): v is string => typeof v === 'string')
    const freetext = textVals.find(v => v.length > 80) ?? null
    const choice = textVals.find(v => v.length <= 80) ?? null
    fetch('/api/milestone-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        surveyKey,
        surveyName: def.name,
        milestone: missionId,
        rating,
        choice,
        freetext,
        userId: pbShared.authStore.record?.id ?? null,
      }),
    }).catch(() => {})
  }
}

export function trackSurveyShown(surveyKey: string) {
  if (!isSurveyRuntimeEnabled()) return
  const def = SURVEY_DEFS[surveyKey]
  if (!def) return
  initPostHog()
  captureGameEvent('survey shown', { $survey_id: def.id, $survey_name: def.name })
}

const REPEAT_SURVEY_FLAG = 'landnam-repeat-mission-surveys'
const MILESTONE_SURVEY_FLAG = 'landnam-milestone-survey-variant'

// Post-mission surveys (friction, mining feel, client pick, rover clarity)
// only reach this cohort once a player is past their first-ever mission —
// that first mission always gets the full set (it's everyone's first
// encounter with the mechanic), but showing the same survey family after
// every later mission stalls progress, so later missions are gated to a
// PostHog-controlled slice of players.
export function isRepeatSurveyEligible(): boolean {
  if (typeof window === 'undefined') return false
  initPostHog()
  return posthog.isFeatureEnabled(REPEAT_SURVEY_FLAG) === true
}

// M2 and M3 completion feedback is split between players instead of
// showing both to everyone — the 'm2' cohort only ever sees the M2
// survey, the 'm3' cohort only ever sees the M3 survey. Defaults to 'm2'
// if the flag hasn't loaded yet.
export function getMilestoneSurveyVariant(): 'm2' | 'm3' {
  if (typeof window === 'undefined') return 'm2'
  initPostHog()
  return posthog.getFeatureFlag(MILESTONE_SURVEY_FLAG) === 'm3' ? 'm3' : 'm2'
}
