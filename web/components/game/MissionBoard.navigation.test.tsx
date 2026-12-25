// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MARS_GLOBE_ART } from '@/lib/body-art'
import { TARGETS } from '@/lib/data/targets'
import { STATIC_CATALOG } from '@/lib/catalog'
import { DEFAULT_STATE } from '@/lib/game-state'
import type { Player } from '@/lib/game-types'
import type { MissionPlan } from '@/lib/mission-planner'
import { buildRuntimeCatalog } from '@/lib/runtimeCatalog'
import { formatCurrency } from '@/lib/format'
import { workshopPartPrice } from '@/lib/launchpad/workshop'
import { requestMissionBoardEvent, requestMissionBoardScan, requestMissionBoardSite } from '@/lib/mission-board-nav'
import MissionBoard, { GalaxyMap } from './MissionBoard'

vi.mock('./screens/SolarOrbitGlobe', () => ({ default: () => null }))
vi.mock('./screens/MapPlanet3D', () => ({ default: () => null }))

describe('solar system navigation', () => {
  let element: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  const pick = vi.fn()
  const openMoons = vi.fn()
  beforeEach(() => { element = document.createElement('div'); root = createRoot(element); pick.mockClear(); openMoons.mockClear() })
  const render = (view: 'system' | 'moons' | 'outer', moonParentId?: string, candidates?: string[]) => act(() => root.render(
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
    expect(pick).toHaveBeenCalledWith('earth')
    expect(openMoons).not.toHaveBeenCalled()
    render('system')
    click('venus')
    expect(pick).toHaveBeenCalledWith('venus')
  })

  it('does not draw Earth in an outer-system preview', () => {
    render('outer')
    expect(element.querySelector('[data-testid="map-node-earth"]')).toBeNull()
    expect(element.querySelector('[data-testid="map-node-uranus"]')).not.toBeNull()
    expect((element.querySelector('[data-testid="map-view-inner"]') as HTMLButtonElement).disabled).toBe(false)
  })

  it('only draws the reachable candidates supplied for the current rocket', () => {
    render('system', undefined, ['mars'])
    const mars = element.querySelector('[data-testid="map-node-mars"]')
    expect(mars).not.toBeNull()
    expect(mars?.getAttribute('data-texture')).toBe('mars')
    expect(mars?.getAttribute('data-planet-art')).toBe(MARS_GLOBE_ART)
    expect(mars?.querySelector('canvas')).toBeNull()
    expect(mars?.querySelector('svg clipPath')).toBeNull()
    expect(element.querySelector('[data-testid="map-node-neptune"]')).toBeNull()
    expect(element.querySelector('[data-testid="map-view-inner"]')).not.toBeNull()
    expect(element.querySelector('[data-testid="map-view-outer"]')).not.toBeNull()
  })
})

