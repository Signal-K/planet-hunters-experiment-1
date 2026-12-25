import { DEFAULT_STATE } from './game-state'
import { ROCKET_PRICES } from '@/lib/data/economy'
import { describe, expect, it } from 'vitest'
import { MISSIONS, ROCKET_MODELS, ROCKET_IDS, canonicalRocketId, rocketConfigForModel } from '@/lib/data'
import type { Mission } from '@/lib/data'
import { ROCKET_ASSETS } from './rocket-assets'
import {
  agencyRocket,
  getRequiredRocketModel,
  rocketCompatibleWithMission,
  rocketJobRoles,
  rocketMissionFit,
  rocketPrice,
  selectRocketForMission,
} from './rockets'

const telescopeLaunch: Mission = {
  id: 'story-transit-telescope-launch',
  title: 'Launch Space Telescope',
  brief: 'Deploy your own TESS-class telescope into Earth orbit.',
  tag: 'STORY',
  difficulty: 'L1',
  locked: false,
  sequence: 4,
  payload: { type: 'satellite', name: 'Space Telescope', cargoCost: 0 },
  requires: { minerals: {}, cargo_min: 0, drill_tier: 1, max_orbit: 1 },
  payout: { francs: 0, affinity: 0 },
}

describe('rocketPrice', () => {
  it('charges the fixed build price for the starter Explorer even on a fresh account', () => {
    const explorer = ROCKET_MODELS.find(rocket => rocket.id === ROCKET_IDS.explorer)!
    expect(rocketPrice(explorer, DEFAULT_STATE.player)).toBe(ROCKET_PRICES.explorerAfterTraining)
    expect(rocketPrice(explorer, { ...DEFAULT_STATE.player, missionsDone: 0 })).toBeGreaterThan(0)
  })
})

describe('getRequiredRocketModel', () => {
  it('uses canonical runtime ids and resolves legacy ids only at the compatibility boundary', () => {
    expect(ROCKET_MODELS.slice(0, 2).map(rocket => rocket.id)).toEqual([ROCKET_IDS.explorer, ROCKET_IDS.prospector])
    expect(ROCKET_MODELS.some(rocket => /^sr\d$/.test(rocket.id))).toBe(false)
    expect(canonicalRocketId('sr1')).toBe(ROCKET_IDS.explorer)
    expect(canonicalRocketId('sr2')).toBe(ROCKET_IDS.prospector)
    expect(canonicalRocketId(ROCKET_IDS.explorer)).toBe(ROCKET_IDS.explorer)
  })

  it('returns the starter vehicle before later tiers unlock', () => {
    const rocket = getRequiredRocketModel(0)

    expect(rocket.locked).toBe(false)
    expect(rocket.missionsRequired).toBeLessThanOrEqual(0)
  })

  it('returns the highest-tier unlocked vehicle for current progression', () => {
    const missionsDone = Math.max(...ROCKET_MODELS.map(rocket => rocket.missionsRequired))
    const expectedTier = Math.max(
      ...ROCKET_MODELS
        .filter(rocket => !rocket.locked && rocket.missionsRequired <= missionsDone)
        .map(rocket => rocket.tier),
    )

    expect(getRequiredRocketModel(missionsDone).tier).toBe(expectedTier)
  })
})

describe('selectRocketForMission', () => {
  it('defaults the telescope launch to Explorer when both vehicles can fly it', () => {
    const explorer = ROCKET_MODELS.find(rocket => rocket.id === ROCKET_IDS.explorer)!
    const prospector = ROCKET_MODELS.find(rocket => rocket.id === ROCKET_IDS.prospector)!

    expect(rocketCompatibleWithMission(explorer, telescopeLaunch)).toBe(true)
    expect(rocketCompatibleWithMission(prospector, telescopeLaunch)).toBe(true)
    expect(selectRocketForMission(3, telescopeLaunch).id).toBe(ROCKET_IDS.explorer)
  })

  it('defaults the Transport lesson to the cheapest vehicle that can fly both legs', () => {
    const transport = MISSIONS.find(mission => mission.sequence === 2)!
    const selected = selectRocketForMission(1, transport)

    expect(transport.deliveryTargetId).toBeTruthy()
    expect(rocketCompatibleWithMission(selected, transport)).toBe(true)
    const cheaperCompatible = ROCKET_MODELS.filter(rocket =>
      rocketCompatibleWithMission(rocket, transport) && rocket.costFrancs < selected.costFrancs)
    expect(cheaperCompatible).toHaveLength(0)
  })

  it('reports cargo, orbit, and drill against the current job', () => {
    const explorer = ROCKET_MODELS.find(rocket => rocket.id === ROCKET_IDS.explorer)!
    const fit = rocketMissionFit(explorer, telescopeLaunch)

    expect(fit.map(check => check.key)).toEqual(['cargo', 'orbit', 'drill'])
    expect(fit.every(check => check.ok)).toBe(true)
    expect(fit.find(check => check.key === 'cargo')).toMatchObject({ have: '6U', need: 'NONE' })
  })
})

