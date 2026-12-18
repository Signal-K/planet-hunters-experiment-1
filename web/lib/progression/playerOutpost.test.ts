import { describe, expect, it, vi } from 'vitest'
import { clientContractsUnlocked, commitFirstOutpostGate, FIRST_OUTPOST_CLIENT_GRANT, FIRST_OUTPOST_CLIENT_GRANT_ID, foundationBuildEnabled, habitatConstructionStep, outpostMiningFailureHint, withFirstOutpostClientGrant, withFirstOutpostPlaced, withFirstOutpostSupplyKit } from './playerOutpost'
import { DEFAULT_STATE } from '@/lib/game-state'
import type { GameState } from '@/lib/game-types'

function freshState(): GameState {
  return {
    ...structuredClone(DEFAULT_STATE),
    syncLedger: null,
    player: { ...structuredClone(DEFAULT_STATE.player), francs: 2_800_000, firstOutpostPlacedAt: undefined, outposts: {} },
  }
}

describe('first outpost client gate', () => {
  it('keeps legacy construction available and gates standalone foundations on delivered stock', () => {
    expect(foundationBuildEnabled({ shipmentGate: false, shipmentRecorded: false, materialsReady: false })).toBe(true)
    expect(foundationBuildEnabled({ shipmentGate: true, shipmentRecorded: false, materialsReady: true })).toBe(false)
    expect(foundationBuildEnabled({ shipmentGate: true, shipmentRecorded: true, materialsReady: false })).toBe(false)
    expect(foundationBuildEnabled({ shipmentGate: true, shipmentRecorded: true, materialsReady: true })).toBe(true)
  })
  it('keeps clients locked without a persisted habitat timestamp', () => {
    expect(clientContractsUnlocked({})).toBe(false)
    expect(clientContractsUnlocked({ firstOutpostPlacedAt: 0 })).toBe(false)
    expect(clientContractsUnlocked({ firstOutpostPlacedAt: Number.NaN })).toBe(false)
  })

  it('opens clients after the completed habitat has been verified and timestamped', () => {
    expect(clientContractsUnlocked({ firstOutpostPlacedAt: 1_797_000_000_000 })).toBe(true)
  })

  it('tops up an existing landed save once and stops after the first outpost', () => {
    const landed = { stash: { iron: 3 }, landedSites: { mars: { landedAt: 1, zone: 'prime' as const } } }
    const topped = withFirstOutpostSupplyKit(landed, 123)
    expect(topped.stash).toEqual({ iron: 3, aluminium: 4, silicon: 4, nickel: 2 })
    expect(topped.firstOutpostKitGrantedAt).toBe(123)
    const spent = { ...topped, stash: { iron: 3, aluminium: 0, silicon: 0, nickel: 0 } }
    expect(withFirstOutpostSupplyKit(spent, 456)).toBe(spent)
    const built = withFirstOutpostSupplyKit({ ...landed, firstOutpostPlacedAt: 9 }, 789)
    expect(built.stash).toEqual({ iron: 3 })
    expect(built.firstOutpostKitGrantedAt).toBeUndefined()
  })

  it('tops up partial stash, legacy landings and skips built outposts', () => {
    const partial = { stash: { iron: 3, aluminium: 2, nickel: 2 }, landedSites: { mars: { landedAt: 1, zone: 'prime' as const } } }
    expect(withFirstOutpostSupplyKit(partial, 123).stash).toEqual({ iron: 3, aluminium: 4, nickel: 2, silicon: 4 })
    const legacy = withFirstOutpostSupplyKit({ stash: { iron: 3 }, completedMissions: [{ id: 'lander-moon', title: 'Moon lander', targetId: 'moon', completedAt: 1 }] }, 123)
    expect(legacy.stash).toEqual({ iron: 3, aluminium: 4, silicon: 4, nickel: 2 })
    expect(legacy.firstOutpostKitGrantedAt).toBe(123)
    const built = withFirstOutpostSupplyKit({ stash: { iron: 3 }, landedSites: { moon: { landedAt: 1, zone: 'prime' as const } }, outposts: { 'solar:moon:prime': { targetId: 'moon', zone: 'prime', builtAt: 2 } } }, 123)
    expect(built.stash).toEqual({ iron: 3 })
    expect(built.firstOutpostKitGrantedAt).toBeUndefined()
  })

  it('pays the first-client launch grant once, only after the first outpost is built', () => {
    const base = freshState()
    expect(withFirstOutpostClientGrant(base)).toBe(base)

    const built = withFirstOutpostClientGrant({ ...base, player: { ...base.player, firstOutpostPlacedAt: 5 } })
    expect(built.player.francs).toBe(2_800_000 + FIRST_OUTPOST_CLIENT_GRANT)
    expect(FIRST_OUTPOST_CLIENT_GRANT).toBe(4_000_000)
    expect(built.syncLedger?.grants?.[FIRST_OUTPOST_CLIENT_GRANT_ID]).toEqual({ francs: 4_000_000 })
    expect(withFirstOutpostClientGrant(built)).toBe(built)

    const legacy = withFirstOutpostClientGrant({ ...base, player: { ...base.player, outposts: { 'solar:moon:prime': { targetId: 'moon', zone: 'prime', builtAt: 2 } } } })
    expect(legacy.player.francs).toBe(6_800_000)
  })

  it('records the outpost timestamp, site and grant together and does not pay twice', () => {
    const placed = withFirstOutpostPlaced(freshState(), { targetId: 'moon', zone: 'prime' }, 777)
    expect(placed.player.firstOutpostPlacedAt).toBe(777)
    expect(placed.player.outposts?.['solar:moon:prime']).toEqual({ targetId: 'moon', zone: 'prime', builtAt: 777 })
    expect(placed.player.francs).toBe(6_800_000)

    const repeated = withFirstOutpostPlaced(placed, { targetId: 'moon', zone: 'prime' }, 999)
    expect(repeated.player.firstOutpostPlacedAt).toBe(777)
    expect(Object.keys(repeated.player.outposts ?? {})).toEqual(['solar:moon:prime'])
    expect(repeated.player.francs).toBe(6_800_000)
    expect(repeated.syncLedger?.grants?.[FIRST_OUTPOST_CLIENT_GRANT_ID]).toEqual({ francs: 4_000_000 })

    const timestampOnly = withFirstOutpostPlaced(freshState(), undefined, 500)
    expect(timestampOnly.player.firstOutpostPlacedAt).toBe(500)
    expect(timestampOnly.player.outposts).toEqual({})
    expect(timestampOnly.player.francs).toBe(6_800_000)
  })

  it('requires foundation, habitat selection, and power before a habitat can finish', () => {
    expect(habitatConstructionStep({ hasFrame: false, selected: false, hasPower: false, complete: false })).toBe('foundation')
    expect(habitatConstructionStep({ hasFrame: true, selected: false, hasPower: false, complete: false })).toBe('choose-habitat')
    expect(habitatConstructionStep({ hasFrame: true, selected: true, hasPower: false, complete: false })).toBe('power-habitat')
    expect(habitatConstructionStep({ hasFrame: true, selected: true, hasPower: true, complete: false })).toBe('completing-habitat')
    expect(habitatConstructionStep({ hasFrame: true, selected: true, hasPower: true, complete: true })).toBe('complete')
  })

  it('explains a full saved rover hold instead of claiming a tile has no material', () => {
    expect(outpostMiningFailureHint({ used: 10, capacity: 10, silica: 2 })).toContain('Fuse glass from 2 silica')
    expect(outpostMiningFailureHint({ used: 10, capacity: 10, silica: 0 })).toContain('there is not enough silica')
    expect(outpostMiningFailureHint({ used: 8, capacity: 10 })).toContain('No material here')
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