describe('location mission list', () => {
  it('opens the board on the charted body after the first scan, not on the Moon', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, missionsDone: 1, planetScanSatelliteLaunchedAt: 123, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'story-planet-scan-satellite-launch', title: 'Launch scanning satellite to Mars', targetId: 'mars', completedAt: 1 }] }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 1, player })
    try {
      act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
      expect(element.querySelector('[data-testid="map-first-scan-prompt"]')).toBeNull()
      expect(element.querySelector('[data-testid="mission-board-solar"] h2')?.textContent).toBe('Mars')
      expect(element.querySelector('[data-testid="location-next-action"]')?.textContent).toContain('Fly by Mars')
    } finally { act(() => root.unmount()) }
  })

  it('keeps client work and self-directed flight planning closed until the first outpost', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, missionsDone: 2, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 1 }] }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 2, player })
    const clientCard = { mission: STATIC_CATALOG.missions[0], client: Object.values(STATIC_CATALOG.clients)[0] ?? null, targetCount: 1, targetIds: ['itokawa'], displayPayout: 1000000, unlocked: true, isStoryMission: false, cardState: 'available' as const, lockedDetail: undefined, routeLabel: undefined }
    try {
      act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[clientCard]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
      expect(element.querySelector('[data-testid="mission-board-solar"] h2')?.textContent).toBe('Mars')
      expect(element.querySelector('[data-testid="location-next-orbiter"]')?.textContent).toContain('Insert orbiter')
      expect(element.querySelector('[data-testid="location-plan-mining-flight"]')).toBeNull()
      expect(Array.from(element.querySelectorAll('button')).some(button => button.textContent?.trim() === 'Plan another mission')).toBe(false)
      act(() => (element.querySelector('[data-testid="mission-board-contracts"]') as HTMLButtonElement).click())
      expect(element.querySelector('[data-testid="contracts-outpost-locked"]')).not.toBeNull()
      expect(element.querySelector('[data-testid^="contract-card-"]')).toBeNull()
      act(() => (element.querySelector('[data-testid="index-back-map"]') as HTMLButtonElement).click())
      act(() => (element.querySelector('[data-testid="mission-board-storylines"]') as HTMLButtonElement).click())
      expect(element.querySelector('[data-testid="storyline-step-self-directed-prospecting"]')).toBeNull()
      expect(Array.from(element.querySelectorAll('button')).some(button => button.textContent?.trim() === 'Plan a mining flight')).toBe(false)
    } finally { act(() => root.unmount()) }
  })

  it('opens a new agency at the Moon and offers the scanning satellite before other work', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: false, missionsDone: 0 }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: false, missionsDone: 0, player })
    const clientCard = { mission: STATIC_CATALOG.missions[0], client: Object.values(STATIC_CATALOG.clients)[0] ?? null, targetCount: 1, targetIds: ['itokawa'], displayPayout: 1000000, unlocked: true, isStoryMission: false, cardState: 'available' as const, lockedDetail: undefined, routeLabel: undefined }
    try {
      act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[clientCard]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
      expect(element.querySelector('[data-testid="map-first-scan-prompt"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="mission-board-solar"]')).toBeNull()
      act(() => (element.querySelector('[data-testid="map-node-moon"]') as HTMLButtonElement).click())
      expect(element.querySelector('[data-testid="mission-board-solar"] h2')?.textContent).toBe('Moon')
      expect(element.querySelector('[data-testid="map-first-scan-prompt"]')).toBeNull()
      expect(element.querySelector('[data-testid="location-next-action"]')?.textContent).toContain('Scan · flyby · orbiter · lander · outpost')
      expect(element.querySelector('[data-testid="location-next-scan-launch"]')?.textContent).toBe('Launch scanning satellite')
      act(() => (element.querySelector('[data-testid="mission-board-contracts"]') as HTMLButtonElement).click())
      expect(element.querySelector('[data-testid="contracts-outpost-locked"]')).not.toBeNull()
      expect(element.querySelector('[data-testid^="contract-card-"]')).toBeNull()
      expect(element.querySelector('[data-testid="mission-board-contracts"]')?.textContent).toContain('0')
    } finally { act(() => root.unmount()) }
  })

  it('a saved Uranus chart returns to inner map without reopening a forbidden route', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, chartedBodies: { uranus: { chartedAt: 1, researchXpAwarded: 12 } } }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 0, player })
    try {
      requestMissionBoardSite('free', 'uranus')
      act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
      expect(element.querySelector('[data-testid="galaxy-map"]')?.getAttribute('data-view')).toBe('inner')
      expect(element.querySelector('[data-testid="map-node-uranus"]')).toBeNull()
      expect((element.querySelector('[data-testid="map-view-outer"]') as HTMLButtonElement).disabled).toBe(true)
      expect(element.querySelector('[data-testid="mission-board-solar"] h2')).toBeNull()
      act(() => (element.querySelector('[data-testid="map-view-inner"]') as HTMLButtonElement).click())
      expect(element.querySelector('[data-testid="galaxy-map"]')?.getAttribute('data-view')).toBe('inner')
      expect(element.querySelector('[data-testid="location-next-action"]')).toBeNull()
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
      expect(element.querySelector('[data-testid="map-node-mars"] canvas')).toBeNull()
      expect(element.querySelector('[data-testid="galaxy-map"] canvas')).not.toBeNull()
      expect(element.querySelector('[data-testid="map-node-mars"] svg clipPath')).toBeNull()
      for (const region of ['outer', 'belt']) {
        const button = element.querySelector(`[data-testid="map-view-${region}"]`) as HTMLButtonElement
        expect(button.disabled).toBe(true)
        expect(button.textContent).toContain('Locked')
        act(() => button.click())
        expect(element.querySelector('[data-testid="galaxy-map"]')?.getAttribute('data-view')).toBe('inner')
      }
    } finally { act(() => root.unmount()) }
  })

  it('offers the scanning satellite on an uncharted location and holds the flyby', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], chartedBodies: { mercury: { chartedAt: 1, researchXpAwarded: 0 } } }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    const accept = vi.fn()
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={accept} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())
    click('mars'); click('mars')
    expect(element.querySelector('[data-testid="mission-board-solar"] h2')?.textContent).toBe('Mars')
    // The scanning satellite charts the body; the flyby is a later close pass.
    expect(element.querySelector('[data-testid="location-next-summary"]')?.textContent).toContain('Chart this location')
    expect(element.querySelector('[data-testid="location-next-summary"]')?.textContent).not.toContain('Fly by Mars to chart it')
    expect(element.querySelector('[data-testid="location-step-flyby-mars"]')).not.toBeNull()
    expect(element.querySelector('[data-testid="location-step-flyby-mars"]')?.textContent).toContain('Locked')
    expect(element.querySelector('[data-testid="location-step-flyby-mars"]')?.textContent).toContain('Chart Mars with the scanning satellite first')
    expect((element.querySelector('[data-testid="location-step-flyby-mars"] button') as HTMLButtonElement)?.disabled).toBe(true)
    act(() => root.unmount())
  })

  it('routes a ready destination to the lander fitting station when the lander is missing', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 1 }, { id: 'orbiter-mars', title: 'Mars orbital insertion', targetId: 'mars', completedAt: 2 }] }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    const openWorkshop = vi.fn()
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} onOpenWorkshop={openWorkshop} tutorialBlocked={false} onboardingComplete />))
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())
    click('mars')
    expect(element.querySelector('[data-testid="location-next-summary"]')?.textContent).toContain('Lander not fitted')
    const workshopCost = element.querySelector('[data-testid="location-next-cost"]')?.textContent ?? ''
    expect(workshopCost).toContain('Lander module')
    expect(workshopCost).toContain('Workshop price')
    expect(workshopCost).toContain(formatCurrency(workshopPartPrice('lander-module-t1', player), { compact: true }))
    expect(element.querySelector('[data-testid="location-next-summary"]')?.textContent).not.toContain('Workshop')
    act(() => (element.querySelector('[data-testid="location-next-workshop"]') as HTMLButtonElement).click())
    expect(openWorkshop).toHaveBeenCalledOnce()
    act(() => root.unmount())
  })

  it('offers orbital insertion after flyby and before lander preparation', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 1 }] }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = () => act(() => (element.querySelector('[data-testid="map-node-mars"]') as HTMLButtonElement).click())
    click(); click()
    expect(element.querySelector('[data-testid="location-next-orbiter"]')?.textContent).toContain('Insert orbiter · Mars')
    expect(element.querySelector('[data-testid="location-next-summary"]')?.textContent).toContain('orbital probe')
    act(() => root.unmount())
  })

  it('keeps completed scan and flyby out of the active list and preserves history', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'flyby-mars', title: 'Mars flyby', completedAt: 1 }] }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())
    click('mars'); click('mars')
    expect(element.querySelector('[data-testid="location-step-flyby-mars"]')).toBeNull()
    // Completed runs are no longer shown in the default active view; they live on the History tab.
    expect(element.querySelector('[data-testid="location-mission-history"]')).toBeNull()
    expect(element.querySelector('[data-testid="location-progress-label"]')).toBeNull()
    expect(element.querySelector('[data-testid="location-next-action"] ol li')?.getAttribute('data-state')).toBe('done')
    const historyTab = element.querySelector('[data-testid="location-tab-history"]') as HTMLButtonElement
    expect(historyTab.textContent).toContain('History · 1')
    act(() => historyTab.click())
    expect(element.querySelector('[data-testid="location-mission-history"]')?.textContent).toContain('Mars flyby')
    act(() => root.unmount())
  })

  it('identifies each completed Mars run with a date, badge, reward and a way back to the probe or landing site', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = {
      ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 5, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'],
      chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } },
      completedMissions: [
        { id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: Date.parse('2026-12-20T09:00:00Z'), runId: 'flyby-1', kind: 'program' as const, researchXpAwarded: 12 },
        { id: 'orbiter-mars', title: 'Mars orbital insertion', targetId: 'mars', completedAt: Date.parse('2026-12-21T10:30:00Z'), runId: 'orbiter-1', kind: 'program' as const, researchXpAwarded: 12 },
        { id: 'lander-mars', title: 'Mars lander touchdown', targetId: 'mars', completedAt: Date.parse('2026-12-22T11:45:00Z'), runId: 'lander-1', kind: 'program' as const, researchXpAwarded: 12 },
      ],
      landedSites: { mars: { landedAt: Date.parse('2026-12-22T11:45:00Z'), zone: 'prime' as const } },
    }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 5, player })
    document.body.appendChild(element)
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())
    click('mars')
    try {
      expect(element.querySelector('[data-testid="location-mission-history"]')).toBeNull()
      const historyTab = element.querySelector('[data-testid="location-tab-history"]') as HTMLButtonElement
      expect(historyTab.textContent).toContain('History · 3')
      act(() => historyTab.click())
      const history = element.querySelector('[data-testid="location-mission-history"]')
      expect(history).not.toBeNull()
      expect(history?.textContent).toContain('Completed here · 3')
      const flybyRun = element.querySelector('[data-testid="location-completed-run-flyby-mars"]')
      expect(flybyRun?.textContent).toContain('Flyby')
      expect(flybyRun?.textContent).toContain('20 Dec 2026')
      expect(flybyRun?.textContent).toContain('Flyby of Mars completed')
      expect(flybyRun?.textContent).toContain('Research +12 XP')
      expect(flybyRun?.querySelector('button')).toBeNull()
      const orbiterRun = element.querySelector('[data-testid="location-completed-run-orbiter-mars"]')
      expect(orbiterRun?.textContent).toContain('Orbiter')
      expect(orbiterRun?.textContent).toContain('21 Dec 2026')
      expect(orbiterRun?.textContent).toContain('Stable orbit achieved at Mars')
      const probePanel = element.querySelector('[data-testid="location-orbital-probe"]')
      expect(probePanel?.textContent).toContain('Orbital probe · Mars')
      expect(probePanel?.textContent).toContain('21 Dec 2026')
      const landerRun = element.querySelector('[data-testid="location-completed-run-lander-mars"]')
      expect(landerRun?.textContent).toContain('Lander')
      expect(landerRun?.textContent).toContain('22 Dec 2026')
      expect(landerRun?.textContent).toContain('Lander touchdown recorded at Mars')
      const probeLink = element.querySelector('[data-testid="location-revisit-probe-orbiter-mars"]') as HTMLButtonElement
      expect(probeLink.textContent).toContain('View orbital probe')
      act(() => probeLink.click())
      expect(document.activeElement).toBe(element.querySelector('[data-testid="location-orbital-probe"]'))
      const siteLink = element.querySelector('[data-testid="location-revisit-site-lander-mars"]') as HTMLButtonElement
      expect(siteLink.textContent).toContain('View landing site')
      act(() => siteLink.click())
      // The landing site lives on the Overview tab while the outpost is still being built.
      expect(element.querySelector('[data-testid="location-next-action"]')).not.toBeNull()
      expect(document.activeElement?.id).toBe('location-outpost-site')
    } finally { act(() => root.unmount()); element.remove() }
  })

  it('shows the actual pressure-rated surface lock for Venus', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], chartedBodies: { venus: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'flyby-venus', title: 'Venus flyby', targetId: 'venus', completedAt: 1 }, { id: 'orbiter-venus', title: 'Venus orbital insertion', targetId: 'venus', completedAt: 2 }] }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())
    click('venus'); click('venus')
    expect(element.querySelector('[data-testid="location-next-summary"]')?.textContent).toContain('no pressure-rated landing kit is available')
    expect(element.querySelector('[data-testid="location-next-alternate"]')).not.toBeNull()
    act(() => root.unmount())
  })

  it('routes the next location action to its standalone lander mission', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], shipCustomizerParts: { lander: 'lander-module-t1' }, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 1 }, { id: 'orbiter-mars', title: 'Mars orbital insertion', targetId: 'mars', completedAt: 2 }] }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    const accept = vi.fn()
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={accept} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (testId: string) => act(() => (element.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement).click())
    click('map-node-mars'); click('map-node-mars')
    const action = element.querySelector('[data-testid="location-next-lander"]') as HTMLButtonElement
    expect(action.disabled).toBe(false)
    expect(element.querySelector('[data-testid="location-next-outpost"]')).toBeNull()
    expect(element.querySelector('[data-testid="location-plan-mining-flight"]')).toBeNull()
    click('location-next-lander')
    expect(accept).toHaveBeenCalledWith('lander-mars', 'mars')
    act(() => root.unmount())
  })

  it('keeps the legacy rover outpost planner reachable for an older landing receipt', async () => {
    window.matchMedia = () => ({ matches: true, media: '', onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], shipCustomizerParts: { lander: 'lander-module-t1' }, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 1 }, { id: 'orbiter-mars', title: 'Mars orbital insertion', targetId: 'mars', completedAt: 2 }, { id: 'rover-landing-mars', title: 'Mars rover landing', targetId: 'mars', completedAt: 3 }] }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (testId: string) => act(() => (element.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement).click())
    click('map-node-mars'); click('map-node-mars')
    expect(element.querySelector('[data-testid="location-next-summary"]')?.textContent).toContain('saved foundation and structures')
    expect(element.querySelector('[data-testid="location-next-summary"]')?.textContent).not.toContain('Delivery unavailable')
    click('location-next-outpost')
    await vi.waitFor(async () => {
      await act(async () => {})
      expect(element.querySelector('[data-testid="mission-planner"]')).not.toBeNull()
    }, { timeout: 5000 })
    expect((element.querySelector('[data-testid="planner-work-mine"]') as HTMLButtonElement).getAttribute('aria-pressed')).toBe('true')
    expect((element.querySelector('[data-testid="planner-destination"]') as HTMLSelectElement).value).toBe('mars')
    act(() => root.unmount())
  })

  it('opens a construction-parts delivery plan only after standalone touchdown', async () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, stash: { aluminium: 4, silicon: 4, nickel: 2, iron: 12 }, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], shipCustomizerParts: { lander: 'lander-module-t1' }, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 1 }, { id: 'orbiter-mars', title: 'Mars orbital insertion', targetId: 'mars', completedAt: 2 }], landedSites: { mars: { landedAt: 4, zone: 'prime' as const } } }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    const review = vi.fn()
    const save = vi.fn((plan: MissionPlan) => {
      currentPlayer = { ...currentPlayer, missionPlans: { [plan.id]: plan } }
      render()
    })
    let currentPlayer: Player = player
    const render = () => act(() => root.render(<MissionBoard catalog={catalog} player={currentPlayer} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={review} onSavePlan={save} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    render()
    const click = (testId: string) => act(() => (element.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement).click())
    click('map-node-mars'); click('map-node-mars')
    expect(element.querySelector('[data-testid="location-next-summary"]')?.textContent).toContain('Send construction parts here')
    expect(element.querySelector('[data-testid="location-next-outpost"]')).toBeNull()
    click('location-next-parts')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })
    const cargoClick = (testId: string) => act(() => (document.body.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement).click())
    const loader = document.body.querySelector('[data-testid="outpost-cargo-loader"]')
    expect(loader).not.toBeNull()
    expect(loader?.textContent).toContain('Mars outpost kit')
    expect((document.body.querySelector('[data-testid="cargo-build-rocket"]') as HTMLButtonElement).disabled).toBe(true)
    cargoClick('cargo-load-aluminium'); cargoClick('cargo-load-silicon'); cargoClick('cargo-load-nickel')
    expect((document.body.querySelector('[data-testid="cargo-build-rocket"]') as HTMLButtonElement).disabled).toBe(false)
    cargoClick('cargo-build-rocket')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ targetId: 'mars', work: 'deliver', zone: 'prime', outpostKit: true }))
    expect(review).toHaveBeenCalledWith(save.mock.calls[0][0].id, 'mars')
    act(() => root.unmount())
  })

  it('loads all three construction kits into one outpost rocket launch', async () => {
    window.matchMedia = () => ({ matches: true, media: '', onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, stash: { aluminium: 4, silicon: 4, nickel: 2, iron: 12 }, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], shipCustomizerParts: { lander: 'lander-module-t1' }, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 1 }, { id: 'orbiter-mars', title: 'Mars orbital insertion', targetId: 'mars', completedAt: 2 }], landedSites: { mars: { landedAt: 4, zone: 'prime' as const } }, deliveryReceipts: { first: { targetId: 'mars', zone: 'prime' as const, at: 5, cargo: { silicon: 4 } } } }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    const save = vi.fn((plan: MissionPlan) => {
      currentPlayer = { ...currentPlayer, missionPlans: { [plan.id]: plan } }
      render()
    })
    let currentPlayer: Player = player
    const render = () => act(() => root.render(<MissionBoard catalog={catalog} player={currentPlayer} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onSavePlan={save} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    render()
    const click = (testId: string) => act(() => (element.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement).click())
    click('map-node-mars'); click('map-node-mars')
    click('location-next-parts')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })
    const cargoClick = (testId: string) => act(() => (document.body.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement).click())
    expect(document.body.querySelector('[data-testid="outpost-cargo-loader"]')).not.toBeNull()
    expect((document.body.querySelector('[data-testid="cargo-build-rocket"]') as HTMLButtonElement).disabled).toBe(true)
    cargoClick('cargo-load-aluminium'); cargoClick('cargo-load-silicon'); cargoClick('cargo-load-nickel')
    expect((document.body.querySelector('[data-testid="cargo-build-rocket"]') as HTMLButtonElement).disabled).toBe(false)
    cargoClick('cargo-build-rocket')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ targetId: 'mars', zone: 'prime', outpostKit: true }))
    expect((document.body.querySelector('[data-testid="cargo-build-rocket"]') as HTMLButtonElement).disabled).toBe(true)
    act(() => root.unmount())
  })

  it('preserves the existing client mission entry for saved outposts', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 4, firstOutpostPlacedAt: 123, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: 1 }, { id: 'orbiter-mars', title: 'Mars orbital insertion', targetId: 'mars', completedAt: 2 }, { id: 'rover-landing-mars', title: 'Mars rover landing', targetId: 'mars', completedAt: 3 }] }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 4, player })
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (testId: string) => act(() => (element.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement).click())
    click('map-node-mars'); click('map-node-mars')
    expect(element.querySelector('[data-testid="location-next-clients"]')?.textContent).toBe('View client missions')
    act(() => root.unmount())
  })

  it('marks a chart without scan XP as charted and keeps the survey scan open', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...DEFAULT_STATE.player, explorationUnlocked: true, missionsDone: 3, placed: ['launchpad', 'control-station'], agencyUnlocks: ['launch', 'data-hub'], planetScanSatelliteLaunchedAt: 1, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 0 } } }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="map-node-${id}"]`) as HTMLButtonElement).click())
    click('mars'); click('mars')
    expect(element.querySelector('[data-testid="location-next-summary"]')?.textContent).toContain('Fly by Mars')
    expect(Array.from(element.querySelectorAll('button')).some(button => button.textContent?.trim() === 'Run survey scan')).toBe(true)
    act(() => root.unmount())
  })

  it('opens the active scan directly when the Base next step asks for it', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, missionsDone: 3, planetScanSatelliteLaunchedAt: 1, activeScan: { targetId: 'mars', startedAt: 1000, readings: 1, aim: 180 } }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    try {
      requestMissionBoardScan('mars')
      act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
      expect(element.querySelector('[data-testid="location-scan"] h1')?.textContent).toBe('Mars')
      expect(element.querySelector('[data-testid="scan-aim"]')).not.toBeNull()
    } finally { act(() => root.unmount()) }
  })

  it('opens the board on the body named by the next step', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, missionsDone: 3, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } } }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, player })
    try {
      requestMissionBoardSite('free', 'mars')
      act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
      expect(element.querySelector('[data-testid="mission-board-solar"] h2')?.textContent).toBe('Mars')
    } finally { act(() => root.unmount()) }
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
      expect(launch.dataset.testid).toBe('location-next-scan-launch')
      act(() => launch.click())
      expect(accept).toHaveBeenCalledWith('story-planet-scan-satellite-launch', 'moon')
    } finally { act(() => root.unmount()) }
  })

  it('blocks the outer region but still allows an inner-world scanning launch', () => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const player = { ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: false, missionsDone: 0 }
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: false, missionsDone: 0, player })
    const accept = vi.fn()
    const click = (id: string) => act(() => (element.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement).click())
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={accept} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
    try {
      expect((element.querySelector('[data-testid="map-view-outer"]') as HTMLButtonElement).disabled).toBe(true)
      expect(element.querySelector('[data-testid="map-node-uranus"]')).toBeNull()
      expect(accept).not.toHaveBeenCalled()
      click('map-node-mars')
      expect(element.querySelector('[data-testid="mission-board-solar"] h2')?.textContent).toBe('Mars')
      const launch = element.querySelector('[data-testid="location-next-scan-launch"]') as HTMLButtonElement
      expect(launch.disabled).toBe(false)
      act(() => launch.click())
      expect(accept).toHaveBeenCalledWith('story-planet-scan-satellite-launch', 'mars')
    } finally { act(() => root.unmount()) }
  })
})

describe('full solar system mission access', () => {
  const exploring = (patch: Partial<Player> = {}): Player => ({
    ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, missionsDone: 9,
    completedMissions: [{ id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: 1 }],
    ...patch,
  })
  const renderBoard = (player: Player, accept = vi.fn(), cards: Parameters<typeof MissionBoard>[0]['cards'] = [], extra: Partial<Parameters<typeof MissionBoard>[0]> = {}) => {
    const element = document.createElement('div')
    const root = createRoot(element)
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: player.missionsDone, player })
    act(() => root.render(<MissionBoard catalog={catalog} player={player} cards={cards} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={accept} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete {...extra} />))
    const clickTestId = (testId: string) => act(() => (element.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement).click())
    return { element, root, accept, clickTestId }
  }

  it('shows local client mining at built outposts, hides legacy client flights, and retains self-directed planning', () => {
    const player = exploring({ firstOutpostPlacedAt: 1, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, landedSites: {mars:{landedAt:1,zone:'prime'}}, outposts:{'solar:mars:prime':{targetId:'mars',zone:'prime',builtAt:1}} })
    const clientCard = { mission: STATIC_CATALOG.missions[0], client: Object.values(STATIC_CATALOG.clients)[0] ?? null, targetCount: 1, targetIds: ['itokawa'], displayPayout: 1000000, unlocked: true, isStoryMission: false, cardState: 'available' as const, lockedDetail: undefined, routeLabel: undefined }
    const { element, root, clickTestId } = renderBoard(player, vi.fn(), [clientCard])
    try {
      clickTestId('mission-board-contracts')
      expect(element.querySelector('[data-testid="contracts-outpost-locked"]')).toBeNull()
      expect(element.querySelector(`[data-testid="contract-card-${STATIC_CATALOG.missions[0].id}"]`)).toBeNull()
      expect(element.querySelector(`[data-testid="contract-select-${STATIC_CATALOG.missions[0].id}"]`)).toBeNull()
      const localMining = element.querySelector('[data-testid="local-client-mining"]')
      expect(localMining?.textContent).toContain("Station a rover")
      expect(localMining?.textContent).toContain("6 Uranium")
      expect(element.querySelector('[data-testid="map-node-mars"]')?.getAttribute('aria-pressed')).toBe('true')
      expect(element.querySelector('[data-testid="location-client-jobs"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="location-plan-mining-flight"]')).toBeNull()
      clickTestId('mission-board-storylines')
      const planMining = element.querySelector('[data-testid="location-plan-mining-flight"]') as HTMLButtonElement
      expect(planMining).not.toBeNull()
      expect(planMining.textContent).toBe('Plan a mining flight')
      expect(element.querySelector('[data-testid="location-self-directed"]')?.textContent).toContain('No client payout')
      expect(element.querySelector('[data-testid="location-self-directed"]')?.textContent).toContain('Explorer from')
    } finally { act(() => root.unmount()) }
  })

  it('keeps both outer system and asteroid belt locked for progressed agencies', () => {
    const { element, root, accept } = renderBoard(exploring({ chartedBodies: { psyche: { chartedAt: 1, researchXpAwarded: 12 }, jupiter: { chartedAt: 1, researchXpAwarded: 12 } } }))
    try {
      for (const region of ['outer', 'belt']) {
        const button = element.querySelector(`[data-testid="map-view-${region}"]`) as HTMLButtonElement
        expect(button.disabled).toBe(true)
        act(() => button.click())
      }
      expect(element.querySelector('[data-testid="map-node-psyche"]')).toBeNull()
      expect(element.querySelector('[data-testid="map-node-jupiter"]')).toBeNull()
      expect(element.querySelector('[data-testid="map-node-europa"]')).toBeNull()
      expect(accept).not.toHaveBeenCalled()
    } finally { act(() => root.unmount()) }
  })

  it('lists only actionable storylines and self-directed flights, not locked future flights', () => {
    const player = exploring({ chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, firstOutpostPlacedAt: 1 })
    const { element, root, accept, clickTestId } = renderBoard(player)
    try {
      clickTestId('mission-board-storylines')
      expect(element.querySelector('[data-testid="mission-board-storylines"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="mission-board-storylines"]')?.textContent).toContain('Agency missions')
      expect(element.querySelector('[data-testid="storyline-group-any"]')?.textContent).toContain('Self-directed flights')
      expect(element.querySelector('[data-testid="storyline-step-self-directed-prospecting"]')?.textContent).toContain('Open prospecting flight')
      expect(element.querySelector('[data-testid="storyline-step-flyby-mars"]')).not.toBeNull()
      // Locked future flights stay in the catalog and progression chain, but not in the menu.
      expect(element.querySelector('[data-testid="storyline-step-flyby-neptune"]')).toBeNull()
      expect(element.querySelector('[data-testid="storyline-step-lander-neptune"]')).toBeNull()
      const cards = Array.from(element.querySelectorAll('[data-testid^="storyline-step-"]'))
      expect(cards.length).toBeGreaterThan(0)
      expect(cards.every(card => card.textContent?.includes('Locked') === false)).toBe(true)
      clickTestId('storyline-select-flyby-mars')
      expect(accept).toHaveBeenCalledWith('flyby-mars')
      clickTestId('storyline-open-flyby-mars')
      expect(element.querySelector('[data-testid="mission-board-solar"] h2')?.textContent).toBe('Mars')
    } finally { act(() => root.unmount()) }
  })

  it('sends ended event actions to their matching contracts or an event notice', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-17T12:00:00Z'))
    const { element, root, clickTestId } = renderBoard(exploring())
    try {
      act(() => root.render(null))
      requestMissionBoardEvent('draconids-2026')
      const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 9, player: exploring() })
      act(() => root.render(<MissionBoard catalog={catalog} player={exploring()} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={() => {}} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete />))
      clickTestId('event-action-draconids-2026')
      expect(element.querySelector('[data-testid="mission-board-contracts"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="event-contract-filter-draconids-2026"]')?.textContent).toContain('Draconids Dragon Dust')
      clickTestId('index-back-map')
      clickTestId('mission-board-storylines')
      clickTestId('mission-board-special-events')
      clickTestId('event-select-geminids-2026')
      clickTestId('event-action-geminids-2026')
      expect(element.querySelector('[data-testid="event-notice"]')?.textContent).toContain('has ended')
    } finally { act(() => root.unmount()); clock.mockRestore() }
  })

  it('opens a storyline free flight on a plan that already passes the checks', async () => {
    window.matchMedia = () => ({ matches: true, media: '', onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })
    const player = exploring({
      placed: ['launchpad', 'surface-silo', 'control-station'], agencyUnlocks: ['launch', 'ore-storage', 'data-hub'],
      chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } }, probes: {}, firstOutpostPlacedAt: 1,
      completedMissions: [
        { id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: 1 },
        { id: 'orbiter-moon', title: 'Moon orbital insertion', targetId: 'moon', completedAt: 2 },
      ],
    })
    const { element, root, clickTestId } = renderBoard(player, vi.fn(), [], {
      initialPlan: { id: 'self-plan-done-survey', targetId: 'moon', work: 'survey', mineral: '', amount: 6, createdAt: 1 },
    })
    try {
      clickTestId('mission-board-storylines')
      if (element.querySelector('[data-testid="all-agency-missions"]')) clickTestId('all-agency-missions')
      clickTestId('storyline-plan-self-directed-prospecting')
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 150)) })
      expect(element.querySelector('[data-testid="mission-planner"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="planner-work-mine"]')?.getAttribute('aria-pressed')).toBe('true')
      expect((element.querySelector('[data-testid="planner-destination"]') as HTMLSelectElement)?.value).toBe('moon')
      expect(element.querySelector('[data-testid="mission-planner"]')?.textContent).not.toContain('Chart Mercury with the scanning satellite first.')
      expect(element.querySelector('[data-testid="planner-work-survey"]')).toBeNull()
    } finally { act(() => root.unmount()) }
  })

  it('hides survey work in the free-flight planner and still saves a mining plan', async () => {
    window.matchMedia = () => ({ matches: true, media: '', onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })
    let current = exploring({
      placed: ['launchpad', 'surface-silo', 'control-station'], agencyUnlocks: ['launch', 'ore-storage', 'data-hub'], firstOutpostPlacedAt: 1,
      chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } }, probes: {},
      completedMissions: [
        { id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: 1 },
        { id: 'orbiter-moon', title: 'Moon orbital insertion', targetId: 'moon', completedAt: 2 },
      ],
    })
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 9, player: current })
    const accept = vi.fn()
    const element = document.createElement('div')
    const root = createRoot(element)
    const render = () => act(() => root.render(<MissionBoard catalog={catalog} player={current} cards={[]} selectedIndex={0} onSelectRelative={() => {}} onSelectMission={() => {}} onAccept={accept} onClose={() => {}} onOpenEvent={() => {}} tutorialBlocked={false} onboardingComplete onSavePlan={plan => { current = { ...current, missionPlans: { ...current.missionPlans, [plan.id]: plan } } }} />))
    const clickTestId = (testId: string) => act(() => (element.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement).click())
    try {
      render()
      clickTestId('mission-board-storylines')
      if (element.querySelector('[data-testid="all-agency-missions"]')) clickTestId('all-agency-missions')
      clickTestId('storyline-plan-self-directed-prospecting')
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 150)) })
      expect(element.querySelector('[data-testid="planner-work-survey"]')).toBeNull()
      expect(element.querySelector('[data-testid="mission-planner"]')?.textContent).not.toContain('Sectors to map')
      expect(element.querySelector('[data-testid="planner-work-mine"]')?.getAttribute('aria-pressed')).toBe('true')
      const saveButton = element.querySelector('[data-testid="planner-save"]') as HTMLButtonElement
      expect(saveButton.disabled).toBe(false)
      act(() => saveButton.click())
      render()
      const savedPlan = Object.values(current.missionPlans ?? {}).find(plan => plan.work === 'mine')
      expect(savedPlan?.amount).toBe(3)
      expect(element.querySelector('[data-testid="mission-planner"]')?.textContent).toContain('mine · Moon · 3')
      const reviewButton = element.querySelector('[data-testid="planner-review"]') as HTMLButtonElement
      expect(reviewButton.disabled).toBe(false)
      act(() => reviewButton.click())
      expect(accept).toHaveBeenCalledWith(savedPlan?.id)
    } finally { act(() => root.unmount()) }
  })

  it('shows outpost structures on the Outpost tab and hides survey work in the self-directed mining planner', async () => {
    window.matchMedia = () => ({ matches: true, media: '', onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })
    const player = exploring({ firstOutpostPlacedAt: 1, clientStructures: [{ targetId: 'mars', structureKind: 'fuel-depot', clientId: 'helioforge-metals', state: 'under-construction', startedAt: Date.now() - 60_000 }] })
    const { element, root, clickTestId } = renderBoard(player)
    try {
      clickTestId('map-node-mars')
      // Structures are contextual to the outpost tab, not part of the active destination view.
      expect(element.querySelector('[data-testid="location-structures"]')).toBeNull()
      clickTestId('location-tab-outpost')
      expect(element.querySelector('[data-testid="location-structures"]')?.textContent).toContain('Fuel Depot')
      expect(element.querySelector('[data-testid="location-structures"]')?.textContent).toContain('Under construction')
      clickTestId('location-tab-overview')
      clickTestId('location-plan-mining-flight')
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })
      expect(element.querySelector('[data-testid="mission-planner"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="planner-work-survey"]')).toBeNull()
      expect(element.querySelector('[data-testid="mission-planner"]')?.textContent).not.toContain('Sectors to map')
    } finally { act(() => root.unmount()) }
  })

  it('offers Revisit outpost and the Planet Hunters telescope launch on an established outpost', () => {
    const player = exploring({
      firstOutpostPlacedAt: 1,
      outposts: { 'solar:moon:prime': { targetId: 'moon', zone: 'prime' as const, builtAt: 1 } },
      landedSites: { moon: { landedAt: 4, zone: 'prime' as const } },
      completedMissions: [{ id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: 1 }, { id: 'orbiter-moon', title: 'Moon orbital insertion', targetId: 'moon', completedAt: 2 }, { id: 'lander-moon', title: 'Moon lander touchdown', targetId: 'moon', completedAt: 3 }],
      chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } },
    })
    const { element, root, accept, clickTestId } = renderBoard(player)
    try {
      clickTestId('map-node-moon')
      clickTestId('map-node-moon')
      expect(element.querySelector('[data-testid="location-client-jobs"]')).not.toBeNull()
      clickTestId('mission-board-storylines')
      expect(element.querySelector('[data-testid="location-next-summary"]')?.textContent).toContain('Outpost built')
      // Completed runs, telemetry chips and progression badges stay out of the active view.
      expect(element.querySelector('[data-testid="location-mission-history"]')).toBeNull()
      expect(element.querySelector('[data-testid="location-progress-label"]')).toBeNull()
      expect(element.querySelector('[data-testid="location-next-action"] ol')).toBeNull()
      // The outpost visit/revisit action is the primary next step.
      const revisit = element.querySelector('[data-testid="location-next-outpost"]') as HTMLButtonElement
      expect(revisit.textContent).toBe('Revisit outpost')
      const telescope = element.querySelector('[data-testid="location-next-telescope"]') as HTMLButtonElement
      expect(telescope.textContent).toBe('Launch Planet Hunters telescope')
      act(() => telescope.click())
      expect(accept).toHaveBeenCalledWith('story-transit-telescope-launch')
      expect(element.querySelector('[data-testid="location-outpost"]')).toBeNull()
      // Revisit opens the Outpost tab with the existing outpost and its follow-up work.
      const again = element.querySelector('[data-testid="location-next-outpost"]') as HTMLButtonElement
      clickTestId('location-tab-overview')
      act(() => again.click())
      expect(element.querySelector('[data-testid="location-outpost"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="location-outpost-resume"]')).not.toBeNull()
      const followUp = element.querySelector('[data-testid="location-outpost-follow-up"]') as HTMLButtonElement
      expect(followUp.textContent).toBe('Choose a follow-up mission')
      act(() => followUp.click())
      expect(element.querySelector('[data-testid="mission-board-contracts"]')).not.toBeNull()
    } finally { act(() => root.unmount()) }
  })

  it('backs the Outpost tab from the outpost record when the save has no landedSites stamp', () => {
    const player = exploring({
      firstOutpostPlacedAt: 1,
      outposts: { 'solar:moon:prime': { targetId: 'moon', zone: 'prime' as const, builtAt: 1 } },
      completedMissions: [{ id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: 1 }, { id: 'orbiter-moon', title: 'Moon orbital insertion', targetId: 'moon', completedAt: 2 }, { id: 'lander-moon', title: 'Moon lander touchdown', targetId: 'moon', completedAt: 3 }],
      chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } },
    })
    const { element, root, clickTestId } = renderBoard(player)
    try {
      clickTestId('map-node-moon')
      expect(element.querySelector('[data-testid="location-client-jobs"]')).not.toBeNull()
      clickTestId('mission-board-storylines')
      const revisit = element.querySelector('[data-testid="location-next-outpost"]') as HTMLButtonElement
      expect(revisit.textContent).toBe('Revisit outpost')
      act(() => revisit.click())
      // Revisiting must never land on a blank Outpost tab: the established outpost carries Resume work and a follow-up.
      expect(element.querySelector('[data-testid="location-outpost"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="location-outpost-resume"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="location-outpost-follow-up"]')).not.toBeNull()
      expect(element.querySelector('[data-testid="mining-settlement"]')).not.toBeNull()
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

describe('saved destination selection',()=>{
  it('prioritises a physical Mars outpost on initial opening, remembers explicit Mercury choice on remount, and keeps locks',()=>{
    const ownerId='test-map-selection-unique'
    const player={...structuredClone(DEFAULT_STATE.player),explorationUnlocked:true,missionsDone:9,
      outposts:{'solar:mars:prime':{targetId:'mars',zone:'prime' as const,builtAt:3}},
      landedSites:{mars:{landedAt:2,zone:'prime' as const}},chartedBodies:{moon:{chartedAt:1,researchXpAwarded:12},mars:{chartedAt:2,researchXpAwarded:12}},firstOutpostPlacedAt:3}
    const catalog=buildRuntimeCatalog({catalog:STATIC_CATALOG,explorationUnlocked:true,missionsDone:9,player})
    const element=document.createElement('div'),root=createRoot(element)
    const render=()=>act(()=>root.render(<MissionBoard ownerId={ownerId} catalog={catalog} player={player} cards={[]} selectedIndex={0} onSelectRelative={()=>{}} onSelectMission={()=>{}} onAccept={()=>{}} onClose={()=>{}} onOpenEvent={()=>{}} tutorialBlocked={false} onboardingComplete/>))
    try{
      render()
      expect(element.querySelector('[data-testid="map-node-mars"]')?.getAttribute('aria-pressed')).toBe('true')
      expect(element.querySelector('[data-testid="location-client-jobs"]')?.textContent).toContain('Mars')
      act(()=>(element.querySelector('[data-testid="map-node-mercury"]') as HTMLButtonElement).click())
      expect(element.querySelector('[data-testid="map-node-mercury"]')?.getAttribute('aria-pressed')).toBe('true')
      act(()=>root.render(null))
      render()
      expect(element.querySelector('[data-testid="map-node-mercury"]')?.getAttribute('aria-pressed')).toBe('true')
      expect((element.querySelector('[data-testid="map-view-outer"]') as HTMLButtonElement).disabled).toBe(true)
      expect((element.querySelector('[data-testid="map-view-belt"]') as HTMLButtonElement).disabled).toBe(true)
    }finally{act(()=>root.unmount());window.localStorage.removeItem('landnam:map-selection:v1:owner:'+ownerId)}
  })
})