describe('rocketConfigForModel', () => {
  it('maps the selectable model names to their canonical unibody loadouts', () => {
    expect(rocketConfigForModel(ROCKET_MODELS.find(rocket => rocket.id === ROCKET_IDS.explorer))).toEqual({
      chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill',
    })
    expect(rocketConfigForModel(ROCKET_MODELS.find(rocket => rocket.id === ROCKET_IDS.prospector))).toEqual({
      chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2',
    })
  })
})

describe('rocket asset family', () => {
  it('keeps one exterior and blueprint pair per canonical vehicle', () => {
    expect(ROCKET_ASSETS.explorer.exterior).toContain('explorer-exterior.png')
    expect(ROCKET_ASSETS.explorer.blueprint).toContain('sr1_cutaway.png')
    expect(ROCKET_ASSETS.prospector.exterior).toContain('prospector-exterior.png')
    expect(ROCKET_ASSETS.prospector.blueprint).toContain('sr2_cutaway.png')
    expect(new Set(Object.values(ROCKET_ASSETS).map(assets => assets.exterior)).size).toBe(3)
    expect(ROCKET_ASSETS.surveyor.blueprint).toContain('surveyor_cutaway.png')
    expect(new Set(Object.values(ROCKET_ASSETS).map(assets => assets.blueprint)).size).toBe(3)
  })
})

describe('rocketJobRoles', () => {
  const unlocked = ROCKET_MODELS.filter(model => !model.locked)
  const job = (cargo: number, orbit: number): Mission => ({ ...telescopeLaunch, payload: undefined, requires: { ...telescopeLaunch.requires, cargo_min: cargo, max_orbit: orbit, drill_tier: 1 } })

  it('flies the smallest rocket that fits; bigger ones are not needed and say what they are for', () => {
    const roles = rocketJobRoles(unlocked, job(4, 3), () => true)
    expect(roles.get(ROCKET_IDS.explorer)).toEqual({ kind: 'use' })
    expect(roles.get(ROCKET_IDS.prospector)).toEqual({ kind: 'not-needed', note: 'Not needed: for more than 6U or past ORB 5' })
  })

  it('needs a bigger rocket for more cargo or a farther orbit, and says which limit the small one misses', () => {
    const cargo = rocketJobRoles(unlocked, job(8, 3), rocket => rocketCompatibleWithMission(rocket, job(8, 3)))
    expect(cargo.get(ROCKET_IDS.explorer)).toEqual({ kind: 'too-small', note: 'Too small: this job carries 8U' })
    expect(cargo.get(ROCKET_IDS.prospector)).toEqual({ kind: 'use' })
    const far = rocketJobRoles(unlocked, job(4, 7), rocket => rocketCompatibleWithMission(rocket, job(4, 7)))
    expect(far.get(ROCKET_IDS.explorer)).toEqual({ kind: 'too-small', note: 'Cannot reach ORB 7' })
    expect(far.get(ROCKET_IDS.prospector)).toEqual({ kind: 'use' })
  })
})

it('assigns the strongest released hull supported by progress and the pad', () => {
  const player = { ...DEFAULT_STATE.player, missionsDone: 0 }
  expect(agencyRocket(player).id).toBe('explorer')
  expect(agencyRocket({ ...player, missionsDone: 1 }).id).toBe('prospector')
  expect(agencyRocket({ ...player, missionsDone: 6 }).id).toBe('prospector')
  expect(agencyRocket({ ...player, missionsDone: 6, agencyLevels: { launch: 2 } }).id).toBe('surveyor')
  expect(agencyRocket({ ...player, unlockedBlueprints: ['rocket:prospector'] }).id).toBe('prospector')
})
