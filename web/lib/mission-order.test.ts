import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE } from '@/lib/game-state'
import type { Mission } from '@/lib/data/types'
import { hasFlybyMission, locationStage, missionLocationGate, missionPickGate, orbiterComplete, surfaceLandingComplete } from './mission-order'
import { flybyComplete } from './systems/SurveyScanSystem'

const flyby: Mission = { id: 'flyby-mars', title: 'Mars flyby', brief: '', tag: '', difficulty: 'L1', locked: false, sequence: 1, targetId: 'mars', requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 1 }, payout: { francs: 0, affinity: 0 } }
const orbiter: Mission = { ...flyby, id: 'orbiter-mars', title: 'Mars orbital insertion', payload: { type: 'satellite', name: 'Insertion probe', cargoCost: 0, instrumentId: 'body-orbiter' } }
const mining: Mission = { ...flyby, id: 'self-directed-mining', payload: { type: 'rover', name: 'Rover', cargoCost: 0 }, category: 'free-mining' }
const survey: Mission = { ...flyby, id: 'self-survey', payload: { type: 'satellite', name: 'Probe', cargoCost: 0, instrumentId: 'survey-probe' } }

function player(patch = {}) {
  return { ...DEFAULT_STATE.player, chartedBodies: { mars: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [], ...patch }
}

describe('mission location order', () => {
  it('uses chart, flyby, orbiter, then surface', () => {
    expect(locationStage({ ...player(), chartedBodies: {} }, 'mars', true)).toBe('chart')
    expect(locationStage(player(), 'mars', true)).toBe('flyby')
    const flownBy = player({ completedMissions: [{ id: 'flyby-mars', targetId: 'mars' }] })
    expect(locationStage(flownBy, 'mars', true)).toBe('orbiter')
    expect(locationStage(player({ completedMissions: [{ id: 'flyby-mars', targetId: 'mars' }, { id: 'orbiter-mars', targetId: 'mars' }] }), 'mars', true)).toBe('surface')
  })

  it('recognizes a legitimate older flyby receipt with no targetId, without matching another body', () => {
    const oldSave = player({ chartedBodies: { venus: { chartedAt: 1, researchXpAwarded: 12 } }, completedMissions: [{ id: 'flyby-venus', title: 'Venus flyby', completedAt: 1 }] })
    expect(flybyComplete(oldSave, 'venus')).toBe(true)
    expect(locationStage(oldSave, 'venus', true)).toBe('orbiter')
    expect(flybyComplete(oldSave, 'mars')).toBe(false)
  })

  it('locks an uncharted flyby and releases it after the chart', () => {
    expect(missionLocationGate({ ...player(), chartedBodies: {} }, flyby, 'mars', true, 'Mars')).toEqual({ blockedAt: 'chart', line: 'Chart Mars with the scanning satellite first.' })
    expect(missionLocationGate(player(), flyby, 'mars', true, 'Mars')).toBeNull()
  })

  it('locks surface work until the orbiter, and lets the orbiter follow the flyby', () => {
    expect(missionLocationGate(player(), mining, 'mars', true, 'Mars')).toEqual({ blockedAt: 'flyby', line: 'Fly by Mars first.' })
    const flownBy = player({ completedMissions: [{ id: 'flyby-mars', targetId: 'mars' }] })
    expect(missionLocationGate(flownBy, mining, 'mars', true, 'Mars')).toEqual({ blockedAt: 'orbiter', line: 'Deploy the orbital probe at Mars first.' })
    expect(missionLocationGate(flownBy, orbiter, 'mars', true, 'Mars')).toBeNull()
    expect(missionLocationGate(player({ completedMissions: [{ id: 'flyby-mars', targetId: 'mars' }, { id: 'orbiter-mars', targetId: 'mars' }] }), mining, 'mars', true, 'Mars')).toBeNull()
    expect(missionLocationGate(player(), mining, 'mars', false, 'Mars')).toBeNull()
  })

  it('does not count failed flights as flyby or insertion milestones', () => {
    const failedFlyby = player({ completedMissions: [{ id: 'flyby-mars', targetId: 'mars', failed: true }] })
    expect(flybyComplete(failedFlyby, 'mars')).toBe(false)
    expect(locationStage(failedFlyby, 'mars', true)).toBe('flyby')
    const failedInsertion = player({ completedMissions: [{ id: 'flyby-mars', targetId: 'mars' }, { id: 'orbiter-mars', targetId: 'mars', failed: true }] })
    expect(orbiterComplete(failedInsertion, 'mars')).toBe(false)
    expect(locationStage(failedInsertion, 'mars', true)).toBe('orbiter')
  })

  it('keeps previously completed surface saves playable', () => {
    const legacy = player({ completedMissions: [{ id: 'flyby-mars', targetId: 'mars' }, { id: 'rover-landing-mars', targetId: 'mars' }] })
    expect(locationStage(legacy, 'mars', true)).toBe('surface')
    expect(orbiterComplete(legacy, 'mars')).toBe(false)
  })

  it('opens standalone lander only after orbital progression and records a body-specific touchdown', () => {
    const lander: Mission = { ...flyby, id: 'lander-mars', requires: { ...flyby.requires, lander: true } }
    const flownBy = player({ completedMissions: [{ id: 'flyby-mars', targetId: 'mars' }] })
    expect(missionLocationGate(flownBy, lander, 'mars', true, 'Mars')?.line).toContain('flyby and orbital insertion')
    const orbited = player({ missionsDone: 2, completedMissions: [{ id: 'flyby-mars', targetId: 'mars' }, { id: 'orbiter-mars', targetId: 'mars' }] })
    expect(missionLocationGate(orbited, lander, 'mars', true, 'Mars')).toBeNull()
    expect(missionLocationGate(orbited, lander, 'moon', true, 'Moon')?.blockedAt).toBe('chart')
    expect(surfaceLandingComplete({ landedSites: { mars: { landedAt: 1, zone: 'prime' } }, completedMissions: [] }, 'mars')).toBe(true)
    expect(surfaceLandingComplete({ landedSites: { mars: { landedAt: 1, zone: 'prime' } }, completedMissions: [] }, 'moon')).toBe(false)
  })

  it('does not gate a scan or a delivery chart behind a flyby', () => {
    expect(missionLocationGate({ ...player(), chartedBodies: {} }, survey, 'mars', true, 'Mars')).toBeNull()
    const delivery = { ...mining, id: 'delivery', targetId: 'mars', deliveryTargetId: 'moon' }
    expect(missionLocationGate(player(), delivery, 'mars', true, 'Mars')?.line).toBe('Chart the delivery location with the scanning satellite first.')
  })

  it('finds a flyby by target, not by title', () => {
    expect(hasFlybyMission({ missions: [flyby] }, 'mars')).toBe(true)
    expect(hasFlybyMission({ missions: [flyby] }, 'moon')).toBe(false)
  })
})

describe('mission pick gate', () => {
  const mars = { id: 'mars', name: 'Mars', type: 'planet' as const }
  const vesta = { id: 'vesta', name: 'Vesta', type: 'asteroid' as const }
  const satellite: Mission = { ...flyby, id: 'story-planet-scan-satellite-launch', payload: { type: 'satellite', name: 'Scanning satellite', cargoCost: 0, instrumentId: 'planet-scan-satellite' } }
  const shower: Mission = { ...mining, id: 'self-directed-orionids-night-run', targetId: 'orionids-shower-field' }
  const catalog = { missions: [flyby, mining, satellite], targets: [mars, vesta] }

  it('names the missing flyby for a surface pick on a charted body', () => {
    expect(missionPickGate(player(), catalog, mining, 'mars')).toEqual({ blockedAt: 'flyby', line: 'Fly by Mars first.' })
  })

  it('leaves scans, event fields and a pick with no body alone', () => {
    expect(missionPickGate({ ...player(), chartedBodies: {} }, catalog, satellite, 'mars')).toBeNull()
    expect(missionPickGate({ ...player(), chartedBodies: {} }, catalog, shower, 'orionids-shower-field')).toBeNull()
    expect(missionPickGate(player(), catalog, mining, undefined)).toBeNull()
  })

  it('keeps the delivery chart line ahead of the flyby', () => {
    const delivery = { ...mining, id: 'delivery', targetId: 'mars', deliveryTargetId: 'moon' }
    expect(missionPickGate(player(), catalog, delivery, 'mars')?.line).toBe('Chart the delivery location with the scanning satellite first.')
  })

  it('keeps outer and belt targets locked despite chart and visit receipts', () => {
    const jupiter = { id: 'jupiter', name: 'Jupiter', type: 'planet' as const }
    const psyche = { id: 'psyche', name: 'Psyche', type: 'asteroid' as const }
    const outerCatalog = {
      missions: [flyby, orbiter, { ...flyby, id: 'flyby-jupiter', targetId: 'jupiter' }],
      targets: [mars, vesta, jupiter, psyche],
    }
    const charted = player({
      chartedBodies: { jupiter: { chartedAt: 1, researchXpAwarded: 12 }, psyche: { chartedAt: 1, researchXpAwarded: 12 } },
    })
    expect(missionPickGate(charted, outerCatalog, { ...flyby, id: 'flyby-jupiter', targetId: 'jupiter' }, 'jupiter')?.blockedAt).toBe('region')
    expect(missionPickGate(charted, outerCatalog, { ...flyby, id: 'flyby-psyche', targetId: 'psyche' }, 'psyche')?.blockedAt).toBe('region')
    const flybyDone = player({
      chartedBodies: { jupiter: { chartedAt: 1, researchXpAwarded: 12 } },
      completedMissions: [{ id: 'flyby-jupiter', targetId: 'jupiter', title: 'Jupiter flyby', completedAt: 1 }],
    })
    expect(missionPickGate(flybyDone, outerCatalog, { ...orbiter, id: 'orbiter-jupiter', targetId: 'jupiter' }, 'jupiter')?.blockedAt).toBe('region')
  })
})
