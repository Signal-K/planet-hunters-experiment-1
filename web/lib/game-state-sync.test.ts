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

  it('does not top up a landed save with a free first-outpost kit', () => {
    const saved: PartialSave = {
      screen: 'missions',
      player: { missionsDone: 2, landedSites: { mars: { landedAt: 10, zone: 'prime' } }, stash: { iron: 3 } },
    }
    const loaded = normalizeAndRepair(saved)
    expect(loaded.player.stash).toEqual({ iron: 3 })
    expect(loaded.player).not.toHaveProperty('firstOutpostKitGrantedAt')
  })

  it('pays the first-client launch grant once and keeps it through a stale remote merge', () => {
    const saved: PartialSave = { screen: 'missions', player: { missionsDone: 7, firstOutpostPlacedAt: 5, francs: 2_800_000 } }
    const built = normalizeAndRepair(saved)
    expect(built.player.francs).toBe(6_800_000)
    expect(built.syncLedger?.grants?.['first-outpost-client-grant']).toEqual({ francs: 4_000_000 })
    expect(normalizeAndRepair(built).player.francs).toBe(6_800_000)
    expect(mergeRemoteState(built, saved).player.francs).toBe(6_800_000)
  })

  it('keeps only real stash through a remote merge without granting a kit', () => {
    const local = normalizeAndRepair({
      screen: 'missions',
      player: { missionsDone: 2, landedSites: { mars: { landedAt: 10, zone: 'prime' } }, stash: { iron: 3 } },
    })
    const remote: PartialSave = {
      screen: 'missions',
      player: { missionsDone: 3, landedSites: { mars: { landedAt: 10, zone: 'prime' } }, stash: { iron: 2 } },
    }
    const merged = mergeRemoteState(local, remote)
    expect(merged.player.stash).toMatchObject({ iron: 3 })
    expect(merged.player.stash?.aluminium ?? 0).toBe(0)
    expect(merged.player).not.toHaveProperty('firstOutpostKitGrantedAt')
  })
})
