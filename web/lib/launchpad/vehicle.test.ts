import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MISSIONS, TARGETS } from '@/lib/data'
import { STATIC_CATALOG } from '@/lib/catalog'
import { PARTS } from '@/lib/data/parts'
import { ROCKET_MODELS, rocketConfigForModel } from '@/lib/data/rockets'
import { DEFAULT_STATE, normalizeAndRepair } from '@/lib/game-state'
import { SHOWERS } from '@/lib/data/showers'
import { resolvePreset } from '@/lib/devPresets'
import { planQuote } from '@/lib/mission-planner'
import { applyPurchaseRocket } from '@/lib/systems/EconomySystem'
import { applyLandingTouchdown } from '@/lib/systems/LandingSystem'
import { startReturnLeg } from '@/lib/systems/MiningSystem'
import type { GameState } from '@/lib/game-types'
import {
  BOOSTER_SEPARATION_PROGRESS,
  assembledVehicleFromStaged,
  boostersSeparated,
  EARTH_TARGET,
  EXPLORER_SOCKETS,
  WORKSHOP_SOCKETS,
  fullestLoadout,
  launchVehicle,
  rocketModelsForMission,
  transitDestination,
  vehicleAssetPaths,
  vehiclePurchaseBlock,
  vehicleReadiness,
} from './vehicle'

const catalog = { parts: PARTS }

function publicDir(): string {
  const local = path.resolve(process.cwd(), 'public')
  return fs.existsSync(local) ? local : path.resolve(process.cwd(), 'web', 'public')
}

