import { describe, expect, it } from 'vitest'
import { agencyStepLocation, formatCompletedRunDate, locationCompletedRuns, orbitalProbeAt } from './location-missions'
import type { ProgramStep } from './mission-board-view'
import type { Mission } from './data/types'
import type { Player } from './game-types'

const step = (id: string, title = id): ProgramStep => ({
  id, title, detail: '', lockLine: null, state: 'done', kind: 'instrument', progress: null,
})
const mission = (id: string, targetId: string): Mission => ({
  id, title: id, brief: '', tag: '', difficulty: 'L2', locked: false, sequence: 1, targetId,
  requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 1 },
  payout: { francs: 0, affinity: 0 },
})

describe('agency mission locations', () => {
  it('keeps deployment and servicing flights at their real Earth orbit location', () => {
    expect(agencyStepLocation(step('story-saturn-imager-launch'), [])).toBe('earth')
    expect(agencyStepLocation(step('service-saturn-satellite'), [mission('service-saturn-satellite', 'earth-orbit-saturn-imager')])).toBe('earth')
  })
  it('places probes and other targeted flights on their destination', () => {
    expect(agencyStepLocation(step('probe-launch-mars'), [])).toBe('mars')
    expect(agencyStepLocation(step('flight'), [mission('flight', 'europa')])).toBe('europa')
    expect(agencyStepLocation(step('unknown'), [])).toBeNull()
  })
})

describe('completed runs at a location', () => {
  const flyby = { ...mission('flyby-mars', 'mars'), title: 'Mars flyby', programReward: { researchXP: 12, outcome: 'Flyby of Mars completed' } }
  const orbiter = { ...mission('orbiter-mars', 'mars'), title: 'Mars orbital insertion', programReward: { researchXP: 12, outcome: 'Stable orbit achieved at Mars · lander operations unlocked' } }
  const lander = { ...mission('lander-mars', 'mars'), title: 'Mars lander touchdown', programReward: { researchXP: 12, outcome: 'Lander touchdown recorded at Mars' } }
  const missions = [flyby, orbiter, lander]
  const steps = [step('flyby-mars', 'Mars flyby'), step('orbiter-mars', 'Mars orbital insertion'), step('lander-mars', 'Mars lander touchdown')]
  const player: Player = {
    completedMissions: [
      { id: 'flyby-mars', title: 'Mars flyby', targetId: 'mars', completedAt: Date.parse('2026-12-20T09:00:00Z'), runId: 'flyby-1', kind: 'program', researchXpAwarded: 12 },
      { id: 'orbiter-mars', title: 'Mars orbital insertion', targetId: 'mars', completedAt: Date.parse('2026-12-21T10:30:00Z'), runId: 'orbiter-1', kind: 'program', researchXpAwarded: 12 },
      { id: 'orbiter-mars', title: 'Mars orbital insertion', targetId: 'mars', completedAt: Date.parse('2026-12-19T08:00:00Z'), runId: 'orbiter-0', kind: 'program', failed: true },
      { id: 'lander-mars', title: 'Mars lander touchdown', targetId: 'mars', completedAt: Date.parse('2026-12-22T11:45:00Z'), runId: 'lander-1', kind: 'program', researchXpAwarded: 12 },
    ],
    landedSites: { mars: { landedAt: Date.parse('2026-12-22T11:45:00Z'), zone: 'prime' } },
  } as unknown as Player

  it('shows date, badge, outcome and reward for each completed run', () => {
    const runs = locationCompletedRuns(steps, player, missions, 'mars')
    expect(runs.map(run => run.kindLabel)).toEqual(['Flyby', 'Orbiter', 'Lander'])
    expect(runs.map(run => run.title)).toEqual(['Mars flyby', 'Mars orbital insertion', 'Mars lander touchdown'])
    expect(runs.map(run => formatCompletedRunDate(run.completedAt!))).toEqual(['20 Dec 2026', '21 Dec 2026', '22 Dec 2026'])
    expect(runs.every(run => run.rewardXp === 12)).toBe(true)
    expect(runs[0].outcome).toBe('Flyby of Mars completed')
    expect(runs[1].outcome).toContain('Stable orbit achieved at Mars')
  })
  it('links the orbiter and lander runs back to the deployed probe and landing site', () => {
    const runs = locationCompletedRuns(steps, player, missions, 'mars')
    expect(runs[0].object).toBeNull()
    expect(runs[1].object).toEqual({ kind: 'probe', label: 'View orbital probe', anchor: 'location-orbital-probe' })
    expect(runs[2].object).toEqual({ kind: 'site', label: 'View landing site', anchor: 'location-outpost-site' })
    expect(orbitalProbeAt(player, missions, 'mars')).toEqual({ deployedAt: Date.parse('2026-12-21T10:30:00Z'), rewardXp: 12 })
    expect(orbitalProbeAt({ completedMissions: [] }, missions, 'mars')).toBeNull()
  })
  it('drops failed attempts and omits the site link when no landing site exists', () => {
    const runs = locationCompletedRuns(steps, { ...player, landedSites: undefined } as Player, missions, 'mars')
    expect(runs.find(run => run.id === 'orbiter-mars')?.completedAt).toBe(Date.parse('2026-12-21T10:30:00Z'))
    expect(runs.find(run => run.key.includes('orbiter-0'))).toBeUndefined()
    expect(runs.find(run => run.id === 'lander-mars')?.object).toBeNull()
  })
})
