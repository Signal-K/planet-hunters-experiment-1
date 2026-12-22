import { describe, expect, it } from 'vitest'
import { glassFusionLocked, outpostCargoLabel } from './moonConstruction'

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

describe('outpost cargo labels', () => {
  it('keeps the delivered kit names for a delivered field', () => {
    expect(outpostCargoLabel('iron-plate', true)).toBe('Aluminium')
    expect(outpostCargoLabel('silica', true)).toBe('Silicon')
    expect(outpostCargoLabel('titanium', true)).toBe('Nickel')
    expect(outpostCargoLabel('glass', true)).toBe('Glass')
  })

  it('uses the local mine names when the field can drill its own materials', () => {
    expect(outpostCargoLabel('iron-plate', false)).toBe('iron plate')
    expect(outpostCargoLabel('silica', false)).toBe('silica')
    expect(outpostCargoLabel('titanium', false)).toBe('titanium')
  })
})
