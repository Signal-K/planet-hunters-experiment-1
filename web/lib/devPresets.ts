import { STARTER_BASE_PLACED, STARTER_BASE_PLOTS } from '@/lib/data/starter-base'
import { completeChainRadio, getShowerChain } from '@/lib/orionids/chain'
import { VISUAL_TESS_CANDIDATE } from '@/lib/visual-fixtures'
import { planetHuntersReceiptId } from '@/lib/planet-hunters'
import { rocketConfigForModel } from '@/lib/data/rockets'
import { weekKey } from '@/lib/research/paths'
import { ROCKET_PRICES } from '@/lib/data/economy'
import type { GameState, Player } from '@/game-context'
import { MISSIONS, ROCKET_IDS, TARGETS } from '@/lib/data'
import { sectorDeposits, sectorIds } from '@/lib/probes/survey-probe'
import { ORIONIDS_NIGHT_RUN_ID, RESOURCE_FOCUS_MISSION_ID, SELF_DIRECTED_MINING_MISSION_ID, showerRunMission } from '@/lib/data/missions'
import { isSandboxName, resolveSandbox } from '@/lib/sandbox'
import { missionFromPlan, type MissionPlan } from '@/lib/mission-planner'
import { MINERAL_META } from '@/lib/data/minerals'

const FIRST_MISSION = MISSIONS.find(m => m.sequence === 1) ?? MISSIONS[0]
const WORKSHOP_MISSION = { ...(MISSIONS.find(m => m.id === 'lnm_relay_psyche_ceres') ?? FIRST_MISSION), id: 'qa-workshop-relay', title: 'Workshop relay fit check', targetId: 'lutetia', requires: { minerals: { nickel: 2, cobalt: 2 }, cargo_min: 8, drill_tier: 2, max_orbit: 6 } }
/** SSL workshop chain: a surface plan that requires the fitted lander all the way to touchdown. */
const CHAIN_MISSION = {
  ...WORKSHOP_MISSION,
  id: 'qa-workshop-chain',
  title: 'Workshop chain check',
  targetId: 'moon',
  deliveryTargetId: undefined,
  requires: { ...WORKSHOP_MISSION.requires, cargo_min: 6, drill_tier: 1, max_orbit: 5 },
  customPlan: { id: 'qa-workshop-chain', work: 'mine' as const, targetId: 'moon', mineral: 'iron', amount: 3, createdAt: 100, zone: 'east' as const },
}
const FIRST_MINERAL = Object.keys(FIRST_MISSION.requires.minerals)[0] ?? 'iron'
// SSL-332 Transport lesson (guided mission 2) is the two-leg "mine then
// deliver" client choice — Belt Courier Run (Bennu -> Vesta) is the authored
// pick used for these dev shots.
const TRANSPORT_MISSION = MISSIONS.find(m => m.id === 'lnm_m3_relay_bennu_vesta') ?? MISSIONS.find(m => m.sequence === 2) ?? FIRST_MISSION

const BASE_PLAYER: Player = {
  francs: 150_000_000,
  activeMission: null,
  missionCount: 1,
  pendingLaunch: false,
  placed: ['launchpad'],
  placementPlots: { launchpad: 0 },
  controlBuilt: false,
  missionsDone: 0,
  explorationUnlocked: false,
  clientMissions: {},
  clientStreaks: {},
  clientCooldowns: {},
  researchAnnotations: 0,
  
  loanDebt: 0,
  loanOffered: false,
}

const EXTRACTION_DONE: Record<number, boolean> = { 0: true, 1: true, 2: true, 3: true, 4: true, 5: true, 6: true, 8: true, 9: true }
const TRANSPORT_DONE: Record<number, boolean> = { ...EXTRACTION_DONE, 30: true, 31: true, 32: true, 33: true }
const TRAINING_DONE: Record<number, boolean> = { ...TRANSPORT_DONE, 40: true, 41: true }

// Story mission synthesized at runtime in game-context.tsx once self-directed +
// the space telescope are unlocked — not in MISSIONS, so these
// presets set the ids directly rather than looking a mission up by sequence.
const TRANSIT_TELESCOPE_TARGET_ID = 'earth-orbit-transit-telescope'
const TRANSIT_TELESCOPE_MISSION_ID = 'story-transit-telescope-launch'

const POST_ONBOARDING_PLAYER: Player = {
  ...BASE_PLAYER,
  missionsDone: 3,
  placed: ['launchpad', 'transit-telescope'],
  placementPlots: { launchpad: 0, 'transit-telescope': 1 },
  explorationUnlocked: true,
  transitSatelliteLevel: 1,
  transitSatelliteLaunchedAt: null,
}

// Space Telescope built alongside the transit satellite (STS-622) —
// asteroid-discovery presets need both instruments' unlock gates cleared,
// since deepSpaceTelescopeUnlocked() also checks transitSatelliteLevel.
const ASTEROID_DISCOVERY_PLAYER: Player = {
  ...POST_ONBOARDING_PLAYER,
  placed: [...POST_ONBOARDING_PLAYER.placed, 'deep-space-telescope'],
  placementPlots: { ...POST_ONBOARDING_PLAYER.placementPlots, 'deep-space-telescope': 2 },
  transitSatelliteLevel: 2,
  deepSpaceTelescopeBuilt: true,
  deepSpaceTelescopeLevel: 1,
  clientMissions: { 'helios-propulsion-depot': 2 },
}

import { DEV_GROUPS } from './devGroups.generated'
export { DEV_GROUPS }

/** One first-outpost sandbox per early-game location. Each starts at Base one step before the lander launch. */
export const FIRST_OUTPOST_SANDBOX_TARGETS = ['moon', 'mars', 'mercury', 'venus'] as const
export const FIRST_OUTPOST_SANDBOX_FIXTURES = ['first-outpost-moon', 'first-outpost-mars', 'first-outpost-mercury', 'first-outpost-venus'] as const

/** Campaign-free starting points for the Scene Studio's sandbox: the `sandbox-*` cases of `fixture()` below. */
export const SANDBOX_FIXTURES = ['sandbox-hub', 'sandbox-transit', 'sandbox-transit-base', ...FIRST_OUTPOST_SANDBOX_FIXTURES] as const

/**
 * First-outpost sandbox: the body is charted, scanned, flown by and has an orbiter. The lander module is fitted,
 * the lander mission is open, and the Surface Silo holds one complete outpost kit. No outpost exists yet.
 */
