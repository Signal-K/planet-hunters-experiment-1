// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TARGETS, MINERAL_META, CLIENTS } from '@/lib/data'
import { missionFromPlan, outpostMissionPlan, CONSTRUCTION_PARTS_REQUIREMENTS } from '@/lib/mission-planner'
import { MARS_GLOBE_ART } from '@/lib/body-art'
import { ROCKET_ASSETS } from '@/lib/rocket-assets'
import { RECOVERY_DURATION_MS, ScrapSequenceCanvas } from '@/components/game/ScrapSequenceCanvas'
import DebriefScreen from './DebriefScreen'
import type { Player } from '@/lib/game-types'
import type { Mission } from '@/lib/data'

const mars = TARGETS.find(t => t.id === 'mars')!
const plan = { ...outpostMissionPlan(mars)!, work: 'deliver' as const, outpostKit: true, zone: 'prime' as const }
const mission = missionFromPlan(plan, mars, MINERAL_META)
const scene = { kind: 'rocket-travel', originId: 'earth', destinationId: 'mars', rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' }, phase: 'debrief' } as const
const receipt = { targetId: 'mars', zone: 'prime' as const, at: 12, cargo: { ...CONSTRUCTION_PARTS_REQUIREMENTS } }

describe('debrief and recovery interaction', () => {
  let div: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  beforeEach(() => { div = document.createElement('div'); document.body.appendChild(div); root = createRoot(div); vi.useFakeTimers() })
  afterEach(() => { act(() => root.unmount()); div.remove(); vi.useRealTimers() })
  const find = (id: string) => div.querySelector<HTMLElement>(`[data-testid="${id}"]`)
  const click = (id: string) => act(() => find(id)?.click())
  function render(player: Pick<Player, 'outposts' | 'deliveryReceipts'>, onDone = vi.fn(), m: Mission = mission, shipDestroyed = false) {
    act(() => root.render(<DebriefScreen mission={m} target={mars} cargo={m.id.startsWith('flyby-') ? {} : receipt.cargo} clients={CLIENTS} minerals={MINERAL_META} onDone={onDone} scene={scene} constructionState={player} shipDestroyed={shipDestroyed} />))
    return onDone
  }
  it('automatically plays actual flown rocket art and Skip never settles or credits the mission', () => {
    const onDone = render({ outposts: { mars: { targetId: 'mars', zone: 'prime', builtAt: 20 } }, deliveryReceipts: { r: receipt } })
    const stage = find('scrap-sequence-stage')!
    expect(stage.querySelector('img')?.getAttribute('src')).toBe(ROCKET_ASSETS.explorer.exterior)
    expect(stage.querySelectorAll('img')).toHaveLength(3)
    expect(find('scrap-sequence-skip-btn')).toBe(document.activeElement)
    expect((find('collect-reward-btn') as HTMLButtonElement).disabled).toBe(true)
    click('scrap-sequence-skip-btn')
    expect(find('scrap-sequence-stage')).toBeNull()
    expect(onDone).not.toHaveBeenCalled()
    expect(find('debrief-program-outcome')?.textContent).toBe('Outpost built')
    expect(div.textContent).toContain('The prime outpost on Mars is built and saved.')
    expect(div.textContent).not.toContain('+0 XP')
    click('collect-reward-btn'); click('collect-reward-btn')
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(onDone).toHaveBeenCalledWith(0, 0, mission.requires.minerals, 'base')
  })
  it('auto end and skip cannot both call the continuation', () => {
    const onComplete = vi.fn()
    act(() => root.render(<ScrapSequenceCanvas rocketImageSrc={ROCKET_ASSETS.prospector.exterior} rocketName="Prospector" onComplete={onComplete} />))
    act(() => vi.advanceTimersByTime(RECOVERY_DURATION_MS)); click('scrap-sequence-skip-btn')
    expect(onComplete).toHaveBeenCalledTimes(1)
  })
  it('reports delivered but not built for a different existing outpost, and hides nonexistent XP', () => {
    render({ outposts: { other: { targetId: 'moon', zone: 'prime', builtAt: 20 }, east: { targetId: 'mars', zone: 'east', builtAt: 20 } }, deliveryReceipts: { r: receipt } })
    act(() => vi.advanceTimersByTime(RECOVERY_DURATION_MS))
    expect(find('debrief-program-outcome')?.textContent).toBe('Outpost kit delivered')
    expect(div.textContent).toContain('Construction is not complete yet.')
    expect(div.textContent).not.toContain('+0 XP')
  })
  it('shows a real matching habitat XP receipt as already earned rather than promising it again', () => {
    const onDone = vi.fn()
    const player = { outposts: { built: { targetId: 'mars', zone: 'prime' as const, builtAt: 200 } }, deliveryReceipts: { r: receipt }, missionStartedAt: 100 }
    const ledger = { v: 1 as const, base: {}, devices: {}, version: 0, grants: { 'research:outpost:mars:prime': { researchXP: 12 } } }
    act(() => root.render(<DebriefScreen mission={mission} target={mars} cargo={receipt.cargo} clients={CLIENTS} minerals={MINERAL_META} onDone={onDone} scene={scene} constructionState={player} syncLedger={ledger} />))
    click('scrap-sequence-skip-btn')
    expect(find('debrief-earned-research-xp')?.textContent).toContain('+12 XP')
    expect(find('debrief-research-xp')).toBeNull()
    expect(onDone).not.toHaveBeenCalled()
    act(() => root.render(<DebriefScreen mission={mission} target={mars} cargo={receipt.cargo} clients={CLIENTS} minerals={MINERAL_META} onDone={onDone} scene={scene} constructionState={{ ...player, missionStartedAt: 300 }} syncLedger={ledger} />))
    expect(find('debrief-earned-research-xp')).toBeNull()
  })
  it('does not claim delivery or construction without a matching receipt', () => {
    render({ deliveryReceipts: { r: { ...receipt, zone: 'east' } } })
    click('scrap-sequence-skip-btn')
    expect(find('debrief-program-outcome')?.textContent).toBe('Outpost delivery')
    expect(div.textContent).toContain('Construction at the prime site on Mars is not confirmed.')
  })
  it('shows the same positive flyby XP as the settlement helper and no failed reward', () => {
    const flyby: Mission = { ...mission, id: 'flyby-mars', customPlan: undefined, deliveryTargetId: undefined, programReward: { researchXP: 0, outcome: 'Flyby mapped Mars' } }
    render({}, vi.fn(), flyby)
    click('scrap-sequence-skip-btn')
    expect(find('debrief-research-xp')?.textContent).toContain('+12 XP')
    expect(div.querySelector('svg image')?.getAttribute('href')).toBe(MARS_GLOBE_ART)
    render({}, vi.fn(), flyby, true)
    expect(find('debrief-research-xp')).toBeNull()
  })
})
