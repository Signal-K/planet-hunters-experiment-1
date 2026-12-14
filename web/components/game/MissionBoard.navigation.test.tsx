// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TARGETS } from '@/lib/data/targets'
import { STATIC_CATALOG } from '@/lib/catalog'
import { DEFAULT_STATE } from '@/lib/game-state'
import type { Player } from '@/lib/game-types'
import { buildRuntimeCatalog } from '@/lib/runtimeCatalog'
import { requestMissionBoardEvent } from '@/lib/mission-board-nav'
import MissionBoard, { GalaxyMap } from './MissionBoard'

vi.mock('./screens/SolarOrbitGlobe', () => ({ default: () => null }))
vi.mock('./screens/MapPlanet3D', () => ({ default: () => null }))

describe('solar system navigation', () => {
  let element: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  const pick = vi.fn()
  const openMoons = vi.fn()
  beforeEach(() => { element = document.createElement('div'); root = createRoot(element); pick.mockClear(); openMoons.mockClear() })
  const render = (view: 'system' | 'moons', moonParentId?: string, candidates?: string[]) => act(() => root.render(
    <GalaxyMap targets={TARGETS} mode="pick" view={view} candidates={candidates} onView={() => {}} onPick={pick} onOpenMoons={openMoons} moonParentId={moonParentId} />,
  ))
  const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())

  afterEach(() => { act(() => root.unmount()); element.remove() })

  it('opens Mars directly without zooming and removes its two moons from selection', () => {
    render('system')
    click('mars')
    expect(pick).toHaveBeenCalledWith('mars')
    expect(openMoons).not.toHaveBeenCalled()
    expect(element.querySelector('[data-testid="galaxy-map"]')?.getAttribute('data-view')).toBe('system')
    expect(element.querySelector('[data-testid="map-node-phobos"]')).toBeNull()
    expect(element.querySelector('[data-testid="map-node-deimos"]')).toBeNull()
    pick.mockClear()
    render('system')
    click('jupiter')
    expect(openMoons).toHaveBeenCalledWith('jupiter')
    expect(pick).not.toHaveBeenCalled()
  })

  it('only draws the reachable candidates supplied for the current rocket', () => {
    render('system', undefined, ['mars'])
    const mars = element.querySelector('[data-testid="map-node-mars"]')
    expect(mars).not.toBeNull()
    expect(mars?.querySelector('canvas')).toBeNull()
    expect(mars?.querySelector('svg clipPath')).not.toBeNull()
    expect(element.querySelector('[data-testid="map-node-neptune"]')).toBeNull()
    expect(element.querySelector('[data-testid="map-hint"]')?.textContent).toContain('Choose a planet')
    expect(element.querySelector('[data-testid="map-view-inner"]')).not.toBeNull()
    expect(element.querySelector('[data-testid="map-view-outer"]')).not.toBeNull()
    expect(element.querySelector('[data-testid="map-node-phobos"]')).toBeNull()
    expect(element.querySelector('[data-testid="map-node-deimos"]')).toBeNull()
  })
})