function firstOutpostSandboxFixture(targetId: string): Partial<GameState> | null {
  if (!(FIRST_OUTPOST_SANDBOX_TARGETS as readonly string[]).includes(targetId)) return null
  const target = TARGETS.find(item => item.id === targetId)
  if (!target) return null
  const now = Date.now()
  const day = 86_400_000
  return {
    screen: 'hub',
    player: {
      ...BASE_PLAYER,
      francs: 25_000_000,
      missionsDone: 3,
      explorationUnlocked: true,
      placed: [...STARTER_BASE_PLACED],
      placementPlots: { ...STARTER_BASE_PLOTS },
      planetScanSatelliteLaunchedAt: now - 3 * day,
      chartedBodies: { [targetId]: { chartedAt: now - 3 * day, researchXpAwarded: 12 } },
      completedMissions: [
        { id: `flyby-${targetId}`, title: `${target.name} flyby`, targetId, completedAt: now - 2 * day },
        { id: `orbiter-${targetId}`, title: `${target.name} orbital insertion`, targetId, completedAt: now - day },
      ],
      landingResearched: true,
      shipCustomizerParts: { lander: 'lander-module-t1' },
      stash: { aluminium: 4, silicon: 4, nickel: 2 },
    },
    tutorial: false,
    doneSteps: TRAINING_DONE,
    missionId: null,
    targetId: null,
    rocket: rocketConfigForModel({ id: ROCKET_IDS.explorer }),
    lastCargo: null,
    popup: null,
  }
}

/**
 * A stage fixture by name. `sandbox:<fixture>[:<setup>]` is the same fixture with its campaign context removed and a
 * scene script's setup layered on (lib/sandbox.ts). The `sandbox-*` fixtures below are the campaign-free starting
 * points those scenes use: the shape a screen needs and nothing more.
 */
export function resolvePreset(name: string): Partial<GameState> | null {
  const preset = resolvePresetState(name)
  // Clear transient campaign UI even when a fixture omits the popup field.
  return preset ? { ...preset, popup: preset.popup ?? null } : null
}

function resolvePresetState(name: string): Partial<GameState> | null {
  if (isSandboxName(name)) return resolveSandbox(name, fixture)
  return fixture(name)
}

function instrumentHubFixture(researchStamps?: Player['researchStamps']): Partial<GameState> {
  return {
    screen: 'hub',
    player: {
      ...ASTEROID_DISCOVERY_PLAYER,
      transitSatelliteLaunchedAt: Date.now() - 86_400_000,
      transitSatelliteLevel: 1,
      deepSpaceTelescopeBuilt: true,
      saturnImagerLaunchedAt: Date.now() - 86_400_000,
      scanFollowUp: { targetId: 'mars', project: 'asteroid', at: Date.now() - 60_000 },
      // SSL-730: a few past classifications so Explored and All have dots on the sky map.
      tessClassifications: {
        'tic-261136679': { subjectId: 'tic-261136679', verdict: 'planet', ranges: [], submittedAt: Date.now() - 3 * 3_600_000 },
        'tic-150428135': { subjectId: 'tic-150428135', verdict: 'not_planet', ranges: [], submittedAt: Date.now() - 26 * 3_600_000 },
      },
      asteroidClassifications: {
        'neo-c4tq2a1': { candidateId: 'neo-c4tq2a1', verdict: 'likely_real', submittedAt: Date.now() - 5 * 3_600_000 },
        'neo-p21mxk0': { candidateId: 'neo-p21mxk0', verdict: 'likely_artifact', submittedAt: Date.now() - 50 * 3_600_000 },
      },
      // SSL-730: the community has launched ORI-1 (Orionids mission 2 open), one recording checked.
      orionidsEventStage: 2,
      radioMeteorClassifications: {
        '101234567': { subjectId: '101234567', workflowId: '29473', imageUrl: '', filename: 'RAD_BEDOUR_20261021_0215_BEECON_SYS001.png', imageWidth: 864, imageHeight: 595, boxes: [{ x: 120, y: 200, width: 30, height: 80 }, { x: 400, y: 180, width: 24, height: 60 }], submittedAt: Date.now() - 2 * 3_600_000 },
      },
      ...(researchStamps ? { researchStamps } : {}),
    },
    tutorial: false,
    doneSteps: TRAINING_DONE,
    missionId: null,
    targetId: null,
    rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
    lastCargo: null,
    popup: null,
  }
}

/** SSL-773: a probe at Eros for 26 hours (13 sectors mapped, 9 downloaded before, so 4 are new) and one just arrived at Vesta. */
function probeFixture(targetId = 'eros'): NonNullable<Player['probes']> {
  const body = TARGETS.find(target => target.id === targetId)!
  const launchedAt = Date.now() - 26 * 3_600_000
  const readings = Object.fromEntries(sectorIds().slice(0, 9).map(id => [id, { at: launchedAt + 20 * 3_600_000, marked: [], deposits: sectorDeposits(body, id) }]))
  return {
    [targetId]: { launchedAt, readings },
    ...(targetId === 'eros' ? { vesta: { launchedAt: Date.now() - 600_000, scanStartedAt: null, readings: {} } } : {}),
  }
}

/** SSL-831: checked radio recordings for the LEO-1 fixtures. */
function leonidRecordings(ids: string[], submittedAt: number): NonNullable<Player['radioMeteorClassifications']> {
  return Object.fromEntries(ids.map(id => [id, { subjectId: id, workflowId: '33017', imageUrl: '', filename: '', imageWidth: 949, imageHeight: 543, boxes: [], submittedAt }]))
}