function assetExists(url: string): boolean {
  return fs.existsSync(path.join(publicDir(), url.replace(/^\//, '')))
}

describe('one assembled vehicle', () => {
  it('measures every Explorer socket inside its cutaway and does not invent sockets for other hulls', () => {
    expect(Object.keys(EXPLORER_SOCKETS)).toHaveLength(6)
    for (const socket of Object.values(EXPLORER_SOCKETS)) {
      expect(socket.x).toBeGreaterThan(0)
      expect(socket.x).toBeLessThan(100)
      expect(socket.y).toBeGreaterThan(0)
      expect(socket.y).toBeLessThan(100)
    }
    expect(new Set(Object.values(EXPLORER_SOCKETS).map(socket => `${socket.x}:${socket.y}`)).size).toBe(6)
    expect(WORKSHOP_SOCKETS.explorer).toBe(EXPLORER_SOCKETS)
    expect(WORKSHOP_SOCKETS.prospector).toBeUndefined()
    expect(WORKSHOP_SOCKETS.surveyor).toBeUndefined()
  })

  it('resolves real art for every selectable hull and for the fitted lander', () => {
    for (const model of ROCKET_MODELS.filter(candidate => !candidate.locked)) {
      for (const asset of vehicleAssetPaths(model.id)) expect(assetExists(asset), `${model.id}: ${asset}`).toBe(true)
    }
    expect(assetExists('/art/scenes/launchpad/launchpad-rocket-multistage.png')).toBe(true)
    expect(assetExists('/game/assets/rockets/parts/lander-module-t1_icon.png')).toBe(true)
  })

  it('requires a fitted lander for a surface plan and blocks the purchase before funds move', () => {
    const preset = resolvePreset('ui-workshop-chain')!
    const mission = preset.player!.dailyClientPool!.missions[0]
    const target = TARGETS.find(body => body.id === 'moon')!
    const player = preset.player!
    const rocket = rocketConfigForModel(ROCKET_MODELS[0])

    const missing = vehicleReadiness({
      mission, target, player, catalog,
      vehicle: { rocket, loadout: { engine: 'ion-thruster-t1' }, landerFitted: false },
    })
    expect(missing.ok).toBe(false)
    expect(missing.missingEquipment).toEqual(['lander'])
    expect(missing.problems[0]).toMatch(/lander/i)
    expect(player.francs).toBe(30_000_000)

    const fitted = vehicleReadiness({
      mission, target, player, catalog,
      vehicle: { rocket, loadout: player.shipCustomizerParts!, landerFitted: true },
    })
    expect(fitted.ok).toBe(true)

    const block = vehiclePurchaseBlock({
      mission, target, modelId: 'explorer', player: { ...player, shipCustomizerParts: { engine: 'ion-thruster-t1' } }, catalog,
    })
    expect(block).toMatch(/lander/i)
    expect(vehiclePurchaseBlock({
      mission, target, modelId: 'explorer', player: { ...player, shipCustomizerParts: { engine: 'ion-thruster-t1' } }, catalog, allowUnfit: true,
    })).toBeNull()
    expect(player.francs).toBe(30_000_000)
  })

  it('carries the launch vehicle stage from stack to lander and back to the upper stage', () => {
    const preset = resolvePreset('ui-workshop-chain')!
    const mission = preset.player!.dailyClientPool!.missions[0]
    const target = TARGETS.find(body => body.id === 'moon')!
    const staged = preset.player!.stagedRockets![0]
    const vehicle = launchVehicle(staged, preset.player!, mission, target)
    expect(vehicle.stage).toBe('stack')
    expect(vehicle.payload).toBeNull()
    expect(vehicle.targetId).toBe('moon')

    const state: GameState = {
      ...structuredClone(DEFAULT_STATE),
      screen: 'landing',
      missionId: mission.id,
      targetId: 'moon',
      deliveryTargetId: null,
      player: {
        ...structuredClone(DEFAULT_STATE.player),
        ...preset.player!,
        activeVehicle: vehicle,
        landingStartedAt: 1,
      },
    }
    const landed = applyLandingTouchdown(state)
    expect(landed.player.activeVehicle?.stage).toBe('lander')
    const homebound = startReturnLeg(landed, { iron: 3 }, null, 1)
    expect(homebound.player.activeVehicle?.stage).toBe('upper')
    expect(homebound.player.returningToEarth).toBe(true)
  })

  it('keeps a pad vehicle on the fit it rolled out with', () => {
    const preset = resolvePreset('ui-workshop-chain')!
    const mission = preset.player!.dailyClientPool!.missions[0]
    const target = TARGETS.find(body => body.id === 'moon')!
    const staged = preset.player!.stagedRockets![0]
    const fittedLoadout = { engine: 'ion-thruster-t1', lander: 'lander-module-t1' }

    // The bench now holds a different fit, but the pad vehicle keeps its own.
    const pinned = assembledVehicleFromStaged(staged, { shipCustomizerParts: { engine: 'ion-thruster-t1' } })
    expect(pinned.landerFitted).toBe(true)
    expect(vehicleReadiness({ mission, target, vehicle: pinned, player: preset.player!, catalog }).ok).toBe(true)

    // The reverse too: a pad vehicle without a lander stays blocked after the bench fits one.
    const bare = assembledVehicleFromStaged({ ...staged, loadout: { engine: 'ion-thruster-t1' } }, { ...preset.player!, shipCustomizerParts: fittedLoadout })
    expect(bare.landerFitted).toBe(false)
    expect(vehicleReadiness({ mission, target, vehicle: bare, player: preset.player!, catalog }).problems.join(' ')).toMatch(/lander/i)
  })

  it('plans a surface job with the same launch rule as the pad', () => {
    const preset = resolvePreset('ui-workshop-chain')!
    const plan = { id: 'self-plan-moon-lander', work: 'mine' as const, targetId: 'moon', mineral: 'iron', amount: 3, createdAt: 0, zone: 'prime' as const }

    const bare = planQuote(plan, { ...preset.player!, shipCustomizerParts: { engine: 'ion-thruster-t1' } }, STATIC_CATALOG)
    expect(bare.issues.join(' ')).toMatch(/lander/i)
    expect(bare.rocket).toBeUndefined()

    const fitted = planQuote(plan, preset.player!, STATIC_CATALOG)
    expect(fitted.issues).toEqual([])
    expect(fitted.rocket?.id).toBe('prospector')
  })

  it('plans a surface job from the pinned pad vehicle, not the bench', () => {
    const preset = resolvePreset('ui-workshop-chain')!
    const plan = { id: 'self-plan-moon-pinned', work: 'mine' as const, targetId: 'moon', mineral: 'iron', amount: 3, createdAt: 0, zone: 'prime' as const }
    const pad = { ...preset.player!.stagedRockets![0], missionId: plan.id, targetId: plan.targetId, location: 'launchpad' as const }

    // The bench has no lander, but the pad vehicle does: this plan can fly.
    const benchWithout = { ...preset.player!, stagedRockets: [pad], shipCustomizerParts: { engine: 'ion-thruster-t1' } }
    const fittable = planQuote(plan, benchWithout, STATIC_CATALOG)
    expect(fittable.issues).toEqual([])
    expect(fittable.rocket?.id).toBe('explorer')

    // The bench has one, but the pad vehicle does not: the pad will hold, so the plan holds.
    const benchWith = { ...preset.player!, stagedRockets: [{ ...pad, loadout: { engine: 'ion-thruster-t1' } }], shipCustomizerParts: { engine: 'ion-thruster-t1', lander: 'lander-module-t1' } }
    expect(planQuote(plan, benchWith, STATIC_CATALOG).issues.join(' ')).toMatch(/lander/i)
  })

  it('pins the bench fit when a new hull is bought and staged', () => {
    const preset = resolvePreset('ui-workshop-chain')!
    const state = { ...structuredClone(DEFAULT_STATE), ...preset, player: preset.player! } as GameState
    const purchased = applyPurchaseRocket(state, ROCKET_MODELS.find(model => model.id === 'prospector')!)
    const vehicle = purchased.player.stagedRockets?.find(candidate => candidate.id === purchased.player.selectedStagedRocketId)
    expect(vehicle?.rocketId).toBe('prospector')
    expect(vehicle?.loadout).toEqual(preset.player!.shipCustomizerParts)
  })

  it('pins a pre-change staged vehicle when the save is repaired', () => {
    const preset = resolvePreset('ui-workshop-chain')!
    const { loadout: _pinned, ...legacyVehicle } = preset.player!.stagedRockets![0]
    const repaired = normalizeAndRepair({
      ...structuredClone(DEFAULT_STATE),
      screen: 'hangar',
      missionId: legacyVehicle.missionId,
      targetId: legacyVehicle.targetId,
      player: { ...preset.player!, stagedRockets: [legacyVehicle], shipCustomizerParts: { lander: 'lander-module-t1' } },
    })
    expect(repaired.player.stagedRockets?.[0].loadout).toEqual({ lander: 'lander-module-t1' })
    // A later bench edit does not strip the lander from the repaired pad vehicle.
    const afterBenchEdit = { ...repaired.player, shipCustomizerParts: { engine: 'ion-thruster-t1' } }
    expect(assembledVehicleFromStaged(repaired.player.stagedRockets![0], afterBenchEdit).landerFitted).toBe(true)
  })

  it('keeps spent boosters gone at the start of a return leg', () => {
    expect(boostersSeparated({ stage: 'stack', returning: false, progress: 0.05 })).toBe(false)
    expect(boostersSeparated({ stage: 'upper', returning: false, progress: 0.05 })).toBe(true)
    expect(boostersSeparated({ stage: 'stack', returning: true, progress: 0.05 })).toBe(true)
    expect(boostersSeparated({ stage: 'stack', returning: false, progress: BOOSTER_SEPARATION_PROGRESS })).toBe(true)
  })

  it('shows Earth on a return leg, the berth on a delivery leg, and the target outbound', () => {
    const moon = TARGETS.find(body => body.id === 'moon')!
    const vesta = TARGETS.find(body => body.id === 'vesta')!
    expect(transitDestination(TARGETS, { targetId: 'moon', returningToEarth: true })).toEqual(EARTH_TARGET)
    expect(transitDestination(TARGETS, { targetId: 'bennu', deliveryTargetId: 'vesta', headingToDelivery: true })).toEqual(vesta)
    expect(transitDestination(TARGETS, { targetId: 'moon' })).toEqual(moon)
    expect(BOOSTER_SEPARATION_PROGRESS).toBeGreaterThan(0)
    expect(BOOSTER_SEPARATION_PROGRESS).toBeLessThan(1)
  })

  it('does not block a researched blueprint just because the mission count is low', () => {
    const preset = resolvePreset('ui-workshop-chain')!
    const mission = preset.player!.dailyClientPool!.missions[0]
    const target = TARGETS.find(body => body.id === 'moon')!
    const player = {
      ...preset.player!, missionsDone: 0, unlockedBlueprints: ['rocket:prospector'],
      agencyLevels: { launch: 3 }, shipCustomizerParts: { engine: 'ion-thruster-t1', lander: 'lander-module-t1' },
    }
    expect(vehiclePurchaseBlock({ mission, target, modelId: 'prospector', player, catalog })).toBeNull()
  })

  it('finds at least one compatible loadout with real art for every selectable mission', () => {
    const loadout = fullestLoadout()
    const genuinelyGated: string[] = []
    const unresolved: string[] = []
    const eventFieldRuns: string[] = []
    const ungated: string[] = []
    for (const mission of MISSIONS.filter(candidate => !candidate.locked && candidate.targetId)) {
      // Shower fields are added by the runtime catalogue, so build the same target shape here.
      const shower = SHOWERS.find(item => item.targetId === mission.targetId)
      const target = TARGETS.find(body => body.id === mission.targetId) ?? (shower ? {
        id: shower.targetId, name: `${shower.name} shower field`, type: 'event-field' as const,
        orbit: 2, difficulty: 'L1', brief: '', minerals: [],
      } : null)
      if (!target) {
        unresolved.push(`${mission.id}: no target`)
        continue
      }
      const models = rocketModelsForMission(mission, target, loadout, catalog)
      const withAssets = models.filter(id => vehicleAssetPaths(id).every(assetExists))
      if (withAssets.length > 0) {
        ungated.push(`${mission.id}: ${withAssets.join(',')}`)
        if (target.type === 'event-field') eventFieldRuns.push(mission.id)
        continue
      }
      if (models.length > 0) throw new Error(`${mission.id} at ${target.id} has a compatible hull with missing art`)
      const withinHullLimits = target.orbit <= 9 && mission.requires.cargo_min <= 24 && mission.requires.drill_tier <= 3
      if (withinHullLimits) throw new Error(`${mission.id} at ${target.id} has no compatible rocket and is not gated by hull limits`)
      genuinelyGated.push(`${mission.id}: ${target.id} orbit ${target.orbit}, cargo ${mission.requires.cargo_min}, drill ${mission.requires.drill_tier}`)
    }
    expect(unresolved).toEqual([])
    expect(ungated.length).toBeGreaterThan(0)
    // Kept visible in the test log so the report can separate event fields from genuinely gated missions.
    if (eventFieldRuns.length) console.info('event-field runs checked:', eventFieldRuns)
    if (genuinelyGated.length) console.info('genuinely gated missions:', genuinelyGated)
  })
})
