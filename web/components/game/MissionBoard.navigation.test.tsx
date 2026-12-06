// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TARGETS } from '@/lib/data/targets'
import { STATIC_CATALOG } from '@/lib/catalog'
import { DEFAULT_STATE } from '@/lib/game-state'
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

  it('opens a planet system before selecting the planet or one of its moons', () => {
    render('system')
    click('mars')
    expect(openMoons).toHaveBeenCalledWith('mars')
    expect(pick).not.toHaveBeenCalled()
    render('moons', 'mars')
    click('phobos')
    expect(pick).toHaveBeenCalledWith('phobos')
    click('mars')
    expect(pick).toHaveBeenCalledWith('mars')
    pick.mockClear(); openMoons.mockClear()
    render('system')
    click('earth')
    expect(openMoons).toHaveBeenCalledWith('earth')
    expect(pick).not.toHaveBeenCalled()
    render('moons', 'earth')
    click('earth')
    expect(pick).toHaveBeenCalledWith('earth')
    render('system')
    click('venus')
    expect(pick).toHaveBeenCalledWith('venus')
  })

  it('only draws the reachable candidates supplied for the current rocket', () => {
    render('system', undefined, ['mars'])
    const mars = element.querySelector('[data-testid="map-node-mars"]')
    expect(mars).not.toBeNull()
    expect(mars?.querySelector('canvas')).toBeNull()
    expect(mars?.querySelector('svg clipPath')).not.toBeNull()
    expect(element.querySelector('[data-testid="map-node-neptune"]')).toBeNull()
    expect(element.querySelector('[data-testid="map-view-inner"]')).not.toBeNull()
    expect(element.querySelector('[data-testid="map-view-outer"]')).not.toBeNull()
  })
})

describe('location mission list', () => {
  it('opens a new agency at the Moon with the exploration-led satellite objective', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, missionsDone: 0 }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 0, player })
    try {
      act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
      expect(element.querySelector('[data-testid="map-node-moon"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="solar-system-onboarding"]')?.textContent).toContain('Start with the Moon')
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

  it('shows flyby and orbit missions when a player opens Mars', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], chartedBodies: { mercury: { chartedAt: 1, researchXpAwarded: 0 } } }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    const accept = vi.fn()
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={accept} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())
    click('mars'); click('mars')
    expect(element.querySelector('[data-testid="location-step-flyby-mars"]')?.textContent).toContain('Flyby')
    expect(element.querySelector('[data-testid="location-step-probe-launch-mars"]')?.textContent).toContain('Survey probe')
    act(() => (element.querySelector('[data-testid="map-back"]') as HTMLButtonElement).click())
    click('mercury')
    const flyby = element.querySelector('[data-testid="location-step-flyby-mercury"] button') as HTMLButtonElement
    expect(flyby.disabled).toBe(false)
    act(() => flyby.click())
    expect(accept).toHaveBeenCalledWith('flyby-mercury')
    act(() => root.unmount())
  })

  it('launches the scanning satellite directly from a location before Free Operations', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: false, missionsDone: 3 }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: false, missionsDone: 3, player })
    const accept = vi.fn()
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={accept} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())
    try {
      click('mars'); click('mars')
      const launch = Array.from(element.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Launch scanning satellite') as HTMLButtonElement
      expect(launch).not.toBeNull()
      expect(launch.dataset.testid).toBe('launch-scanning-satellite')
      act(() => launch.click())
      expect(accept).toHaveBeenCalledWith('story-planet-scan-satellite-launch', 'mars')
    } finally { act(() => root.unmount()) }
  })
})

describe('live event map handoff', () => {
  it('opens the real shower without awarding a preview reward and hides its marker after expiry', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-17T12:00:00Z'))
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, missionsDone: 3, orionidsEventStage: 3 as const }
    const before = structuredClone(player)
    const accept = vi.fn()
    const open = vi.fn()
    const render = (p: typeof player) => act(() => root.render(<MissionBoard catalog={buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player: p })} player={p} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={accept} onClose={() => {}} onOpenEvent={open} tutorialBlocked={false} onboardingComplete />))
    const click = (testId: string) => act(() => (element.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement).click())
    try {
      render(player)
      click('map-live-event')
      expect(element.querySelector('[data-testid="map-event-objective"]')?.textContent).toContain('catch 20 fragments')
      expect(element.querySelector('[data-testid="map-event-result"]')?.textContent).toContain('0 / 2')
      expect(player).toEqual(before)
      click('map-event-start')
      expect(accept).toHaveBeenCalledWith('self-directed-leonids-shower-run')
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
      click('events-back-research')
      expect(open).toHaveBeenCalledWith('community-research')
    } finally { act(() => root.unmount()); clock.mockRestore() }
  })
})
