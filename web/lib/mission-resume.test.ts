import { describe, expect, it } from 'vitest'
import { missionResumeScreen } from './mission-resume'

describe('missionResumeScreen', () => {
  it('keeps a genuinely travelling run in transit', () => {
    expect(missionResumeScreen({ missionPhase: 'transit', arrivalAt: 2_000 }, 1_000)).toBe('flight')
  })

  it('runs the arrival transition for an elapsed outward flight', () => {
    expect(missionResumeScreen({ missionPhase: 'transit', arrivalAt: 500 }, 1_000)).toBe('flight')
  })

  it('resumes a run saved mid-survey (survey removed) on the mining surface', () => {
    expect(missionResumeScreen({ missionPhase: 'survey' as never })).toBe('mining')
  })

  it('does not bypass delivery or return arrival side effects', () => {
    expect(missionResumeScreen({ missionPhase: 'transit', arrivalAt: 500, headingToDelivery: true }, 1_000)).toBe('flight')
    expect(missionResumeScreen({ missionPhase: 'transit', arrivalAt: 500, returningToEarth: true }, 1_000)).toBe('flight')
  })
})
