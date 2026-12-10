import { describe, it, expect } from 'vitest'
import { resolvePreset, DEV_GROUPS, LANDNAM_SANDBOX_SCENARIOS } from './devPresets'
import { presetForMissionRoute, presetForUiRoute } from './devRoutes'
import { MISSIONS } from './data'

// Every key listed in DEV_GROUPS must resolve to a valid preset
const ALL_KEYS = DEV_GROUPS.flatMap(g => g.shots.map(s => s.key))
const TRANSPORT_MISSION = MISSIONS.find(m => m.id === 'lnm_m3_relay_bennu_vesta')!

describe('DEV_GROUPS', () => {
  it('has groups for each agency training stage (SSL-332)', () => {
    const labels = DEV_GROUPS.map(g => g.label)
    expect(labels).toContain('Extraction')
    expect(labels).toContain('Transport')
    // Post-onboarding story mission (telescope launch) — replayable once
    // self-directed + the space telescope are built.
    expect(labels).toContain('First Satellite Launch')
    expect(labels).toContain('Recent UI')
    expect(labels).toContain('Gaps and checkpoints')
    expect(labels).toHaveLength(5)
    expect(labels).not.toContain('Mission 2')
  })

  it('every shot key resolves to a non-null preset', () => {
    for (const key of ALL_KEYS) {
      expect(resolvePreset(key), `preset "${key}" should resolve`).not.toBeNull()
    }
  })

  it('every group has a color and at least one shot', () => {
    for (const group of DEV_GROUPS) {
      expect(group.color).toMatch(/^#/)
      expect(group.shots.length).toBeGreaterThan(0)
    }
  })
})

describe('resolvePreset — unknown name', () => {
  it('returns null for unknown preset names', () => {
    expect(resolvePreset('does-not-exist')).toBeNull()
    expect(resolvePreset('')).toBeNull()
  })
})

describe('isolated Landnám sandbox scenarios', () => {
  it('keeps the rover scenario on the existing Mission Board with raw stock and a real rover contract', () => {
    const rover = resolvePreset('sandbox:sandbox-rover-deployment')!
    expect(rover.screen).toBe('missions')
    expect(rover.player?.dailyClientPool?.missions.some(mission => mission.payload?.type === 'rover')).toBe(true)
    expect(rover.player?.stash?.aluminium).toBeGreaterThan(0)
  })

  it('marks settlement-ready delivery seeds as test-only data, not progression state', () => {
    const ready = resolvePreset('sandbox:sandbox-delivery-ready')!
    expect(LANDNAM_SANDBOX_SCENARIOS.deliveryReady).toMatchObject({ presetOnly: true, settlementTestFixture: true })
    expect(ready.player?.explorationUnlocked).toBe(true)
  })
})

describe('resolvePreset — ship customizer', () => {
  it('opens hangar with the ship customizer unlocked independent of profile state', () => {
    const p = resolvePreset('ship-customizer')!
    expect(p.screen).toBe('hangar')
    expect(p.tutorial).toBe(false)
    expect(p.player!.placed).toContain('launchpad')
    expect(p.missionId).toBe(TRANSPORT_MISSION.id)
    expect(p.targetId).toBe(TRANSPORT_MISSION.targetId)
  })
})

describe('resolvePreset — hangar assembly', () => {
  it('opens a staged Prospector transfer in the hangar independent of saved profile state', () => {
    const p = resolvePreset('ui-hangar-assembly')!
    expect(p.screen).toBe('hangar')
    expect(p.player!.pendingLaunch).toBe(true)
    expect(p.player!.missionsDone).toBe(1)
    expect(p.rocket!.chassis).toBe('hull-mk2')
  })
})

describe('resolvePreset — recent UI surfaces', () => {
  it('opens the live Mission Board restyle with Exploration context', () => {
    const p = resolvePreset('ui-mission-board')!
    expect(p.screen).toBe('missions')
    expect(p.player!.explorationUnlocked).toBe(true)
    expect(p.player!.missionsDone).toBe(2)
  })


  it('opens the launch review with a real mission and target loaded', () => {
    const p = resolvePreset('ui-target-picker')!
    expect(p.screen).toBe('targets')
    expect(p.missionId).toBe(TRANSPORT_MISSION.id)
    expect(p.targetId).not.toBeNull()
  })

  it('opens the TESS discovery console with the satellite built and launched', () => {
    const p = resolvePreset('ui-tess-discovery')!
    expect(p.screen).toBe('tess-discovery')
    expect(p.player!.transitSatelliteLaunchedAt).not.toBeNull()
  })
})

describe('dev shortcut routes', () => {
  it('maps dedicated mission URLs to preset keys', () => {
    expect(presetForMissionRoute(['storage', 'build'])).toBe('storage-build')
    expect(presetForMissionRoute(['m3'])).toBeNull()
    expect(presetForMissionRoute(['telescope', 'transit'])).toBe('telescope-transit')
  })

  it('maps dedicated UI URLs to recent UI preset keys', () => {
    expect(presetForUiRoute(['mission-board'])).toBe('ui-mission-board')
    expect(presetForUiRoute(['ship-customizer'])).toBe('ship-customizer')
    expect(presetForUiRoute(['hangar'])).toBe('ui-hangar-assembly')
  })
})

describe('resolvePreset — no popup leakage', () => {
  it('no preset returns a non-null popup', () => {
    for (const key of ALL_KEYS) {
      const p = resolvePreset(key)!
      expect(p.popup, `"${key}" should have null popup`).toBeNull()
    }
  })
})
