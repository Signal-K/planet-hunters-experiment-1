import { describe, expect, it } from 'vitest'
import { reconcileOutpostStatus } from './outpost-status'

describe('outpost status reconciliation', () => {
  it('clears a stale glass rejection when the field already has a powered foundation', () => {
    expect(reconcileOutpostStatus({
      status: 'Could not make glass. Need recipe materials and energy.', glassUnits: 0,
      hasFrame: true, hasPower: true, habitatPowered: true, habitatReady: false, frameProgress: 0.4,
    })).toBe('Habitat construction continuing · 40% complete.')
  })

  it('does not call an installed but disconnected array online', () => {
    expect(reconcileOutpostStatus({
      status: 'Powering habitat…', glassUnits: 0, hasFrame: true, hasPower: true,
      habitatPowered: false, habitatReady: false, frameProgress: 0.3,
    })).toContain('no power')
  })

  it('uses the saved completion state after a partial build resumes', () => {
    expect(reconcileOutpostStatus({
      status: 'Could not make glass. Need recipe materials and energy.', glassUnits: 0,
      hasFrame: true, hasPower: true, habitatPowered: false, habitatReady: true, frameProgress: 1,
    })).toBe('Habitat complete · saving field…')
  })
})
