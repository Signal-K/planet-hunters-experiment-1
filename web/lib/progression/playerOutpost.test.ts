import { describe, expect, it, vi } from 'vitest'
import { clientContractsUnlocked, commitFirstOutpostGate, habitatConstructionStep } from './playerOutpost'

describe('first outpost client gate', () => {
  it('keeps clients locked without a persisted habitat timestamp', () => {
    expect(clientContractsUnlocked({})).toBe(false)
    expect(clientContractsUnlocked({ firstOutpostPlacedAt: 0 })).toBe(false)
    expect(clientContractsUnlocked({ firstOutpostPlacedAt: Number.NaN })).toBe(false)
  })

  it('opens clients after the completed habitat has been verified and timestamped', () => {
    expect(clientContractsUnlocked({ firstOutpostPlacedAt: 1_797_000_000_000 })).toBe(true)
  })

  it('requires foundation, habitat selection, and power before a habitat can finish', () => {
    expect(habitatConstructionStep({ hasFrame: false, selected: false, hasPower: false, complete: false })).toBe('foundation')
    expect(habitatConstructionStep({ hasFrame: true, selected: false, hasPower: false, complete: false })).toBe('choose-habitat')
    expect(habitatConstructionStep({ hasFrame: true, selected: true, hasPower: false, complete: false })).toBe('power-habitat')
    expect(habitatConstructionStep({ hasFrame: true, selected: true, hasPower: true, complete: false })).toBe('completing-habitat')
    expect(habitatConstructionStep({ hasFrame: true, selected: true, hasPower: true, complete: true })).toBe('complete')
  })

  it('does not unlock clients when either durable save is pending or failed', async () => {
    const accountSave = vi.fn(async () => true)
    expect(await commitFirstOutpostGate(async () => false, accountSave)).toBe(false)
    expect(accountSave).not.toHaveBeenCalled()
    expect(await commitFirstOutpostGate(async () => true, async () => false)).toBe(false)
  })

  it('opens the gate only after both the field and player record are confirmed', async () => {
    const commits: string[] = []
    expect(await commitFirstOutpostGate(async () => { commits.push('field'); return true }, async () => { commits.push('account'); return true })).toBe(true)
    expect(commits).toEqual(['field', 'account'])
  })
})
