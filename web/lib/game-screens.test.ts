import { describe, expect, it } from 'vitest'
import { migrateScreenId, VALID_SCREENS } from './game-screens'
import { normalizeState } from './game-state'
import { returningScreen } from './initial-route'

describe('renamed screens (SSL-817)', () => {
  it('maps old ids to the new ones and leaves the rest alone', () => {
    // SSL-934: the old TESS route name (`galaxy`) points at the restored standalone mission.
    expect(migrateScreenId('galaxy')).toBe('tess-discovery')
    expect(migrateScreenId('tess-discovery')).toBe('tess-discovery')
    expect(VALID_SCREENS.has('tess-discovery')).toBe(true)
    for (const screen of ['instrument-hub', 'asteroid-discovery', 'saturn-storm-search', 'radio-meteors', 'probe-scan', 'probe-watch', 'sky-pointing', 'community-research']) expect(migrateScreenId(screen)).toBe('hub')
    expect(migrateScreenId('transit')).toBe('flight')
    expect(migrateScreenId('mission-planner')).toBe('missions')
    expect(migrateScreenId('intro')).toBe('missions')
    expect(migrateScreenId('launchpad')).toBe('missions')
    expect(migrateScreenId('narrative-ledger')).toBe('hub')
    expect(migrateScreenId('hub')).toBe('hub')
    expect(VALID_SCREENS.has('galaxy' as never)).toBe(false)
  })

  it('loads a save written with an old screen id', () => {
    expect(normalizeState({ screen: 'galaxy' as never, player: { placed: ['launchpad'] } as never }).screen).toBe('tess-discovery')
    expect(normalizeState({ screen: 'tess-discovery' as never, player: { placed: ['launchpad'] } as never }).screen).toBe('tess-discovery')
    expect(normalizeState({ screen: 'intro' as never }).screen).toBe('missions')
    expect(normalizeState({ screen: 'launchpad' as never, player: { placed: ['launchpad'] } as never }).screen).toBe('missions')
    expect(normalizeState({ screen: 'transit' as never, player: { placed: ['launchpad'], missionsDone: 1, activeMission: { id: 'm', label: 'test' } } as never }).screen).toBe('flight')
  })

  it('resumes an old in-flight save on the flight screen', () => {
    const raw = JSON.stringify({ screen: 'transit', missionId: 'm', targetId: 't' })
    expect(returningScreen(raw)).toBe('flight')
  })
})
