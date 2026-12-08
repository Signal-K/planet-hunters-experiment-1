import { describe, expect, it } from 'vitest'
import { EXTRACTION_STEPS, TRANSPORT_STEPS, trainingCoachSteps } from '@/lib/data/tutorial'
import {
  AGENCY_TRAINING_STAGES,
  LEGACY_SELF_DIRECTED_MISSIONS_DONE,
  agencyTrainingStage,
  agencyTrainingTrack,
  awaitingStorageSilo,
  explorationUnlockedByProgression,
  selfDirectedActivities,
  TRANSPORT_LESSON_MISSIONS_DONE,
} from './AgencyOnboardingSystem'

describe('agency training constants', () => {
  it('keeps transport as a later Exploration suggestion', () => {
    expect(TRANSPORT_LESSON_MISSIONS_DONE).toBe(1)
  })
})

describe('explorationUnlockedByProgression', () => {
  it('keeps Exploration closed for the starting base until lunar exploration is complete', () => {
    expect(explorationUnlockedByProgression({ placed: [], missionsDone: 0 })).toBe(false)
    expect(explorationUnlockedByProgression({ placed: ['launchpad'], missionsDone: 0 })).toBe(false)
    expect(explorationUnlockedByProgression({ placed: ['launchpad'], missionsDone: 1, flightPlan: { completed: { mining: true, scan: true }, hidden: false } })).toBe(false)
    expect(explorationUnlockedByProgression({ placed: ['launchpad'], missionsDone: 2, flightPlan: { completed: { mining: true, scan: true, part: true }, hidden: false } })).toBe(true)
    expect(explorationUnlockedByProgression({ placed: ['launchpad'], missionsDone: 2, completedMissions: [{ id: 'flyby-moon', targetId: 'moon' }] })).toBe(true)
  })

  it('keeps Exploration for saves past the old three-mission onboarding, silo or not', () => {
    expect(explorationUnlockedByProgression({ placed: ['launchpad'], missionsDone: LEGACY_SELF_DIRECTED_MISSIONS_DONE })).toBe(true)
  })
})

describe('agencyTrainingStage', () => {
  it('walks mining → part → Exploration while keeping old scan progress', () => {
    expect(agencyTrainingStage({ placed: [], missionsDone: 0 })).toBe('mining')
    expect(agencyTrainingStage({ placed: [], missionsDone: 0, flightPlan: { completed: { mining: true }, hidden: false } })).toBe('part')
    expect(agencyTrainingStage({ placed: [], missionsDone: 0, flightPlan: { completed: { mining: true, scan: true }, hidden: false } })).toBe('part')
    expect(agencyTrainingStage({ placed: [], missionsDone: 0, flightPlan: { completed: { mining: true, scan: true, part: true }, hidden: false } })).toBe('free-ops')
  })

  it('puts legacy Exploration saves in Exploration, not the Storage stage', () => {
    expect(agencyTrainingStage({ placed: ['launchpad'], missionsDone: LEGACY_SELF_DIRECTED_MISSIONS_DONE })).toBe('free-ops')
  })
})

describe('agencyTrainingTrack', () => {
  it('lists every stage in order', () => {
    expect(agencyTrainingTrack({ placed: [], missionsDone: 0 }).map(step => step.stage)).toEqual([...AGENCY_TRAINING_STAGES])
  })

  it('marks earlier stages done and later ones upcoming', () => {
    const track = agencyTrainingTrack({ placed: ['launchpad'], missionsDone: 1, flightPlan: { completed: { mining: true }, hidden: false } })
    expect(track.map(step => step.status)).toEqual(['done', 'current', 'upcoming'])
  })

  it('shows Exploration as current once every try is done', () => {
    const track = agencyTrainingTrack({ placed: ['launchpad'], missionsDone: 2, flightPlan: { completed: { mining: true, scan: true, part: true }, hidden: false } })
    expect(track.at(-1)).toMatchObject({ stage: 'free-ops', status: 'current' })
  })
})

describe('trainingCoachSteps', () => {
  it('coaches each stage with its own step list and nothing in Exploration', () => {
    expect(trainingCoachSteps('launchpad')).toBe(EXTRACTION_STEPS)
    expect(trainingCoachSteps('extraction')).toBe(EXTRACTION_STEPS)
    expect(trainingCoachSteps('transport')).toBe(TRANSPORT_STEPS)
    expect(trainingCoachSteps('storage')).toEqual([])
    expect(trainingCoachSteps('free-ops')).toEqual([])
  })
})

describe('awaitingStorageSilo', () => {
  it('opens the silo build after both guided missions until the silo is placed', () => {
    expect(awaitingStorageSilo({ placed: ['launchpad'], missionsDone: 1 })).toBe(false)
    expect(awaitingStorageSilo({ placed: ['launchpad'], missionsDone: 2 })).toBe(true)
    expect(awaitingStorageSilo({ placed: ['launchpad', 'surface-silo'], missionsDone: 2 })).toBe(false)
  })
})

describe('selfDirectedActivities', () => {
  it('offers client work, science and transport suggestions', () => {
    expect(selfDirectedActivities({}).map(activity => activity.id)).toEqual(['client-work', 'transport'])
  })

  it('routes client work to the mission board', () => {
    expect(selfDirectedActivities({})[0].screen).toBe('missions')
  })

  it('does not offer a telescope even when one was owned', () => {
    expect(selfDirectedActivities({ transitSatelliteLaunchedAt: 1 }).some(activity => activity.id === 'space-telescope')).toBe(false)
  })

})