function fixture(name: string): Partial<GameState> | null {
  if (name.startsWith('first-outpost-')) return firstOutpostSandboxFixture(name.slice('first-outpost-'.length))
  switch (name) {
    // ── Sandbox starting points (SSL-641): no campaign, nothing built, nothing owed ──
    case 'ui-agency-gradient': {
      const base = fixture('cp-mid')!
      return { ...base, screen: 'hub', player: { ...base.player!, agencyAccent: { id: 'mars:gradient', updatedAt: Date.now() }, locationColourMissions: { mars: 10 } } }
    }
    case 'sandbox-hub':
      return {
        screen: 'hub',
        player: { ...BASE_PLAYER, missionsDone: 3, placed: [], placementPlots: {}, explorationUnlocked: true },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'sandbox-transit': {
      // A current early-game flight, long enough to inspect and steer.
      const transitStartedAt = Date.now() - 10_000
      const plan: MissionPlan = { id: 'self-plan-moon-flight', work: 'mine', targetId: 'moon', mineral: 'iron', amount: 3, createdAt: 100, zone: 'east' }
      const target = TARGETS.find(body => body.id === plan.targetId)!
      const mission = missionFromPlan(plan, target, MINERAL_META)
      return {
        screen: 'flight',
        player: {
          ...BASE_PLAYER, missionsDone: 3, explorationUnlocked: true,
          missionPlans: { [plan.id]: plan }, activeMission: { id: plan.id, label: mission.title, mission, target }, missionPhase: 'transit',
          transitStartedAt, arrivalAt: transitStartedAt + 120_000,
        },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: plan.id, targetId: target.id,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }
    }

    case 'sandbox-transit-base': {
      const transit = resolvePresetState('sandbox-transit')!
      return { ...transit, screen: 'hub' }
    }

    // ── Mission 1 ──
    case 'solar-system-onboarding':
      return {
        screen: 'missions',
        player: { ...BASE_PLAYER, placed: [...STARTER_BASE_PLACED], placementPlots: { ...STARTER_BASE_PLOTS }, explorationUnlocked: false, planetScanSatelliteLaunchedAt: null },
        tutorial: false, doneSteps: {},
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null, popup: null,
      }

    case 'solar-system-moon-charted':
      return {
        screen: 'missions',
        player: {
          ...BASE_PLAYER,
          placed: [...STARTER_BASE_PLACED],
          placementPlots: { ...STARTER_BASE_PLOTS },
          explorationUnlocked: false,
          planetScanSatelliteLaunchedAt: Date.now() - 60_000,
          chartedBodies: { moon: { chartedAt: Date.now() - 30_000, researchXpAwarded: 12 } },
        },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null, popup: null,
      }

    case 'm1-hub':
      return {
        screen: 'hub',
        player: { ...BASE_PLAYER, missionsDone: 0 },
        tutorial: true, doneSteps: { 0: true },
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null, popup: null,
      }

    case 'hub-biome-mountains':
    case 'hub-biome-desert':
    case 'hub-biome-tundra':
    case 'hub-biome-coast': {
      const earthBiome = name.replace('hub-biome-', '') as Player['earthBiome']
      return {
        screen: 'hub',
        player: { ...POST_ONBOARDING_PLAYER, earthBiome, placed: ['launchpad', 'hangar'], placementPlots: { launchpad: 0, hangar: 1, market: 2 } },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }
    }

    case 'hub-pad-worn':
      return {
        screen: 'hub',
        player: { ...POST_ONBOARDING_PLAYER, placed: ['launchpad', 'hangar'], placementPlots: { launchpad: 0, hangar: 1, market: 2 }, padLaunches: 10 },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'hub-unplaced':
      return {
        screen: 'hub',
        player: {
          ...POST_ONBOARDING_PLAYER,
          francs: 11_500_000_000,
          placed: ['launchpad', 'control-station', 'surface-silo', 'ground-telescope'],
          placementPlots: { launchpad: 0, market: 1, 'surface-silo': 2, 'control-station': 3 },
        },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'hub-telescope-upgrades': {
      const base = fixture('hub-unplaced')!
      return { ...base, player: { ...base.player!, stash: { iron: 3 }, groundTelescopeLevels: {}, groundTelescopeGrandfathered: false } }
    }

    case 'hub-pad-l2':
    case 'hub-buildings-l3': {
      const level = name === 'hub-buildings-l3' ? 3 : 2
      return {
        screen: 'hub',
        player: {
          ...POST_ONBOARDING_PLAYER,
          francs: 80_000_000,
          placed: ['launchpad', 'hangar', 'control-station'],
          placementPlots: { launchpad: 0, market: 1, hangar: 2, 'control-station': 3 },
          agencyLevels: { launch: level, exchange: level, 'rocket-discounts': level, 'data-hub': level },
        },
      }
    }
    case 'hub-pad-l3':
      return {
        screen: 'hub',
        player: { ...POST_ONBOARDING_PLAYER, placed: ['launchpad', 'hangar'], placementPlots: { launchpad: 0, hangar: 1, market: 2 }, agencyLevels: { launch: name === 'hub-pad-l3' ? 3 : 2 }, selectedStagedRocketId: 'pad-demo', stagedRockets: [{ id: 'pad-demo', rocketId: ROCKET_IDS.prospector, rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' }, location: 'launchpad', source: 'company', missionId: FIRST_MISSION.id, targetId: 'eros' }] },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'hub-first-run':
      return {
        screen: 'hub',
        player: { ...POST_ONBOARDING_PLAYER, placed: ['launchpad'], placementPlots: { launchpad: 0 } },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'hub-orionids-complete':
      return {
        screen: 'hub',
        player: {
          ...POST_ONBOARDING_PLAYER,
          placed: ['launchpad', 'hangar'], placementPlots: { launchpad: 0, hangar: 1, market: 2 },
          badges: { 'orionids-2026': { eventId: 'orionids-2026', tier: 'gold', earnedAt: 1 } },
        },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'constellation-hub':
      return {
        screen: 'hub',
        player: {
          ...BASE_PLAYER,
          missionsDone: 1,
          completedMissions: [{ id: FIRST_MISSION.id, title: FIRST_MISSION.title, targetId: 'eros', completedAt: 42, runId: 'constellation-fixture', kind: 'client' }],
        },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null, popup: null,
      }

    case 'm1-fab':
      return {
        screen: 'fab',
        player: { ...BASE_PLAYER, missionsDone: 0 },
        tutorial: true, doneSteps: { 0: true, 1: true, 2: true, 3: true },
        missionId: FIRST_MISSION.id, targetId: 'eros',
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null, popup: null,
      }

    case 'solar-playtest': {
      const field = resolvePresetState('solar-site-mining')!
      return { ...field, screen: 'landing', visualFixture: 'solar-mining', player: { ...field.player!, missionPhase: 'landing', landingStartedAt: Date.now(), miningCargoInProgress: undefined } }
    }
    case 'solar-field-mining':
      return { ...resolvePresetState('solar-site-mining')!, visualFixture: 'solar-mining' }
    case 'solar-site-mining': {
      const plan: MissionPlan = { id: 'self-plan-fixture-mine', work: 'mine', targetId: 'mercury', mineral: 'iron', amount: 3, createdAt: 100, zone: 'east' }
      const target = TARGETS.find(body => body.id === plan.targetId)!
      const mission = missionFromPlan(plan, target, MINERAL_META)
      return { ...resolvePresetState('m1-mining')!, tutorial: false, doneSteps: TRAINING_DONE,
        missionId: plan.id, targetId: target.id,
        player: { ...POST_ONBOARDING_PLAYER, missionPlans: { [plan.id]: plan }, miningCargoInProgress: { iron: 1 }, miningLaserCharges: 12, activeMission: { id: plan.id, label: mission.title, mission, target } } }
    }
    case 'ui-mining-survey': {
      const base = resolvePresetState('m1-mining')!
      const plan = { id: 'self-plan-probe-field', targetId: 'eros', work: 'mine' as const, mineral: 'aluminium', amount: 1, createdAt: Date.now() }
      const body = TARGETS.find(target => target.id === 'eros')!
      const readings = Object.fromEntries(['0_0', '1_0'].map(id => [id, { at: Date.now(), deposits: sectorDeposits(body, id), marked: [] }]))
      return { ...base, tutorial: false, doneSteps: TRAINING_DONE, missionId: plan.id,
        player: { ...POST_ONBOARDING_PLAYER, placed: ['launchpad', 'control-station', 'surface-silo'], missionPlans: { [plan.id]: plan }, probes: { eros: { launchedAt: Date.now(), readings } }, activeMission: { id: plan.id, label: 'Mine aluminium at Eros' } } }
    }

    case 'm1-mining':
      return {
        screen: 'mining',
        player: { ...BASE_PLAYER, missionsDone: 0, activeMission: { id: FIRST_MISSION.id, label: `${FIRST_MISSION.title} → Eros` } },
        tutorial: true, doneSteps: { 0: true, 1: true, 2: true, 3: true, 4: true, 5: true },
        missionId: FIRST_MISSION.id, targetId: 'eros',
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null, popup: null,
      }

    case 'ui-flight-return': {
      const base = resolvePresetState('m1-return')!
      const now = Date.now()
      return { ...base, tutorial: false, player: { ...base.player!, missionsDone: 3, explorationUnlocked: true, transitStartedAt: now - 2 * 60_000, arrivalAt: now + 10 * 60_000, rocketLivery: { hull: 'blue', trim: 'cream', decal: 'none', updatedAt: now } } }
    }

    case 'm1-return':
      return {
        screen: 'flight',
        player: { ...BASE_PLAYER, missionsDone: 0, activeMission: { id: FIRST_MISSION.id, label: `${FIRST_MISSION.title} → Eros` }, returningToEarth: true, debriefPending: true, missionPhase: 'transit', transitStartedAt: Date.now(), arrivalAt: null },
        tutorial: true, doneSteps: { 0: true, 1: true, 2: true, 3: true, 4: true, 5: true },
        missionId: FIRST_MISSION.id, targetId: 'eros',
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: { ...FIRST_MISSION.requires.minerals, [FIRST_MINERAL]: (FIRST_MISSION.requires.minerals[FIRST_MINERAL] ?? 1) + 3, nickel: 2 }, popup: null,
      }

    case 'm1-home': {
      const haul = { ...FIRST_MISSION.requires.minerals, [FIRST_MINERAL]: (FIRST_MISSION.requires.minerals[FIRST_MINERAL] ?? 1) + 3, nickel: 2, iron: 2, silicon: 1 }
      return {
        screen: 'debrief',
        player: {
          ...BASE_PLAYER, missionsDone: 0, stash: { ...haul, cobalt: 3 },
          placed: [...(BASE_PLAYER.placed ?? []), 'surface-silo'],
          activeMission: { id: FIRST_MISSION.id, label: `${FIRST_MISSION.title} → Eros` }, missionPhase: 'debrief', homeDeliveryPending: true,
        },
        tutorial: true, doneSteps: { 0: true, 1: true, 2: true, 3: true, 4: true, 5: true, 6: true },
        missionId: FIRST_MISSION.id, targetId: 'eros',
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: haul, popup: null,
      }
    }

    case 'm1-debrief':
      return {
        screen: 'debrief',
        player: { ...BASE_PLAYER, missionsDone: 0, stash: { [FIRST_MINERAL]: FIRST_MISSION.requires.minerals[FIRST_MINERAL] ?? 1 } },
        tutorial: true, doneSteps: { 0: true, 1: true, 2: true, 3: true, 4: true, 5: true, 6: true },
        missionId: FIRST_MISSION.id, targetId: 'eros',
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: FIRST_MISSION.requires.minerals, popup: null,
      }

    // ── Transport (guided mission 2: two-leg "mine then deliver" client pick) ──
    case 'transport-hub':
      return {
        screen: 'hub',
        player: { ...BASE_PLAYER, missionsDone: 1 },
        tutorial: true, doneSteps: EXTRACTION_DONE,
        missionId: null, targetId: null, deliveryTargetId: null,
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null, popup: null,
      }

    case 'transport-fab':
      return {
        screen: 'fab',
        player: { ...BASE_PLAYER, missionsDone: 1, francs: BASE_PLAYER.francs - ROCKET_PRICES.prospector },
        tutorial: true, doneSteps: { ...EXTRACTION_DONE, 30: true, 31: true },
        missionId: TRANSPORT_MISSION.id, targetId: TRANSPORT_MISSION.targetId ?? 'bennu', deliveryTargetId: TRANSPORT_MISSION.deliveryTargetId ?? 'vesta',
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'transport-mining':
      return {
        screen: 'mining',
        player: { ...BASE_PLAYER, missionsDone: 1, activeMission: { id: TRANSPORT_MISSION.id, label: `${TRANSPORT_MISSION.title} → ${TRANSPORT_MISSION.targetId}` } },
        tutorial: true, doneSteps: { ...EXTRACTION_DONE, 30: true, 31: true, 32: true },
        missionId: TRANSPORT_MISSION.id, targetId: TRANSPORT_MISSION.targetId ?? 'bennu', deliveryTargetId: TRANSPORT_MISSION.deliveryTargetId ?? 'vesta',
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'solar-site-delivery': {
      const plan: MissionPlan = { id: 'self-plan-fixture-solar', work: 'deliver', targetId: 'mercury', mineral: 'iron', amount: 3, createdAt: 100, zone: 'east' }
      const target = TARGETS.find(body => body.id === plan.targetId)!
      const mission = missionFromPlan(plan, target, MINERAL_META)
      return {
        screen: 'landing', tutorial: false, doneSteps: TRAINING_DONE,
        missionId: plan.id, targetId: target.id, deliveryTargetId: target.id,
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: { iron: 3 }, popup: null,
        player: { ...POST_ONBOARDING_PLAYER, missionPlans: { [plan.id]: plan }, activeMission: { id: plan.id, label: mission.title, mission, target }, missionRunId: 'solar-site-fixture', missionPhase: 'landing', headingToDelivery: true, landingStartedAt: Date.now() },
      }
    }

    case 'transport-delivery-timed': {
      const delivery = fixture('transport-delivery')!
      return { ...delivery, tutorial: false, player: { ...POST_ONBOARDING_PLAYER, activeMission: delivery.player!.activeMission, deliveryUnloadStartedAt: Date.now() } }
    }

    case 'transport-delivery':
      return {
        screen: 'delivery',
        player: { ...BASE_PLAYER, missionsDone: 1, activeMission: { id: TRANSPORT_MISSION.id, label: `${TRANSPORT_MISSION.title} → ${TRANSPORT_MISSION.targetId}` } },
        tutorial: true, doneSteps: { ...EXTRACTION_DONE, 30: true, 31: true, 32: true },
        missionId: TRANSPORT_MISSION.id, targetId: TRANSPORT_MISSION.targetId ?? 'bennu', deliveryTargetId: TRANSPORT_MISSION.deliveryTargetId ?? 'vesta',
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: { ...(TRANSPORT_MISSION.requires?.minerals ?? {}), ice: 3 }, popup: null,
      }

    case 'transport-debrief':
      return {
        screen: 'debrief',
        player: { ...BASE_PLAYER, missionsDone: 1 },
        tutorial: true, doneSteps: { ...EXTRACTION_DONE, 30: true, 31: true, 32: true },
        missionId: TRANSPORT_MISSION.id, targetId: TRANSPORT_MISSION.targetId ?? 'bennu', deliveryTargetId: TRANSPORT_MISSION.deliveryTargetId ?? 'vesta',
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: TRANSPORT_MISSION.requires.minerals, popup: null,
      }

    // ── Storage Silo (last training step; placing it opens Exploration) ──
    case 'telescope-hub':
      return {
        screen: 'hub',
        player: POST_ONBOARDING_PLAYER,
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'telescope-fab':
      return {
        screen: 'fab',
        player: POST_ONBOARDING_PLAYER,
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: TRANSIT_TELESCOPE_MISSION_ID, targetId: TRANSIT_TELESCOPE_TARGET_ID,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'telescope-transit':
      {
        const transitStartedAt = Date.now() - 30_000
      return {
        screen: 'flight',
        player: { ...POST_ONBOARDING_PLAYER, activeMission: { id: TRANSIT_TELESCOPE_MISSION_ID, label: 'Launch Space Telescope → Earth Orbit' }, transitStartedAt, arrivalAt: transitStartedAt + 90_000 },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: TRANSIT_TELESCOPE_MISSION_ID, targetId: TRANSIT_TELESCOPE_TARGET_ID,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }
      }

    case 'telescope-debrief':
      return {
        screen: 'debrief',
        player: { ...POST_ONBOARDING_PLAYER, transitSatelliteLaunchedAt: Date.now(), transitSatelliteLevel: 1 },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: TRANSIT_TELESCOPE_MISSION_ID, targetId: TRANSIT_TELESCOPE_TARGET_ID,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: {}, popup: null,
      }

    case 'ship-customizer':
      return {
        screen: 'hangar',
        player: {
          ...BASE_PLAYER,
          missionsDone: 1,
        },
        tutorial: false,
        doneSteps: EXTRACTION_DONE,
        missionId: TRANSPORT_MISSION.id,
        targetId: TRANSPORT_MISSION.targetId ?? 'bennu',
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null,
        popup: null,
      }

    case 'ui-hangar-assembly':
      return {
        screen: 'hangar',
        player: {
          ...BASE_PLAYER,
          missionsDone: 1,
          pendingLaunch: true,
        },
        tutorial: false,
        doneSteps: EXTRACTION_DONE,
        missionId: TRANSPORT_MISSION.id,
        targetId: TRANSPORT_MISSION.targetId,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null,
        popup: null,
      }

    // ── Recently overhauled UI surfaces ──
    case 'ui-free-ops-fab':
      // Exploration opens the launch route with no mission picked; it must hand over to the Mission Board.
      return { ...fixture('ui-mission-board'), screen: 'fab' }
    case 'ui-orionids-events-stage2':
      // Shower run done (event stage 2): the Orionids card opens mission 2 on ORI-1.
      { const board = fixture('ui-mission-board')!
      return { ...board, player: { ...board.player!, orionidsEventStage: 2, orionidsFragments: { caught: 25, redeemed: 0 } } } }
    case 'ui-orionids-ready':
      return {
        screen: 'missions',
        player: {
          ...POST_ONBOARDING_PLAYER,
          fireballSpotter: { readAt: 1, passedAt: 1 },
          orionidsEventStage: 0,
        },
        tutorial: false,
        doneSteps: TRAINING_DONE,
        missionId: null,
        targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null,
        popup: null,
      }
    case 'ui-location-scan':
      return { ...fixture('ui-mission-board')!, player: { ...POST_ONBOARDING_PLAYER, planetScanSatelliteLaunchedAt: 1 } }
    case 'ui-timed-asteroid':
    case 'ui-timed-comet':
      return { ...fixture('ui-mission-board')!, player: { ...POST_ONBOARDING_PLAYER, transitSatelliteLaunchedAt: 1 } }
    case 'ui-mission-board':
      return {
        screen: 'missions',
        player: {
          ...BASE_PLAYER,
          missionsDone: 2,
          placed: ['launchpad', 'surface-silo'],
          placementPlots: { launchpad: 0, 'surface-silo': 1 },
          explorationUnlocked: true,
          clientMissions: { 'helios-propulsion-depot': 2, 'lumen-research': 1 },
          lastClient: 'helios-propulsion-depot',
        },
        tutorial: false,
        doneSteps: TRANSPORT_DONE,
        missionId: null,
        targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null,
        popup: null,
      }

    case 'ui-target-picker':
      return {
        screen: 'targets',
        player: { ...BASE_PLAYER, missionsDone: 1 },
        tutorial: false,
        doneSteps: EXTRACTION_DONE,
        missionId: TRANSPORT_MISSION.id,
        targetId: TRANSPORT_MISSION.targetId ?? 'bennu',
        deliveryTargetId: TRANSPORT_MISSION.deliveryTargetId ?? 'vesta',
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null,
        popup: null,
      }

    case 'ui-launch-review':
      // Launch review reached from the solar map: one rocket, the place, the work, the cargo. Agency mission (self-directed mining) at Mercury.
      return {
        screen: 'fab',
        player: { ...POST_ONBOARDING_PLAYER, placed: ['launchpad', 'hangar', 'control-station', 'surface-silo'], placementPlots: { launchpad: 0, market: 1, hangar: 2, 'control-station': 3, 'surface-silo': 4 } },
        tutorial: false,
        doneSteps: TRAINING_DONE,
        missionId: SELF_DIRECTED_MINING_MISSION_ID,
        targetId: 'mercury',
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null,
        popup: null,
      }

    case 'ui-probe-mars':
    case 'ui-probe-europa':
    case 'ui-probe-launch':
      return {
        screen: 'missions',
        player: { ...POST_ONBOARDING_PLAYER, placed: ['launchpad', 'control-station'], placementPlots: { launchpad: 0, 'control-station': 1 } },
        tutorial: false,
        doneSteps: TRAINING_DONE,
        missionId: null,
        targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null,
        popup: null,
      }

    case 'ui-probe-debrief':
      return {
        screen: 'debrief',
        player: {
          ...POST_ONBOARDING_PLAYER,
          placed: ['launchpad', 'control-station'],
          placementPlots: { launchpad: 0, 'control-station': 1 },
          activeMission: { id: 'probe-launch-eros', label: 'Survey probe to Eros' },
          missionPhase: 'debrief',
          probes: { eros: { launchedAt: Date.now(), scanStartedAt: null, readings: {} } },
        },
        tutorial: false,
        doneSteps: TRAINING_DONE,
        missionId: 'probe-launch-eros',
        targetId: 'eros',
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: {},
        popup: null,
      }

    case 'ui-orionids-shower-mining':
    case 'ui-orionids-shower-mining-fresh':
    case 'ui-orionids-shower-debrief': {
      const home = name === 'ui-orionids-shower-debrief'
      const haul = { orionid_debris: 19, iron: 2 }
      return {
        screen: home ? 'debrief' : 'mining',
        player: {
          ...POST_ONBOARDING_PLAYER,
          activeMission: { id: ORIONIDS_NIGHT_RUN_ID, label: 'Orionids shower run' },
          missionPhase: home ? 'debrief' : 'mining',
          orionidsFragments: { caught: name === 'ui-orionids-shower-mining-fresh' ? 5 : 25, redeemed: 0 },
          orionidsRunBaseline: 5,
          stash: home ? haul : {},
        },
        tutorial: false,
        doneSteps: TRAINING_DONE,
        missionId: ORIONIDS_NIGHT_RUN_ID,
        targetId: 'eros',
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: home ? haul : null,
        popup: null,
      }
    }

    // SSL-658: a Leonids run for a player with 40 Orionid catches. Only Leonid fragments count: 0 of 20 at accept.
    case 'ui-leonids-shower-mining-fresh': {
      const runId = showerRunMission('leonids-2026').id
      return {
        screen: 'mining',
        player: {
          ...POST_ONBOARDING_PLAYER,
          activeMission: { id: runId, label: 'Leonids shower run' },
          missionPhase: 'mining',
          orionidsFragments: { caught: 40, redeemed: 0 },
          orionidsRunBaseline: 40,
          showerFragments: { 'leonids-2026': { caught: 2, redeemed: 0 } },
          showerRunBaselines: { 'leonids-2026': 2 },
        },
        tutorial: false,
        doneSteps: TRAINING_DONE,
        missionId: runId,
        targetId: showerRunMission('leonids-2026').targetId,
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null,
        popup: null,
      }
    }

    // SSL-831: the Leonids event set. The run comes home with 20 caught since accept (22 in the ledger).
    case 'ui-leonids-shower-debrief': {
      const runId = showerRunMission('leonids-2026').id
      const haul = { leonid_debris: 20, iron: 2 }
      return {
        screen: 'debrief',
        player: {
          ...POST_ONBOARDING_PLAYER,
          fireballSpotter: { readAt: 1, passedAt: 1 },
          activeMission: { id: runId, label: 'Leonids shower run' },
          missionPhase: 'debrief',
          showerFragments: { 'leonids-2026': { caught: 22, redeemed: 0 } },
          showerRunBaselines: { 'leonids-2026': 2 },
          stash: haul,
        },
        tutorial: false,
        doneSteps: TRAINING_DONE,
        missionId: runId,
        targetId: showerRunMission('leonids-2026').targetId,
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: haul,
        popup: null,
      }
    }

    case 'ui-clients-surplus':
      return {
        screen: 'missions',
        popup: null,
        player: {
          ...POST_ONBOARDING_PLAYER,
          clientMissions: { 'helios-propulsion-depot': 10, 'lumen-research': 1 },
          stash: { platinum: 14, nickel: 6, iron: 20 },
        },
      }
    case 'ui-events-specials-gold':
    case 'ui-events-specials-silver': {
      const gold = name === 'ui-events-specials-gold'
      const earned = Date.parse('2026-10-22T03:00:00Z')
      return {
        screen: 'missions',
        popup: null,
        player: {
          ...POST_ONBOARDING_PLAYER,
          fireballSpotter: { readAt: 1, passedAt: 1 },
          orionidsEventStage: 3,
          badges: gold
            ? { 'orionids-2026': { eventId: 'orionids-2026', tier: 'gold', earnedAt: earned }, 'leonids-2026': { eventId: 'leonids-2026', tier: 'gold', earnedAt: Date.parse('2026-11-17T12:00:00Z') } }
            : { 'orionids-2026': { eventId: 'orionids-2026', tier: 'silver', earnedAt: Date.parse('2026-11-09T12:00:00Z') } },
          ...(gold ? {
            meteoriteMastery: 1,
            showerChains: { 'leonids-2026': { stage: 2, at: Date.parse('2026-11-17T12:00:00Z') } },
            orionidsFinds: { 'tic-1': { subjectId: 'tic-1', targetId: null, name: 'TIC 1', tier: 'gold' as const, earnedAt: earned, marker: 'orionids-found' as const, voucher: 'owned' as const } },
          } : {}),
        },
      }
    }
    case 'ui-map-live-event':
    case 'ui-map-event-expired':
    case 'ui-leonids-events':
    case 'ui-leonids-events-leo1': {
      const runAt = Date.now() - 3_600_000
      const leo1 = name === 'ui-leonids-events-leo1'
      const expiredMap = name === 'ui-map-event-expired'
      return {
        screen: 'missions',
        player: {
          ...POST_ONBOARDING_PLAYER,
          fireballSpotter: { readAt: 1, passedAt: 1 },
          orionidsEventStage: 3,
          ...(expiredMap ? { badges: { 'leonids-2026': { eventId: 'leonids-2026', tier: 'gold' as const, earnedAt: runAt } }, showerChains: { 'leonids-2026': { stage: 2, at: runAt } } } : {}),
          ...(leo1 ? {
            showerChains: { 'leonids-2026': { stage: 1, at: runAt } },
            showerFragments: { 'leonids-2026': { caught: 20, redeemed: 0 } },
            showerRunBaselines: { 'leonids-2026': 20 },
            radioMeteorClassifications: leonidRecordings(['leo-a'], runAt + 60_000),
          } : {}),
        },
        tutorial: false,
        doneSteps: TRAINING_DONE,
        missionId: null,
        targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null,
        popup: null,
      }
    }

    case 'loop-base':
      return {
        screen: 'hub',
        player: { ...POST_ONBOARDING_PLAYER, placed: [...STARTER_BASE_PLACED], placementPlots: { ...STARTER_BASE_PLOTS } },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null, popup: null,
      }

    case 'ui-free-mining-silo-full':
    case 'ui-free-mining':
      return {
        screen: 'mining',
        player: {
          ...POST_ONBOARDING_PLAYER,
          placed: [...POST_ONBOARDING_PLAYER.placed, 'surface-silo'],
          ...(name === 'ui-free-mining-silo-full' ? { stash: { iron: 24, cobalt: 10, nickel: 6 } } : {}),
          activeMission: { id: SELF_DIRECTED_MINING_MISSION_ID, label: 'Self-Directed Mining Run' },
          missionPhase: 'mining',
        },
        tutorial: false,
        doneSteps: TRAINING_DONE,
        missionId: SELF_DIRECTED_MINING_MISSION_ID,
        targetId: 'itokawa',
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null,
        popup: null,
      }

    case 'ui-focus-run':
      return {
        screen: 'mining',
        player: {
          ...POST_ONBOARDING_PLAYER,
          placed: [...POST_ONBOARDING_PLAYER.placed, 'surface-silo'],
          stash: { aluminium: 6 },
          resourceFocus: { label: 'Mineral Vault', minerals: { aluminium: 15, copper: 8 } },
          activeMission: { id: RESOURCE_FOCUS_MISSION_ID, label: 'Materials for Mineral Vault' },
          missionPhase: 'mining',
        },
        tutorial: false,
        doneSteps: TRAINING_DONE,
        missionId: RESOURCE_FOCUS_MISSION_ID,
        targetId: 'itokawa',
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null,
        popup: null,
      }

    case 'ui-surface-silo':
      return {
        screen: 'surface-silo',
        player: { ...POST_ONBOARDING_PLAYER, placed: ['launchpad', 'surface-silo'], stash: { iron: 18, aluminium: 9, silicon: 8, nickel: 6, carbon: 3, leonid_debris: 1 } },
        tutorial: false, doneSteps: TRAINING_DONE, missionId: null, targetId: null, lastCargo: null, popup: null,
      }

    case 'ui-mission-log':
      return {
        screen: 'mission-history',
        // SSL-751/781: modern entries alongside imported discoveries.
        player: { ...POST_ONBOARDING_PLAYER, legacyProgressImported: true,
          legacyDiscoveredBodies: { 'legacy-anomaly-42': { anomalyId: 42, rover: true }, 'legacy-anomaly-81': { anomalyId: 81, rover: false } }, completedMissions: [
          { id: FIRST_MISSION.id, title: FIRST_MISSION.title, targetId: 'eros', targetName: '433 Eros', clientName: 'Helios Propulsion Depot', completedAt: Date.UTC(2026, 9, 30), runId: 'log-fixture-1', kind: 'client' },
          { id: 'dcp-log-fixture', title: 'Palladium starter contract', targetId: 'bennu', targetName: '101955 Bennu', clientName: 'Helios-Propulsion-Depot', completedAt: Date.UTC(2026, 10, 1), runId: 'log-fixture-2', kind: 'client' },
        ] },
        tutorial: false,
        doneSteps: TRAINING_DONE,
        missionId: null,
        targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null,
        popup: null,
      }

    case 'ui-signal-dialogue': {
      const base = fixture('ui-sky-dialogue')!
      return { ...base, player: { ...base.player!, telescopeAim: { transit: { week: weekKey(Date.now()), sector: 'band' }, 'deep-space': { week: weekKey(Date.now()), sector: 'band' }, saturn: { week: weekKey(Date.now()), sector: 'band' } } } }
    }

    case 'ui-sky-dialogue': {
      const base = fixture('cp-late') as GameState
      return {
        ...base,
        screen: 'hub',
        player: {
          ...base.player,
          placed: ['launchpad', 'hangar', 'control-station'],
          placementPlots: { launchpad: 0, market: 1, hangar: 2, 'control-station': 3 },
          explorationUnlocked: true,
          transitSatelliteLaunchedAt: Date.now() - 86_400_000,
          transitSatelliteLevel: 1,
          telescopeAim: undefined,
        },
      }
    }

    case 'ui-mission-planner':
    case 'ui-mission-planner-survey':
    case 'ui-mission-planner-delivery': {
      const work = name.endsWith('delivery') ? 'deliver' as const : name.endsWith('survey') ? 'survey' as const : 'mine' as const
      const plan = { id: `self-plan-fixture-${work}`, work, targetId: work === 'deliver' ? 'mercury' : 'eros', mineral: work === 'deliver' ? 'iron' : 'nickel', amount: work === 'survey' ? 6 : 3, createdAt: Date.now() }
      const rocket = { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' }
      return {
        screen: 'missions', missionId: plan.id, targetId: plan.targetId, rocket,
        player: { ...POST_ONBOARDING_PLAYER, francs: 150_000_000, stash: { iron: 12, nickel: 6 }, placed: [...POST_ONBOARDING_PLAYER.placed, 'control-station'], missionPlans: { [plan.id]: plan },
          ...(work === 'mine' ? { probes: { eros: { launchedAt: Date.now() - 12 * 3_600_000, readings: Object.fromEntries(['0_0', '1_0'].map(id => [id, { at: Date.now(), marked: [], deposits: sectorDeposits(TARGETS.find(target => target.id === 'eros')!, id) }])) } } } : {}),
          ...(work === 'deliver' ? { pendingLaunch: true, selectedStagedRocketId: 'planner-fixture-rocket', stagedRockets: [{ id: 'planner-fixture-rocket', rocketId: ROCKET_IDS.explorer, rocket, location: 'launchpad' as const, source: 'company' as const, missionId: plan.id, targetId: plan.targetId }] } : {}) },
        tutorial: false, doneSteps: TRAINING_DONE, lastCargo: null, popup: null,
      }
    }
    case 'ui-rocket-workshop':
      return {
        screen: 'hangar',
        player: { ...POST_ONBOARDING_PLAYER, francs: 12_000_000, missionsDone: 2,
          researchPath: { week: '2026-11-16', path: 'explorer', claimedSteps: [2, 4, 5] },
          researchRocketParts: ['storage-silo-t2', 'fusion-thruster-t2', 'ringed-laser-t3'],
          dailyClientPool: { date: new Date().toISOString().slice(0, 10), missions: [WORKSHOP_MISSION], acceptedId: null, completedIds: [] },
          shipCustomizerParts: {} },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: WORKSHOP_MISSION.id, targetId: WORKSHOP_MISSION.targetId,
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null, popup: null,
      }
    case 'ui-workshop-chain': {
      const rocket = { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' }
      return {
        screen: 'hangar',
        player: {
          ...POST_ONBOARDING_PLAYER,
          francs: 30_000_000,
          missionsDone: 3,
          firstOutpostPlacedAt: 1, landedSites: { moon: { landedAt: 1, zone: 'prime' } },
          chartedBodies: { moon: { chartedAt: Date.now(), researchXpAwarded: 12 } },
          completedMissions: [{ id: 'flyby-moon', title: 'Moon flyby', targetId: 'moon', completedAt: Date.now() }, { id: 'orbiter-moon', title: 'Moon orbit insertion', targetId: 'moon', completedAt: Date.now() }],
          shipCustomizerParts: { engine: 'ion-thruster-t1', lander: 'lander-module-t1' },
          dailyClientPool: { date: new Date().toISOString().slice(0, 10), missions: [CHAIN_MISSION], acceptedId: CHAIN_MISSION.id, completedIds: [] },
          stagedRockets: [{ id: 'chain-explorer', rocketId: 'explorer', rocket, location: 'launchpad', source: 'company', missionId: CHAIN_MISSION.id, targetId: 'moon', payload: null, loadout: { engine: 'ion-thruster-t1', lander: 'lander-module-t1' }, stage: 'stack' }],
          selectedStagedRocketId: 'chain-explorer',
        },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: CHAIN_MISSION.id, targetId: 'moon', deliveryTargetId: null,
        rocket,
        lastCargo: null, popup: null,
      }
    }
    case 'ui-landing-ascend':
      return {
        screen: 'landing',
        player: { ...BASE_PLAYER, missionsDone: 0, activeMission: { id: FIRST_MISSION.id, label: `${FIRST_MISSION.title} → Eros` }, missionPhase: 'landing', landingStartedAt: Date.now() - 60_000, landingReturnStartedAt: Date.now() },
        tutorial: true, doneSteps: { 0: true, 1: true, 2: true, 3: true, 4: true },
        missionId: FIRST_MISSION.id, targetId: 'eros',
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null, popup: null,
      }

    // SSL-934: Planet Hunters standalone mission (classify, history, weekly counters).
    case 'ui-planet-hunters':
    case 'ui-planet-hunters-aim':
    case 'ui-planet-hunters-launch':
    case 'ui-planet-hunters-locked': {
      const now = Date.now()
      const day = 86_400_000
      const outposted = name !== 'ui-planet-hunters-locked'
      const launched = name === 'ui-planet-hunters' || name === 'ui-planet-hunters-aim'
      const weekStart = Date.parse(`${weekKey(now)}T00:00:00Z`)
      const acceptedAt = Math.max(weekStart + 60_000, now - 3_600_000)
      const answeredId = 'answered-subject-002'
      return {
        screen: 'tess-discovery',
        ...(launched ? { visualFixture: 'tess' as const } : {}),
        player: {
          ...POST_ONBOARDING_PLAYER,
          firstOutpostPlacedAt: outposted ? now - 20 * day : undefined,
          transitSatelliteLaunchedAt: launched ? now - day : null,
          deepSpaceTelescopeBuilt: launched,
          deepSpaceTelescopeLaunchedAt: launched ? now - day : null,
          telescopeAim: name === 'ui-planet-hunters' ? { transit: { week: weekKey(now), aim: { ra: 291, dec: 44 } } } : undefined,
          // Pleiades (3_7) and Orion (5_5) were scanned in earlier weeks, so the aiming
          // panel shows both scanned and unscanned sectors.
          skyMap: launched ? {
            '3_7': { week: weekKey(now - 7 * day), instrument: 'transit' },
            '5_5': { week: weekKey(now - 14 * day), instrument: 'transit' },
          } : undefined,
          tessClassifications: launched ? {
            'legacy-subject-001': { subjectId: 'legacy-subject-001', verdict: 'not_planet', ranges: [], submittedAt: now - 40 * day },
            [answeredId]: { subjectId: answeredId, verdict: 'planet', ranges: [{ x1: 0.7, x2: 0.82 }], submittedAt: acceptedAt },
          } : {},
          researchRecords: launched ? {
            [planetHuntersReceiptId(answeredId)]: {
              receiptId: planetHuntersReceiptId(answeredId), missionId: 'planet-hunters', missionVersion: 1, track: 'science',
              completedAt: acceptedAt, weekKey: weekKey(acceptedAt), status: 'accepted',
              title: 'Planet Hunters', subjectId: answeredId, verdict: 'planet', provenance: 'planet-hunters:tess', resolvedAt: acceptedAt + 4000,
            },
          } : {},
        },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }
    }

    case 'ui-landing':
      return {
        screen: 'landing',
        player: { ...BASE_PLAYER, missionsDone: 0, activeMission: { id: FIRST_MISSION.id, label: `${FIRST_MISSION.title} → Eros` }, missionPhase: 'landing', landingStartedAt: Date.now() },
        tutorial: true, doneSteps: { 0: true, 1: true, 2: true, 3: true, 4: true },
        missionId: FIRST_MISSION.id, targetId: 'eros',
        rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
        lastCargo: null, popup: null,
      }

    case 'ui-hangar-surveyor':
      return {
        screen: 'hangar',
        player: { ...POST_ONBOARDING_PLAYER, missionsDone: 6, francs: 1_000_000_000 },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: FIRST_MISSION.id, targetId: 'eros',
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'ui-rocket-buy':
      return {
        screen: 'rocket-buy',
        player: { ...POST_ONBOARDING_PLAYER, francs: 1_000_000_000 },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: FIRST_MISSION.id, targetId: 'eros',
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'cp-early':
      return {
        screen: 'hub',
        player: { ...POST_ONBOARDING_PLAYER, francs: 40_000_000, stash: { iron: 10 } },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'cp-mid':
      return {
        screen: 'hub',
        player: {
          ...POST_ONBOARDING_PLAYER,
          clientMissions: { 'helios-propulsion-depot': 10, 'arcturus-battery-systems': 10 },
          missionsDone: 8, francs: 120_000_000,
          placed: ['launchpad', 'transit-telescope', 'surface-silo'],
          placementPlots: { launchpad: 0, 'transit-telescope': 1, 'surface-silo': 2 },
                  stash: { iron: 40, nickel: 20, silicates: 15, copper: 8 },
        },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        lastCargo: null, popup: null,
      }

    case 'cp-late':
      return {
        screen: 'hub',
        player: {
          ...ASTEROID_DISCOVERY_PLAYER,
          missionsDone: 20, francs: 600_000_000,
          placed: ['launchpad', 'transit-telescope', 'deep-space-telescope', 'surface-silo'],
          placementPlots: { launchpad: 0, 'transit-telescope': 1, 'deep-space-telescope': 2, 'surface-silo': 3, market: 4 },
                  clientMissions: { 'helios-propulsion-depot': 14, 'arcturus-battery-systems': 12 },
          stash: { iron: 120, nickel: 60, silicates: 40, copper: 30, gold: 6 },
        },
        tutorial: false, doneSteps: TRAINING_DONE,
        missionId: null, targetId: null,
        rocket: { chassis: 'hull-mk3', propulsion: 'ion-a3', drill: 'plasma-t3' },
        lastCargo: null, popup: null,
      }

    default:
      return null
  }
}
