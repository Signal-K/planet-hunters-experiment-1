// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STATIC_CATALOG } from '@/lib/catalog'
import { DEFAULT_STATE } from '@/lib/game-state'
import { missionFromPlan, type MissionPlan } from '@/lib/mission-planner'
import type { Player } from '@/lib/game-types'
import { clearMissionBoardTab, pendingMissionBoardSite } from '@/lib/mission-board-nav'
import MissionLaunchControl from './MissionLaunchControl'

vi.mock('@/components/game/LaunchSiteScene', () => ({ LaunchSiteScene: () => null }))

describe('Moon rover assembly handoff', () => {
  let element: HTMLDivElement | undefined
  let root: ReturnType<typeof createRoot> | undefined
  afterEach(() => {
    if (root) act(() => root!.unmount())
    element?.remove()
    root = undefined
    element = undefined
    clearMissionBoardTab()
  })

  it('returns the staged rover to the Moon site instead of launching a mining mission', () => {
    const plan: MissionPlan = { id: 'self-plan-moon-rover', targetId: 'moon', work: 'mine', mineral: 'iron', amount: 1, createdAt: 1, loadRover: true }
    const target = STATIC_CATALOG.targets.find(candidate => candidate.id === 'moon')!
    const mission = missionFromPlan(plan, target, STATIC_CATALOG.minerals)
    const vehicle = {
      id: '["agency","self-plan-moon-rover","moon"]', rocketId: 'explorer', rocket: { ...DEFAULT_STATE.rocket, drill: 'cargo-module-t1' as const },
      location: 'launchpad' as const, source: 'company' as const, missionId: plan.id, targetId: 'moon', payload: mission.payload,
    }
    const player: Player = {
      ...structuredClone(DEFAULT_STATE.player), landedSites: { moon: { landedAt: 1, zone: 'prime' } },
      outposts: { 'solar:moon:prime': { targetId: 'moon', zone: 'prime', builtAt: 1 } },
      selectedStagedRocketId: vehicle.id, stagedRockets: [vehicle],
    }
    const go = vi.fn()
    const launch = vi.fn()
    const game = { mission, target, player, deliveryTargetId: null, rocket: DEFAULT_STATE.rocket, catalog: STATIC_CATALOG, go } as never
    element = document.createElement('div')
    root = createRoot(element)
    act(() => root!.render(<MissionLaunchControl game={game} blockedReason="Mining launch is not available" launched={false} primaryAction={launch} primaryLabel="Launch mission" primaryDisabled rocketImage="" rocketName="Explorer" />))
    const button = element.querySelector('[data-testid="review-launch"]') as HTMLButtonElement
    expect(button.textContent).toContain('Return to Moon · dispatch rover')
    expect(button.disabled).toBe(false)
    expect(element.textContent).toContain('Rover staged · dispatch next')
    expect(element.textContent).toContain('Moon rover · ready for site dispatch')
    expect(element.textContent).not.toContain('Mine Moon')
    expect(element.querySelector('header button')?.textContent).toBe('← Moon site')
    act(() => button.click())
    expect(go).toHaveBeenCalledWith('missions')
    expect(pendingMissionBoardSite()).toEqual({ targetId: 'moon', runId: null })
    expect(launch).not.toHaveBeenCalled()
  })
})
