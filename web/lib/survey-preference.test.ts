import { afterEach, describe, expect, it, vi } from 'vitest'
import { enqueueSurvey, onSurveyDismissed, setSurveyOptIn, surveyOptedIn } from './surveys'

describe('optional survey interruptions', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  it('starts off and permits at most one queued question per day after opting in', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-04T12:00:00Z'))
    vi.stubEnv('NODE_ENV', 'production')
    const browser = new EventTarget()
    const values = new Map<string, string>()
    vi.stubGlobal('window', browser)
    vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) })
    const received: string[] = []
    browser.addEventListener('landnam:survey', event => received.push((event as CustomEvent).detail.surveyKey))

    expect(surveyOptedIn()).toBe(false)
    enqueueSurvey('lnm_m1_complete', 0)
    vi.runAllTimers()
    expect(received).toEqual([])

    setSurveyOptIn(true)
    enqueueSurvey('lnm_m1_complete', 0)
    enqueueSurvey('lnm_m2_rating', 0)
    vi.runAllTimers()
    expect(received).toEqual(['lnm_m1_complete'])
    onSurveyDismissed()
    enqueueSurvey('lnm_m2_rating', 0)
    vi.runAllTimers()
    expect(received).toHaveLength(1)

    vi.advanceTimersByTime(24 * 60 * 60 * 1000)
    enqueueSurvey('lnm_m2_rating', 0)
    vi.runAllTimers()
    expect(received).toEqual(['lnm_m1_complete', 'lnm_m2_rating'])
    onSurveyDismissed()
    setSurveyOptIn(false)
    vi.runAllTimers()
    expect(surveyOptedIn()).toBe(false)
  })
})
