import { describe, expect, it } from 'vitest'
import { STATIC_CATALOG } from '@/lib/catalog'
import { DEFAULT_STATE } from '@/lib/game-state'
import type { Player } from '@/lib/game-types'
import { RESOURCE_FOCUS_MISSION_ID } from '@/lib/data/missions'
import {
  TRANSIT_TELESCOPE_MISSION_ID,
  DEEP_SPACE_TELESCOPE_MISSION_ID,
  DEEP_SPACE_TELESCOPE_TARGET_ID,
  SATURN_IMAGER_MISSION_ID,
  buildRuntimeCatalog,
} from '@/lib/runtimeCatalog'
import { blockedBoardOffers, contractWswMark, eventsBoard, programChain, visibleStorylineSteps } from './mission-board-view'
import type { Mission } from '@/lib/data/types'

const NOW = Date.parse('2026-10-12T12:00:00Z')

function player(patch: Partial<Player> = {}): Player {
  return {
    ...DEFAULT_STATE.player,
    explorationUnlocked: true,
    missionsDone: 3,
    placed: ['launchpad', 'surface-silo', 'control-station'], agencyUnlocks: ['launch', 'ore-storage', 'data-hub'],
    ...patch,
  }
}

describe('mission board view', () => {
  it('offers flybys while retiring probe surveys and preserving completed progress', () => {
    const current = player({ completedMissions: [{ id: 'flyby-mars' }] as Player['completedMissions'] })
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: current })
    const steps = programChain(catalog, current, NOW)
    expect(catalog.missions.find(mission => mission.id === 'flyby-mars')?.targetId).toBe('mars')
    expect(catalog.missions.find(mission => mission.id === 'flyby-jupiter')?.payload?.type).toBe('deep-space-survey')
    expect(catalog.missions.find(mission => mission.id === 'probe-launch-jupiter')).toBeUndefined()
    expect(steps.find(step => step.id === 'flyby-mars')?.state).toBe('done')
    expect(steps.find(step => step.id === 'flyby-jupiter')).toBeDefined()
    expect(steps.find(step => step.id === 'probe-launch-jupiter')).toBeUndefined()
    expect(steps.find(step => step.id === 'flyby-mercury')?.state).toBe('locked')
    expect(steps.find(step => step.id === 'flyby-mercury')?.lockLine).toContain('scanning satellite')
  })
  it('offers a flyby once its body is charted', () => {
    const current = player({ chartedBodies: { mercury: { chartedAt: 1, researchXpAwarded: 12 } } })
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: current })
    const steps = programChain(catalog, current, NOW)
    expect(['available', 'current']).toContain(steps.find(step => step.id === 'flyby-mercury')?.state)
  })
  it('retains an active science flight for recovery without offering another launch', () => {
    const current = player({ transitSatelliteLaunchedAt: 1, chartedBodies: { mercury: { chartedAt: 1, researchXpAwarded: 12 } } })
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: current, missionId: TRANSIT_TELESCOPE_MISSION_ID })
    const steps = programChain(catalog, current, NOW)
    expect(catalog.missions.find(mission => mission.id === TRANSIT_TELESCOPE_MISSION_ID)).toBeDefined()
    expect(steps.find(step => step.id === TRANSIT_TELESCOPE_MISSION_ID)).toBeUndefined()
    expect(steps.find(step => step.id === SATURN_IMAGER_MISSION_ID)).toBeUndefined()
    expect(steps.find(step => step.kind === 'mining')?.state).toBe('available')
    expect(steps.filter(step => step.state === 'current')).toHaveLength(1)
  })

  it('reconstructs a legacy deep-space survey only while it is selected', () => {
    const build = (missionId?: string) => buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: player(), missionId })
    expect(build().missions.some(mission => mission.id === DEEP_SPACE_TELESCOPE_MISSION_ID)).toBe(false)
    const active = build(DEEP_SPACE_TELESCOPE_MISSION_ID)
    expect(active.missions.find(mission => mission.id === DEEP_SPACE_TELESCOPE_MISSION_ID)?.targetId).toBe(DEEP_SPACE_TELESCOPE_TARGET_ID)
    expect(active.targets.some(target => target.id === DEEP_SPACE_TELESCOPE_TARGET_ID)).toBe(true)
  })

  it('offers the Planet Hunters telescope after an outpost and removes it once the telescope is owned', () => {
    const outposted = player({ firstOutpostPlacedAt: NOW - 86_400_000 })
    const offered = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: outposted })
    const mission = offered.missions.find(item => item.id === TRANSIT_TELESCOPE_MISSION_ID)
    expect(mission?.title).toBe('Launch Planet Hunters telescope')
    expect(mission?.unlockAt).toBe('Build an outpost')
    expect(offered.targets.some(target => target.id === mission?.targetId)).toBe(true)
    const steps = programChain(offered, outposted, NOW)
    const telescopeStep = steps.find(step => step.id === TRANSIT_TELESCOPE_MISSION_ID)
    expect(telescopeStep).toMatchObject({ kind: 'instrument', title: 'Launch Planet Hunters telescope' })
    expect(['available', 'current']).toContain(telescopeStep?.state)

    // No outpost yet: no telescope launch is offered.
    const noOutpost = player()
    const earlyCatalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: noOutpost })
    expect(earlyCatalog.missions.some(item => item.id === TRANSIT_TELESCOPE_MISSION_ID)).toBe(false)

    // Telescope already owned (new or legacy save): no second launch.
    for (const owned of [
      { ...outposted, transitSatelliteLaunchedAt: NOW - 1000 },
      { ...outposted, deepSpaceTelescopeBuilt: true },
      { ...outposted, deepSpaceTelescopeLaunchedAt: NOW - 1000 },
    ]) {
      const ownedCatalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: owned })
      expect(ownedCatalog.missions.some(item => item.id === TRANSIT_TELESCOPE_MISSION_ID)).toBe(false)
      expect(programChain(ownedCatalog, owned, NOW).some(step => step.id === TRANSIT_TELESCOPE_MISSION_ID)).toBe(false)
    }
  })

  it('keeps a resource-focus haul available without making it the current step', () => {
    const focused = player({ resourceFocus: { label: 'Mineral Vault', minerals: { aluminium: 15 } }, chartedBodies: { mercury: { chartedAt: 1, researchXpAwarded: 12 } } })
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: focused })
    const steps = programChain(catalog, focused, NOW)
    const focus = steps.find(step => step.id === RESOURCE_FOCUS_MISSION_ID)
    expect(focus?.state).toBe('available')
    expect(focus?.kind).toBe('focus')
    expect(steps.find(step => step.state === 'current')?.kind).toBe('instrument')
  })

  it('lists only actionable storyline steps so locked future flights never flood the menu', () => {
    const outposted = player({ firstOutpostPlacedAt: NOW - 86_400_000, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } } })
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 9, player: outposted })
    const all = programChain(catalog, outposted, NOW)
    const visible = visibleStorylineSteps(all, { freeOperations: true })
    // The full chain keeps every mission definition; the menu drops locked and done steps.
    expect(all.filter(step => step.state === 'locked').length).toBeGreaterThan(2)
    expect(visible.length).toBeGreaterThan(0)
    expect(visible.length).toBeLessThan(all.length)
    expect(visible.every(step => step.state !== 'locked' && step.state !== 'done')).toBe(true)
    expect(visible.some(step => step.id === 'self-directed-prospecting')).toBe(true)
    expect(visible.some(step => step.state === 'current' || step.state === 'available')).toBe(true)
    // Before Free Operations, only open instrument steps are listed and nothing is locked.
    const early = programChain(catalog, { ...outposted, explorationUnlocked: false, firstOutpostPlacedAt: undefined }, NOW)
    expect(visibleStorylineSteps(early, { freeOperations: false }).every(step => step.kind === 'instrument' && step.state !== 'locked')).toBe(true)
  })

  it('keeps the open prospecting flight in the free-flight storyline', () => {
    const current = player()
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: current })
    const step = programChain(catalog, current, NOW).find(item => item.id === 'self-directed-prospecting')
    expect(step).toMatchObject({ title: 'Open prospecting flight', kind: 'prospecting', state: 'available' })
    const locked = programChain(catalog, { ...current, explorationUnlocked: false }, NOW).find(item => item.id === 'self-directed-prospecting')
    expect(locked?.state).toBe('locked')
  })

  it('counts down to Orionids and marks World Space Week ended', () => {
    const board = eventsBoard(NOW, {}, NOW)
    expect(board.orionids.status).toBe('upcoming')
    expect(board.orionids.countdownLabel).toMatch(/to start/)
    expect(board.orionids.blurb).toBe("Fly into Orion's meteor pattern, catch fragments, and mine any minerals you want while you are there.")
    expect(board.groups.find(group => group.status === 'upcoming')?.cards.map(card => card.id)).toEqual([
      'orionids-2026',
      'leonids-2026',
      'geminids-2026',
    ])
    expect(board.wsw.map(card => card.id)).toEqual([
      'draconids-2026',
      'saturn-night-2026',
      'rocket-revolution-2026',
      'new-moon-hunt-2026-10',
    ])
    expect(board.wsw.every(card => card.status === 'ended')).toBe(true)
    expect(board.groups.map(group => group.title)).toEqual(['Upcoming', 'Past events'])
    expect(board.groups.find(group => group.status === 'ended')?.cards).toHaveLength(4)
    expect(board.wsw.filter(card => card.paused).map(card => card.id)).toEqual(['saturn-night-2026', 'new-moon-hunt-2026-10'])
    expect(board.groups.find(group => group.status === 'ended')?.cards.every(card => card.rewardLabel === 'REPLAY REWARD · SILVER BADGE')).toBe(true)
    expect(board.attention).toBe(true)
    expect(board.spacetober.title).toBe('Spacetober')
    expect(board.spacetober.steps.map(step => step.id)).toEqual(['world-space-week', 'orionids-peak'])
    expect(board.spacetober.steps[0]?.status).toBe('ended')
    expect(board.spacetober.steps[1]?.status).toBe('upcoming')
    expect(board.spacetober.links.map(link => link.href)).toEqual([
      'https://youratlas.cc/app/profile',
      'https://starsailors.space/game',
      'https://playlandnam.space',
    ])
  })

  it('points the Orionids card at ORI-1 for mission 2, then keeps listening once the badge is earned', () => {
    const at = Date.parse('2026-10-24T12:00:00Z')
    const radio = eventsBoard(at, {}, at, {}, 0, 2)
    expect(radio.orionids.actionLabel).toBe('RADIO CONFIRMATION PAUSED')
    expect(radio.orionids.rewardLabel).toBe('EVENT REWARD · GOLD BADGE')
    const done = eventsBoard(at, { 'orionids-2026': { eventId: 'orionids-2026', tier: 'gold', earnedAt: at } }, at, {}, 0, 3)
    expect(done.orionids.actionLabel).toBe('RADIO CONFIRMATION PAUSED')
    expect(done.orionids.earnedTier).toBe('gold')
    expect(radio.orionids.paused).toBe(true)
    expect(done.orionids.paused).toBe(true)
  })

  it('shows a WSW earned/total mark only when the mission can earn a chip', () => {
    const mark = contractWswMark(
      {},
      { 'rocket-revolution-2026': { eventId: 'rocket-revolution-2026', tier: 'silver', earnedAt: 1 } },
      NOW,
    )
    expect(mark?.label).toBe('WSW 1/4')
    expect(mark?.title.length).toBeGreaterThan(0)
  })

  it('lists client contracts that fail the current launch check instead of hiding them', () => {
    const heavy = {
      id: 'dcp-heavy-construct', title: 'Build a Fabrication Pad', brief: 'Deliver parts.', tag: 'CONSTRUCT', difficulty: 'L1',
      locked: false, sequence: 5, targetId: 'psyche', client: 'ferrum-orbital-construction',
      construction: { structureKind: 'fabrication-pad', siteName: 'Psyche', clientName: 'Ferrum', buildMinutes: 35 },
      requires: { minerals: {}, cargo_min: 22, drill_tier: 1, max_orbit: 4 }, payout: { francs: 100, affinity: 2 },
    } as unknown as Mission
    const current = player({ dailyClientPool: { date: '2026-12-17', missions: [heavy], completedIds: [], acceptedId: null, size: 3, level: 1 } as unknown as Player['dailyClientPool'] })
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: current })
    const blocked = blockedBoardOffers(catalog, current, [])
    const offer = blocked.find(item => item.mission.id === heavy.id)
    expect(offer?.targetIds).toEqual(['psyche'])
    expect(offer?.reason).toContain('22 U cargo')
  })

  it('points the ended Orionids card to the archive when the player cannot replay it', () => {
    const after = Date.parse('2026-11-09T12:00:00Z')
    const locked = eventsBoard(after, {}, after, {}, 0, 0, false)
    expect(locked.orionids.status).toBe('ended')
    expect(locked.orionids.actionLabel).toBe('ARCHIVE UNAVAILABLE')
    const open = eventsBoard(after, {}, after, {}, 0, 0, true)
    expect(open.orionids.actionLabel).toBe('PLAY FOR SILVER')
  })
})
