import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE, mergeRemoteState, normalizeAndRepair, type PartialSave } from './game-state'
import {
  isSignInPlaceholder,
  localAccountSlotIsRealSave,
  mayOverwriteSavedRecord,
  resolveGameStateLoad,
} from './game-state-sync'

describe('resolveGameStateLoad', () => {
  it('loads an existing server record instead of merging in the sign-in default', () => {
    const saved: PartialSave = {
      screen: 'hub',
      player: { missionsDone: 2, placed: ['launchpad', 'hangar'], francs: 900 },
    }

    const result = resolveGameStateLoad(DEFAULT_STATE, saved, false)

    expect(result.shouldCreateRemote).toBe(false)
    expect(result.shouldWriteRemote).toBe(false)
    expect(result.state.screen).toBe('hub')
    expect(result.state.player.placed).toEqual(['launchpad', 'hangar'])
    expect(result.state.player.missionsDone).toBe(2)
  })

  it('only requests a default write after the server confirms no record exists', () => {
    const existing = resolveGameStateLoad(DEFAULT_STATE, { screen: 'hub', player: { placed: ['launchpad'] } }, false)
    const missing = resolveGameStateLoad(DEFAULT_STATE, null, false)

    expect(existing.shouldCreateRemote).toBe(false)
    expect(existing.shouldWriteRemote).toBe(false)
    expect(missing.shouldCreateRemote).toBe(true)
    expect(missing.shouldWriteRemote).toBe(true)
    expect(mayOverwriteSavedRecord(DEFAULT_STATE, null)).toBe(true)
  })

  it('simulates a fresh-browser sign-in against a non-empty server record', () => {
    // React renders the sign-in placeholder, then the local persist effect
    // writes it into the new account slot before the fetch returns. A native
    // client may already own the server row, including fields the placeholder
    // does not have.
    const autoWrittenSlot = JSON.stringify({ ...DEFAULT_STATE, updatedAt: Date.now() })
    const hasAccountLocalState = localAccountSlotIsRealSave(autoWrittenSlot)
    const nativeSave: PartialSave = {
      screen: 'hub',
      player: {
        missionsDone: 3,
        placed: ['launchpad', 'hangar'],
        francs: 1800,
        explorationUnlocked: true,
        completedMissions: [],
      },
    }

    expect(hasAccountLocalState).toBe(false)
    expect(localAccountSlotIsRealSave(null)).toBe(false)
    expect(isSignInPlaceholder(DEFAULT_STATE)).toBe(true)

    const decision = resolveGameStateLoad(DEFAULT_STATE, nativeSave, hasAccountLocalState)

    expect(decision.shouldCreateRemote).toBe(false)
    expect(decision.shouldWriteRemote).toBe(false)
    expect(decision.state.screen).toBe('hub')
    expect(decision.state.player.placed).toEqual(['launchpad', 'hangar'])
    expect(decision.state.player.missionsDone).toBe(3)
    expect(isSignInPlaceholder(decision.state)).toBe(false)
    expect(mayOverwriteSavedRecord(DEFAULT_STATE, nativeSave)).toBe(false)
    expect(mayOverwriteSavedRecord(decision.state, nativeSave)).toBe(true)
  })

  it('still merges a real local save and refuses to write the placeholder over it', () => {
    const localSave = {
      ...DEFAULT_STATE,
      screen: 'hub' as const,
      player: { ...DEFAULT_STATE.player, placed: ['launchpad'], missionsDone: 1, francs: 500 },
    }
    const remote: PartialSave = {
      screen: 'mining',
      player: { placed: ['launchpad', 'hangar'], missionsDone: 2, francs: 700 },
    }

    expect(localAccountSlotIsRealSave(JSON.stringify(localSave))).toBe(true)

    const decision = resolveGameStateLoad(localSave, remote, true)

    expect(decision.shouldCreateRemote).toBe(false)
    expect(decision.shouldWriteRemote).toBe(true)
    expect(decision.state.player.placed).toEqual(expect.arrayContaining(['launchpad', 'hangar']))
    expect(decision.state.player.missionsDone).toBe(2)
    expect(mayOverwriteSavedRecord(DEFAULT_STATE, remote)).toBe(false)
  })

  it('keeps the map when a stale Launchpad save is merged into the live route', () => {
    const current = {
      ...DEFAULT_STATE,
      screen: 'missions' as const,
      player: { ...DEFAULT_STATE.player, missionsDone: 2, placed: ['launchpad', 'hangar'] },
    }
    const remote: PartialSave = {
      screen: 'launchpad',
      player: { missionsDone: 2, placed: ['launchpad', 'hangar'] },
    }

    expect(mergeRemoteState(current, remote).screen).toBe('missions')
  })

  it('keeps confirmed landing sites through a stale remote merge', () => {
    const current = { ...DEFAULT_STATE, player: { ...DEFAULT_STATE.player, landedSites: { mars: { landedAt: 20, zone: 'prime' as const } } } }
    const remote: PartialSave = { player: { landedSites: { moon: { landedAt: 10, zone: 'east' } } } }
    expect(mergeRemoteState(current, remote).player.landedSites).toEqual({
      moon: { landedAt: 10, zone: 'east' },
      mars: { landedAt: 20, zone: 'prime' },
    })
  })

  it('tops up the first-outpost kit for an existing landed save without an outpost', () => {
    const saved: PartialSave = {
      screen: 'missions',
      player: { missionsDone: 2, landedSites: { mars: { landedAt: 10, zone: 'prime' } }, stash: { iron: 3 } },
    }
    const loaded = normalizeAndRepair(saved)
    expect(loaded.player.stash).toMatchObject({ iron: 3, aluminium: 4, silicon: 4, nickel: 2 })
    expect(loaded.player.firstOutpostKitGrantedAt).toBeGreaterThan(0)

    const spent = normalizeAndRepair({ ...loaded, player: { ...loaded.player, stash: { iron: 3 } } })
    expect(spent.player.stash).toEqual({ iron: 3 })

    const built = normalizeAndRepair({ ...saved, player: { ...saved.player, firstOutpostPlacedAt: 5 } })
    expect(built.player.stash).toEqual({ iron: 3 })
    expect(built.player.firstOutpostKitGrantedAt).toBeUndefined()
  })

  it('pays the first-client launch grant once and keeps it through a stale remote merge', () => {
    const saved: PartialSave = { screen: 'missions', player: { missionsDone: 7, firstOutpostPlacedAt: 5, francs: 2_800_000 } }
    const built = normalizeAndRepair(saved)
    expect(built.player.francs).toBe(6_800_000)
    expect(built.syncLedger?.grants?.['first-outpost-client-grant']).toEqual({ francs: 4_000_000 })
    expect(normalizeAndRepair(built).player.francs).toBe(6_800_000)
    expect(mergeRemoteState(built, saved).player.francs).toBe(6_800_000)
  })

  it('keeps the granted kit when a newer remote save predates the kit flag', () => {
    const local = normalizeAndRepair({
      screen: 'missions',
      player: { missionsDone: 2, landedSites: { mars: { landedAt: 10, zone: 'prime' } }, stash: { iron: 3 } },
    })
    expect(local.player.stash).toMatchObject({ aluminium: 4, silicon: 4, nickel: 2 })
    const remote: PartialSave = {
      screen: 'missions',
      player: { missionsDone: 3, landedSites: { mars: { landedAt: 10, zone: 'prime' } }, stash: { iron: 3 } },
    }
    const merged = mergeRemoteState(local, remote)
    expect(merged.player.stash).toMatchObject({ iron: 3, aluminium: 4, silicon: 4, nickel: 2 })
    expect(merged.player.firstOutpostKitGrantedAt).toBe(local.player.firstOutpostKitGrantedAt)

    const spent = normalizeAndRepair({ ...local, player: { ...local.player, stash: { iron: 3, aluminium: 0, silicon: 0, nickel: 0 } } })
    const afterSpend = mergeRemoteState(spent, remote)
    expect(Object.fromEntries(Object.entries(afterSpend.player.stash ?? {}).filter(([, amount]) => amount > 0))).toEqual({ iron: 3 })
  })

  it('tops up a remote landed save merged into local progress without a landing', () => {
    const local = normalizeAndRepair({ screen: 'missions', player: { missionsDone: 1, stash: { iron: 1 } } })
    const remote: PartialSave = {
      screen: 'missions',
      player: { missionsDone: 2, landedSites: { mars: { landedAt: 10, zone: 'prime' } }, stash: { iron: 2 } },
    }
    const merged = mergeRemoteState(local, remote)
    expect(merged.player.stash).toMatchObject({ iron: 2, aluminium: 4, silicon: 4, nickel: 2 })
    expect(merged.player.firstOutpostKitGrantedAt).toBeGreaterThan(0)
  })
})
