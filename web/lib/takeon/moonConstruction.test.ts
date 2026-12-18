import { describe, expect, it } from 'vitest'
import { glassFusionLocked } from './moonConstruction'

const delivered = { silicaPerGlass: 2, powerSilica: 2, deliveredOnly: true }

describe('outpost glass fusion guard', () => {
  it('allows the first glass and reserves the silica needed by the solar array', () => {
    expect(glassFusionLocked({ ...delivered, silica: 4, hasPower: false })).toBe(false)
    expect(glassFusionLocked({ ...delivered, silica: 2, hasPower: false })).toBe(true)
    expect(glassFusionLocked({ ...delivered, silica: 0, hasPower: false })).toBe(false)
  })

  it('stops blocking once solar power is built or when the field can mine more silica', () => {
    expect(glassFusionLocked({ ...delivered, silica: 2, hasPower: true })).toBe(false)
    expect(glassFusionLocked({ ...delivered, silica: 2, hasPower: false, deliveredOnly: false })).toBe(false)
  })
})
