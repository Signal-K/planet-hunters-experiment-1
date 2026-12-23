import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, mergeRemoteState, normalizeState, type PartialSave } from '@/lib/game-state'
import { SCAN_PATCH_MAX, TOTAL_FIELDS, fieldCentre, fieldId, freshScanFields, landmarkNear, mappedCount, markMapped, mergeSkyMaps, raDelta, scanFieldIds, wrapRa, type SkyMap } from './sky-map'
import { pointTelescope, saturnSectorName, telescopesNeedingPointing, type TelescopeAim } from './paths'

describe('sky map', () => {
  it('cuts the whole sky into 288 fields and wraps right ascension', () => {
    expect(TOTAL_FIELDS).toBe(288)
    expect(wrapRa(-10)).toBe(350)
    expect(wrapRa(370)).toBe(10)
    expect(raDelta(350, 10)).toBe(-20)
    expect(fieldId({ ra: 359.9, dec: 89.9 })).toBe('23_11')
    expect(fieldId({ ra: 0, dec: -90 })).toBe('0_0')
  })

  it('every field has a centre that falls back in the same field', () => {
    for (let r = 0; r < 24; r++) for (let d = 0; d < 12; d++) {
      const id = `${r}_${d}`
      const c = fieldCentre(id)!
      expect(fieldId(c)).toBe(id)
    }
    expect(fieldCentre('99_1')).toBeNull()
  })

  it('keeps the first record of a field and merges maps by the earlier week', () => {
    const a = markMapped(undefined, { ra: 10, dec: 10 }, '2026-11-02', 'transit')
    expect(markMapped(a, { ra: 11, dec: 11 }, '2026-11-09', 'deep-space')).toBe(a)
    const merged = mergeSkyMaps(a, { [fieldId({ ra: 10, dec: 10 })]: { week: '2026-10-26', instrument: 'transit' }, '5_5': { week: '2026-11-02', instrument: 'transit' } })!
    expect(mappedCount(merged)).toBe(10)
    expect(merged[fieldId({ ra: 10, dec: 10 })].week).toBe('2026-10-26')
  })

  it('maps a 3 by 3 patch of fields around the aim, wrapping right ascension and clipping at the poles', () => {
    expect(SCAN_PATCH_MAX).toBe(9)
    const patch = scanFieldIds({ ra: 120, dec: -40 })
    expect(patch).toHaveLength(9)
    expect(new Set(patch).size).toBe(9)
    const edge = scanFieldIds({ ra: 1, dec: 0 })
    expect(edge).toHaveLength(9)
    expect(edge).toContain('23_6')
    expect(edge).toContain('0_6')
    expect(edge).toContain('1_6')
    expect(scanFieldIds({ ra: 37.95, dec: 89.3 })).toHaveLength(6)
    expect(scanFieldIds({ ra: 0, dec: -90 })).toHaveLength(6)
  })

  it('a repeat scan adds only fresh fields and keeps each field first week', () => {
    const first = markMapped(undefined, { ra: 120, dec: -40 }, '2026-11-02', 'transit')
    expect(freshScanFields(first!, { ra: 125, dec: -38 })).toEqual([])
    expect(markMapped(first, { ra: 125, dec: -38 }, '2026-11-09', 'transit')).toBe(first)
    const shifted = { ra: 135, dec: -40 }
    expect(freshScanFields(first!, shifted)).toEqual(['10_2', '10_3', '10_4'])
    const second = markMapped(first, shifted, '2026-11-09', 'transit')
    expect(mappedCount(second)).toBe(12)
    expect(second['9_3'].week).toBe('2026-11-02')
    expect(second['10_3'].week).toBe('2026-11-09')
  })

  it('finds a landmark only when the aim is close to one', () => {
    expect(landmarkNear({ ra: 291, dec: 44 })?.id).toBe('cygnus')
    expect(landmarkNear({ ra: 150, dec: -30 })).toBeNull()
  })

  it('a weekly lock stores where the telescope looked and scans the patch around that field, once per telescope', () => {
    const player: { telescopeAim?: TelescopeAim; skyMap?: SkyMap } = {}
    const locked = pointTelescope(player, 'transit', Date.parse('2026-11-04T12:00:00Z'), { ra: 120, dec: -40 })
    expect(locked.telescopeAim?.transit?.aim).toEqual({ ra: 120, dec: -40 })
    const scanned = Object.keys(locked.skyMap ?? {})
    expect(scanned).toHaveLength(SCAN_PATCH_MAX)
    expect(scanned).toContain(fieldId({ ra: 120, dec: -40 }))
    expect(scanned.every(id => locked.skyMap?.[id]?.week === '2026-11-02')).toBe(true)
    expect(pointTelescope(locked, 'transit', Date.parse('2026-11-05T12:00:00Z'), { ra: 5, dec: 5 })).toBe(locked)
    // Another telescope can still be pointed the same week, and the next Monday asks again.
    expect(pointTelescope(locked, 'deep-space', Date.parse('2026-11-05T12:00:00Z'), { ra: 5, dec: 5 })).not.toBe(locked)
    expect(pointTelescope(locked, 'transit', Date.parse('2026-11-10T12:00:00Z'), { ra: 5, dec: 5 })).not.toBe(locked)
  })

  it('replaces a same-week lock that has no sky position yet, then keeps the new lock', () => {
    const now = Date.parse('2026-11-04T12:00:00Z')
    const legacy: { telescopeAim?: TelescopeAim; skyMap?: SkyMap } = { telescopeAim: { transit: { week: '2026-11-02', sector: 'band' } } }
    const locked = pointTelescope(legacy, 'transit', now, { ra: 291, dec: 44 })
    expect(locked.telescopeAim?.transit).toEqual({ week: '2026-11-02', aim: { ra: 291, dec: 44 } })
    expect(locked.skyMap?.[fieldId({ ra: 291, dec: 44 })]).toEqual({ week: '2026-11-02', instrument: 'transit' })
    expect(pointTelescope(locked, 'transit', now, { ra: 5, dec: 5 })).toBe(locked)
  })

  it('a Saturn lock keeps the sector for the week and names it only that week', () => {
    const now = Date.parse('2026-11-04T12:00:00Z')
    const locked = pointTelescope<{ telescopeAim?: TelescopeAim }>({}, 'saturn', now, undefined, 'band')
    expect(locked.telescopeAim?.saturn?.sector).toBe('band')
    expect(saturnSectorName(locked, now)).toBe('Storm band')
    expect(saturnSectorName(locked, Date.parse('2026-11-10T12:00:00Z'))).toBeNull()
    expect(saturnSectorName({}, now)).toBeNull()
  })

  it('asks for a telescope to be pointed only when it is online and not yet pointed this week', () => {
    const online = { explorationUnlocked: true, transitSatelliteLaunchedAt: 1 }
    const now = Date.parse('2026-11-04T12:00:00Z')
    expect(telescopesNeedingPointing({}, now)).toEqual([])
    expect(telescopesNeedingPointing(online, now)).toEqual(['transit'])
    expect(telescopesNeedingPointing(pointTelescope<typeof online & { telescopeAim?: TelescopeAim }>(online, 'transit', now, { ra: 1, dec: 1 }), now)).toEqual([])
    expect(telescopesNeedingPointing(pointTelescope<typeof online & { telescopeAim?: TelescopeAim }>(online, 'transit', now, { ra: 1, dec: 1 }), Date.parse('2026-11-10T12:00:00Z'))).toEqual(['transit'])
  })
  it('keeps each instrument lock through a saved reload and a stale reconnect, then asks again next week', () => {
    const now = Date.parse('2026-11-18T12:00:00Z')
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 5, placed: ['surface-silo'], transitSatelliteLaunchedAt: 1, deepSpaceTelescopeBuilt: true }
    const space = pointTelescope(player, 'transit', now, { ra: 10, dec: 20 })
    expect(telescopesNeedingPointing(space, now)).toEqual(['deep-space'])
    const both = pointTelescope(space, 'deep-space', now, { ra: 120, dec: -40 })
    const saved = normalizeState(JSON.parse(JSON.stringify({ ...DEFAULT_STATE, screen: 'hub', player: both })) as PartialSave)
    const reconnected = mergeRemoteState(saved, { player: space })
    expect(telescopesNeedingPointing(reconnected.player, now)).toEqual([])
    expect(reconnected.player.telescopeAim?.['deep-space']?.aim).toEqual({ ra: 120, dec: -40 })
    expect(telescopesNeedingPointing(reconnected.player, Date.parse('2026-11-23T12:00:00Z'))).toEqual(['transit', 'deep-space'])
  })

})
