import { describe, expect, it } from 'vitest'
import { isReviewableTessSubject, toTessCandidate } from './tess-candidates'

const curve = JSON.stringify([{ x: 0.1, y: 1 }, { x: 0.4, y: 0.998 }, { x: 0.7, y: 1 }])
const base = {
  id: 'subj-1',
  subject_type: 'transit',
  gold_label: '',
  consensus: '',
  is_calibration: false,
  toi_id: 'TOI 1077.01',
  tic_id: '123456',
  period_days: 4.2,
  lightcurve_points: curve,
}

describe('reviewable TESS subjects', () => {
  it('accepts an open, non-calibration transit subject that carries a real light curve', () => {
    expect(isReviewableTessSubject(base)).toBe(true)
    const candidate = toTessCandidate(base)
    expect(candidate.toi).toBe('TOI 1077.01')
    expect(candidate.lightcurvePoints?.length).toBe(3)
  })

  it('rejects calibration rows even when consensus and gold label are open', () => {
    expect(isReviewableTessSubject({ ...base, is_calibration: true })).toBe(false)
  })

  it('rejects rows without enough finite light-curve points to plot', () => {
    expect(isReviewableTessSubject({ ...base, lightcurve_points: '' })).toBe(false)
    expect(isReviewableTessSubject({ ...base, lightcurve_points: '[]' })).toBe(false)
    expect(isReviewableTessSubject({ ...base, lightcurve_points: [{ x: 0.1, y: 'nope' }, { x: 0.2, y: 1 }] })).toBe(false)
    expect(isReviewableTessSubject({ ...base, lightcurve_points: [{ x: 0.1, y: 1 }, { x: 0.2, y: 0.999 }] })).toBe(true)
  })

  it('keeps settled consensus and flagged dispositions out of the pool', () => {
    expect(isReviewableTessSubject({ ...base, consensus: 'planet' })).toBe(false)
    expect(isReviewableTessSubject({ ...base, gold_label: 'not_planet' })).toBe(false)
    expect(isReviewableTessSubject({ ...base, tfopwg_disp: 'FP' })).toBe(false)
  })

  it('does not invent sector, constellation or signal-to-noise values the row does not have', () => {
    const live = toTessCandidate({ id: 'live-1', subject_type: 'transit', toi_id: 'TOI 1007.01', tic_id: '99', period_days: 6.1, lightcurve_points: curve })
    expect(live.sector).toBe('')
    expect(live.constellation).toBe('')
    expect(live.signalToNoise).toBe(0)
    const full = toTessCandidate({ ...base, sectors: 'Sector 14', constellation: 'Cygnus', snr: 18.4 })
    expect(full.sector).toBe('Sector 14')
    expect(full.constellation).toBe('Cygnus')
    expect(full.signalToNoise).toBe(18.4)
  })
})