describe('location mission list', () => {
  it('opens a new agency at the Moon and offers the scanning satellite before other work', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: false, missionsDone: 0 }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: false, missionsDone: 0, player })
    try {
      act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
      act(() => (element.querySelector('[data-testid="map-node-moon"]') as HTMLButtonElement).click())
      expect(element.querySelector('[data-testid="mission-board-solar"] h2')?.textContent).toBe('Moon')
      expect(element.querySelector('[aria-label="Location scan"]')?.textContent).toContain('Launch a scanning satellite')
      expect(Array.from(element.querySelectorAll('button')).some(button => button.textContent?.trim() === 'Launch scanning satellite')).toBe(true)
    } finally { act(() => root.unmount()) }
  })

  it('renders the map with reachable bodies and instant Takeon globe previews', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, missionsDone: 1 }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 1, player })
    try {
      act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
      expect(element.querySelector('[data-testid="galaxy-map"]')?.getAttribute('data-view')).toBe('inner')
      expect(element.querySelector('[data-testid="map-view-inner"]')?.getAttribute('aria-pressed')).toBe('true')
      expect(element.querySelector('[data-testid="map-node-mars"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="map-node-neptune"]')).toBeNull()
      expect(element.querySelector('[data-testid="map-node-mars"] canvas')).toBeNull()
      expect(element.querySelector('[data-testid="map-node-mars"] svg clipPath')).not.toBeNull()
    } finally { act(() => root.unmount()) }
  })

  it('offers the flyby on an uncharted location so its close pass charts the body', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], chartedBodies: { mercury: { chartedAt: 1, researchXpAwarded: 0 } } }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    const accept = vi.fn()
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={accept} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())
    click('mars'); click('mars')
    expect(element.querySelector('[data-testid="mission-board-solar"] h2')?.textContent).toBe('Mars')
    // The flyby charts the body too, so the gate must not ask only for a satellite.
    expect(element.querySelector('[aria-label="Location scan"]')?.textContent).toContain('Uncharted')
    expect(element.querySelector('[aria-label="Location scan"]')?.textContent).toContain('Fly by Mars to chart it and unlock its missions')
    expect(element.querySelector('[aria-label="Location scan"]')?.textContent).not.toContain('Scan to unlock missions')
    expect(element.querySelector('[data-testid="location-step-flyby-mars"]')).not.toBeNull()
    const completed = { ...player, chartedBodies: { ...player.chartedBodies, mars: { chartedAt: 10, researchXpAwarded: 0 } }, completedMissions: [{ id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 10 }] }
    act(() => root.render(<MissionBoard catalog={buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: completed })} player={completed} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    expect(element.querySelector('[data-testid="location-step-flyby-mars"]')).toBeNull()
    expect(element.querySelector('[data-testid="location-surface-work"]')?.textContent).toContain('Fit a lander')
    click('mercury')
    expect(element.querySelector('[data-testid="location-step-flyby-mercury"]')).not.toBeNull()
    act(() => root.unmount())
  })

  it('marks a flyby chart as charted but keeps the survey scan open', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], planetScanSatelliteLaunchedAt: 1, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 0 } } }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())
    click('mars'); click('mars')
    expect(element.querySelector('[aria-label="Location scan"]')?.textContent).toContain('Charted by flyby')
    expect(Array.from(element.querySelectorAll('button')).some(button => button.textContent?.trim() === 'Run survey scan')).toBe(true)
    expect(element.querySelector('[data-testid="location-surface-work"]')?.textContent).toContain('Fly by Mars first')
    act(() => root.unmount())
  })

  it('launches the scanning satellite directly from a location before Free Operations', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: false, missionsDone: 0 }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: false, missionsDone: 0, player })
    const accept = vi.fn()
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={accept} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())
    try {
      click('moon')
      const launch = Array.from(element.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Launch scanning satellite') as HTMLButtonElement
      expect(launch).not.toBeNull()
      expect(launch.dataset.testid).toBe('launch-scanning-satellite')
      act(() => launch.click())
      expect(accept).toHaveBeenCalledWith('story-planet-scan-satellite-launch', 'moon')
    } finally { act(() => root.unmount()) }
  })
})

describe('live event map handoff', () => {
  it('opens the real shower without awarding a preview reward and hides its marker after expiry', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-17T12:00:00Z'))
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, missionsDone: 3, showerChains: { 'leonids-2026': { stage: 1 as const, at: Date.parse('2026-11-16T00:00:00Z') } } }
    const before = structuredClone(player)
    const accept = vi.fn()
    const open = vi.fn()
    const render = (p: Player) => act(() => root.render(<MissionBoard catalog={buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: p })} player={p} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={accept} onClose={() => {}} onOpenEvent={open} tutorialBlocked={false} onboardingComplete />))
    const click = (testId: string) => act(() => (element.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement).click())
    try {
      render(player)
      click('map-live-event')
      expect(element.querySelector('[data-testid="map-event-objective"]')?.textContent).toContain('LEO-1')
      expect(element.querySelector('[data-testid="map-event-result"]')?.textContent).toContain('1 / 2')
      expect(player).toEqual(before)
      click('map-event-start')
      expect(accept).not.toHaveBeenCalled()
      expect(open).toHaveBeenCalledWith('leonids-2026')
      clock.mockReturnValue(Date.parse('2026-12-01T12:00:00Z'))
      const earned = { ...player, badges: { 'leonids-2026': { eventId: 'leonids-2026', tier: 'gold' as const, earnedAt: 100 } }, showerChains: { 'leonids-2026': { stage: 2 as const, at: 100 } } }
      render(earned)
      expect(element.querySelector('[data-testid="map-live-event"]')).toBeNull()
      expect(element.querySelector('[data-testid="map-event-readout"]')).toBeNull()
      act(() => root.render(null))
      requestMissionBoardEvent('leonids-2026')
      render(earned)
      click('event-select-leonids-2026')
      expect(element.querySelector('[data-testid="events-card-leonids-2026"]')?.textContent).toContain('GOLD BADGE EARNED')
      expect(earned.badges['leonids-2026'].tier).toBe('gold')
      click('events-back-map')
      expect(element.querySelector('[data-testid="mission-board-events"]')).toBeNull()
    } finally { act(() => root.unmount()); clock.mockRestore() }
  })
})
