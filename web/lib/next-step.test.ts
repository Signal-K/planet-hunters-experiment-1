import { describe, expect, it } from 'vitest'
import { nextStep } from './next-step'

type StepPlayer = Parameters<typeof nextStep>[0]

const base = {
  activeMission: null, missionPhase: 'idle', activeScan: null, planetScanSatelliteLaunchedAt: 1,
  chartedBodies: {}, probes: {}, completedMissions: [], missionsDone: 0,
  explorationUnlocked: false, researchXP: 0, unlockedBlueprints: [],
}
const player = (patch: Record<string, unknown> = {}) => ({ ...base, ...patch }) as unknown as StepPlayer

describe('base next step', () => {
  it('names the body that was charted first, not always the Moon', () => {
    const mars = player({ chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } } })
    expect(nextStep(mars)).toMatchObject({ id: 'flyby', title: 'Fly by Mars', targetId: 'mars' })
  })

  it('names the body of an active scan', () => {
    const scanning = player({ activeScan: { targetId: 'mars', readings: 1 }, chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } } })
    expect(nextStep(scanning)).toMatchObject({ id: 'finish-scan', title: 'Finish charting Mars', targetId: 'mars' })
  })

  it('guides the Moon when nothing is charted yet', () => {
    expect(nextStep(player())).toMatchObject({ id: 'chart', title: 'Scan the Moon', targetId: 'moon' })
    expect(nextStep(player({ planetScanSatelliteLaunchedAt: 0 }))).toMatchObject({ id: 'launch-scanner', targetId: 'moon' })
  })

  it('does not treat saved Uranus charts or old exploration flags as an unlock', () => {
    const state = player({
      explorationUnlocked: true,
      activeScan: { targetId: 'uranus', readings: 1 },
      chartedBodies: { uranus: { chartedAt: 1, researchXpAwarded: 12 }, mars: { chartedAt: 2, researchXpAwarded: 12 } },
    })
    expect(nextStep(state)).toMatchObject({ id: 'flyby', targetId: 'mars' })
    expect(nextStep({ ...state, chartedBodies: { uranus: { chartedAt: 1, researchXpAwarded: 12 } } })).toMatchObject({ id: 'chart', targetId: 'moon' })
  })

  it('offers the first outpost before sending the player to another flyby', () => {
    const state = player({
      chartedBodies: { mars: { chartedAt: 1 }, moon: { chartedAt: 1 } },
      landedSites: { moon: { landedAt: 20, zone: 'prime' } },
    })
    expect(nextStep(state)).toMatchObject({ id: 'outpost', targetId: 'moon' })
  })

  it('requires an orbiter after flyby before offering a standalone landing', () => {
    const flown = player({
      chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } },
      completedMissions: [{ id: 'flyby-mars', targetId: 'mars' }],
    })
    expect(nextStep(flown)).toMatchObject({ id: 'orbiter', targetId: 'mars' })
    const orbited = { ...flown, completedMissions: [...(flown.completedMissions ?? []), { id: 'orbiter-mars', title: 'Mars orbital insertion', targetId: 'mars', completedAt: 2 }] }
    expect(nextStep(orbited)).toMatchObject({ id: 'land', title: 'Land on Mars', targetId: 'mars' })
  })
})
