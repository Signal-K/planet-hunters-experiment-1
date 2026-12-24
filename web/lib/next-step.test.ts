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
    const eros = player({ chartedBodies: { eros: { chartedAt: 1, researchXpAwarded: 12 } } })
    expect(nextStep(eros)).toMatchObject({ id: 'chart' })
    expect(nextStep(eros).targetId).toBeUndefined()
  })

  it('names the body of an active scan', () => {
    const scanning = player({ activeScan: { targetId: 'mars', readings: 1 }, chartedBodies: { moon: { chartedAt: 1, researchXpAwarded: 12 } } })
    expect(nextStep(scanning)).toMatchObject({ id: 'finish-scan', title: 'Finish charting Mars', targetId: 'mars' })
  })

  it('starts with scanning any reachable location and opens the map without a fixed target', () => {
    const beforeLaunch = nextStep(player({ planetScanSatelliteLaunchedAt: 0 }))
    expect(beforeLaunch).toMatchObject({ id: 'launch-scanner', title: 'Scan your first location', screen: 'missions' })
    expect(beforeLaunch.targetId).toBeUndefined()
    const afterLaunch = nextStep(player())
    expect(afterLaunch).toMatchObject({ id: 'chart', title: 'Scan a location', screen: 'missions' })
    expect(afterLaunch.targetId).toBeUndefined()
  })

  it('does not treat saved unreachable charts or old exploration flags as an unlock', () => {
    const state = player({
      explorationUnlocked: true,
      activeScan: { targetId: 'uranus', readings: 1 },
      chartedBodies: { uranus: { chartedAt: 1, researchXpAwarded: 12 }, mars: { chartedAt: 2, researchXpAwarded: 12 } },
    })
    expect(nextStep(state)).toMatchObject({ id: 'flyby', targetId: 'mars' })
    const onlyOuter = nextStep({ ...state, chartedBodies: { uranus: { chartedAt: 1, researchXpAwarded: 12 } } })
    expect(onlyOuter).toMatchObject({ id: 'chart' })
    expect(onlyOuter.targetId).toBeUndefined()
  })

  it('offers the first outpost before sending the player to another flyby, with a specific site action', () => {
    const state = player({
      chartedBodies: { mars: { chartedAt: 1 }, moon: { chartedAt: 1 } },
      landedSites: { moon: { landedAt: 20, zone: 'prime' } },
    })
    expect(nextStep(state)).toMatchObject({ id: 'outpost', targetId: 'moon', cta: 'Open Moon missions' })
    expect(nextStep(state).detail).toContain('Open site construction')
    const mars = player({ chartedBodies: { mars: { chartedAt: 1 } }, landedSites: { mars: { landedAt: 20, zone: 'prime' } } })
    expect(nextStep(mars)).toMatchObject({ id: 'outpost', targetId: 'mars', cta: 'Open Mars missions' })
  })

  it('sends the player from the first outpost to the telescope, then to a real observation', () => {
    const outposted = player({
      firstOutpostPlacedAt: 100,
      chartedBodies: { moon: { chartedAt: 1 } },
      completedMissions: [{ id: 'flyby-moon' }, { id: 'orbiter-moon' }, { id: 'rover-landing-moon' }],
    })
    expect(nextStep(outposted)).toMatchObject({
      id: 'telescope',
      cta: 'Deploy telescope',
      screen: 'missions',
      boardTab: 'program',
    })
    // While the telescope flight is active or paused, a flight resume prompt still wins.
    expect(nextStep({ ...outposted, activeMission: { id: 'story-transit-telescope-launch', label: 'Telescope launch' } })).toMatchObject({ id: 'resume' })
    // Legacy telescope owners keep access without an outpost timestamp.
    expect(nextStep(player({ deepSpaceTelescopeBuilt: true, planetScanSatelliteLaunchedAt: 1 }))).toMatchObject({ id: 'observe', screen: 'tess-discovery', cta: 'Open Planet Hunters' })
    const orbiting = { ...outposted, transitSatelliteLaunchedAt: 100 }
    expect(nextStep(orbiting)).toMatchObject({ id: 'observe', cta: 'Open Planet Hunters', screen: 'tess-discovery' })
    // A practice verdict does not count as a real observation; a real TESS verdict does.
    expect(nextStep({ ...orbiting, tessClassifications: { 'training-tess-001': { subjectId: 'training-tess-001', verdict: 'not_planet', ranges: [], submittedAt: 1 } } })).toMatchObject({ id: 'observe' })
    expect(nextStep({ ...orbiting, tessClassifications: { 'subject-123': { subjectId: 'subject-123', verdict: 'not_planet', ranges: [], submittedAt: 1 } } })).toMatchObject({ id: 'client-job' })
  })

  it('moves past client work once a client mission is complete', () => {
    const observed = {
      transitSatelliteLaunchedAt: 100,
      tessClassifications: { 'subject-123': { subjectId: 'subject-123', verdict: 'not_planet', ranges: [], submittedAt: 1 } },
    }
    const state = player({
      firstOutpostPlacedAt: 100,
      chartedBodies: { moon: { chartedAt: 1 } },
      completedMissions: [{ id: 'flyby-moon' }, { id: 'orbiter-moon' }, { id: 'rover-landing-moon' }],
      clientMissions: {},
      ...observed,
    })
    expect(nextStep(state)).toMatchObject({ id: 'client-job' })
    expect(nextStep({ ...state, clientMissions: { 'client-ore-1': 1 } })).toMatchObject({ id: 'next-body' })
    expect(nextStep({ ...state, completedMissions: [...(state.completedMissions ?? []), { id: 'dcp-client', title: 'Client ore order', completedAt: 5, clientName: 'helios-propulsion-depot' }] })).toMatchObject({ id: 'next-body' })
  })

  it('does not push Surveyor research while the launchpad cannot host the hull', () => {
    const state = player({
      chartedBodies: { moon: { chartedAt: 1 } },
      completedMissions: [{ id: 'flyby-moon' }, { id: 'orbiter-moon' }, { id: 'rover-landing-moon' }],
      firstOutpostPlacedAt: 1,
      transitSatelliteLaunchedAt: 100,
      tessClassifications: { 'subject-123': { subjectId: 'subject-123', verdict: 'not_planet', ranges: [], submittedAt: 1 } },
      clientMissions: { 'client-ore-1': 1 },
      researchXP: 40,
    })
    expect(nextStep(state)).toMatchObject({ id: 'next-body' })
    expect(nextStep({ ...state, placed: ['launchpad'], agencyLevels: { launch: 2 } })).toMatchObject({ id: 'research' })
  })

  it('explains that Venus is orbit-only instead of showing the generic next-body prompt', () => {
    const venus = player({
      chartedBodies: { venus: { chartedAt: 1, researchXpAwarded: 12 } },
      completedMissions: [
        { id: 'flyby-venus', targetId: 'venus', completedAt: 1 },
        { id: 'orbiter-venus', targetId: 'venus', completedAt: 2 },
      ],
    })
    expect(nextStep(venus)).toMatchObject({
      id: 'next-body',
      eyebrow: 'ORBIT ONLY',
      title: 'Venus cannot host an outpost',
      cta: 'Open the map',
    })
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
