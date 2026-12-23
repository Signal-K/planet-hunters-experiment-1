import { describe, expect, it } from 'vitest'
import { cargoUnits, holdRoom, holdRoomMessage } from './deliveryHold'

describe('site delivery hold rules', () => {
  it('counts only positive numeric units', () => {
    expect(cargoUnits(undefined)).toBe(0)
    expect(cargoUnits({ silica: 4, glass: 0, bad: -2 })).toBe(4)
    expect(cargoUnits({ 'iron-plate': 4, silica: 4, titanium: 2 })).toBe(10)
  })

  it('fits the full 10-unit kit in an empty 10-unit hold, including exact capacity', () => {
    const room = holdRoom({ cargo: {}, capacity: 10, additions: { aluminium: 4, silicon: 4, nickel: 2 }, declaredUsed: 0 })
    expect(room).toEqual({ used: 0, capacity: 10, added: 10, free: 10, overflow: 0, fits: true })
    expect(holdRoomMessage(room, 10)).toBe('Site rover hold 0/10. The 10-unit kit fits.')
  })

  it('refuses a kit when existing site stock fills the hold, and explains the overflow', () => {
    const room = holdRoom({ cargo: { silica: 4 }, capacity: 10, additions: { aluminium: 4, silicon: 4, nickel: 2 }, declaredUsed: 4 })
    expect(room.fits).toBe(false)
    expect(room.overflow).toBe(4)
    expect(holdRoomMessage(room, 10)).toBe('Site rover hold has 4/10 units. The 10-unit kit needs 4 more space.')
  })

  it('rejects inconsistent snapshots and invalid capacities', () => {
    expect(holdRoom({ cargo: { silica: 2 }, capacity: 10, declaredUsed: 4 }).fits).toBe(false)
    expect(holdRoom({ cargo: {}, capacity: 0, additions: { silica: 1 } }).fits).toBe(false)
    expect(holdRoom({ cargo: {}, capacity: Number.NaN, additions: {} }).fits).toBe(false)
  })
})
