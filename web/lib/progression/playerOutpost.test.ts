import { describe, expect, it, vi } from 'vitest'
import { clientContractsUnlocked, commitFirstOutpostGate, FIRST_OUTPOST_CLIENT_GRANT, FIRST_OUTPOST_CLIENT_GRANT_ID, foundationBuildEnabled, habitatConstructionStep, outpostMiningFailureHint, withFirstOutpostClientGrant, withFirstOutpostPlaced } from './playerOutpost'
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

import { OUTPOST_RESEARCH_XP, outpostResearchGrantId } from '@/lib/systems/MissionCompletionSystem'
import { ledgerValues, mergeLedgers, stampLedger } from '@/lib/sync/ledger'

it('awards a newly verified habitat once per actual site, including concurrent device completion', () => {
  const base = stampLedger(freshState(), 'seed')
  const left = withFirstOutpostPlaced(base, { targetId: 'mars', zone: 'prime' }, 1000)
  const right = withFirstOutpostPlaced(base, { targetId: 'mars', zone: 'prime' }, 1001)
  expect(left.player.researchXP).toBe((base.player.researchXP ?? 0) + OUTPOST_RESEARCH_XP)
  expect(left.syncLedger?.grants?.[outpostResearchGrantId('mars', 'prime')]).toEqual({ researchXP: OUTPOST_RESEARCH_XP })
  expect(ledgerValues(mergeLedgers(left.syncLedger, right.syncLedger)!).researchXP).toBe(left.player.researchXP)
  expect(withFirstOutpostPlaced(left, { targetId: 'mars', zone: 'prime' }, 2000).player.researchXP).toBe(left.player.researchXP)
  const moon = withFirstOutpostPlaced(left, { targetId: 'moon', zone: 'prime' }, 3000)
  expect(moon.player.outposts?.['solar:moon:prime']?.builtAt).toBe(3000)
  expect(moon.player.researchXP).toBe(left.player.researchXP! + OUTPOST_RESEARCH_XP)
  expect(moon.player.francs).toBe(left.player.francs)
})

it('does not fabricate XP for legacy outpost markers or timestamp-only unlocks', () => {
  const legacy = { ...freshState(), player: { ...freshState().player, firstOutpostPlacedAt: 100, outposts: { 'solar:mars:prime': { targetId: 'mars', zone: 'prime' as const, builtAt: 100 } } } }
  expect(withFirstOutpostPlaced(legacy, { targetId: 'mars', zone: 'prime' }, 500).player.researchXP).toBe(legacy.player.researchXP)
  expect(withFirstOutpostPlaced(freshState(), undefined, 500).player.researchXP).toBe(freshState().player.researchXP)
})
