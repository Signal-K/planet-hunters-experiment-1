import type { AgencyCommunity } from './agency/community'
import { describe, expect, it } from 'vitest'
import { STATIC_CATALOG } from './catalog'
import { DEFAULT_STATE, mergeRemoteState, normalizeAndRepair } from './game-state'
import { buildRuntimeCatalog } from './runtimeCatalog'
import { plannerTargets, planQuote, missionFromPlan, missionForSavedPlan, outpostMissionPlan, loadPlannedCargo, deliveryCache, sanitizeMissionPlans, constructionPartsDelivered, isRoverSetupPlan, isLoadedRoverReadyForDispatch, roverDispatchVehicleLabel, type MissionPlan } from './mission-planner'
import { requiredEquipmentFor } from './launchpad/vehicle'
import { usesTakeOnSurface } from './mission-surface'
import { applyDeliveryArrived, applyDeliveryUnloadComplete } from './systems/DeliverySystem'
import { applyLandingTouchdown } from './systems/LandingSystem'
import { applyReturnArrived } from './systems/MiningSystem'
import { placeProbe, startProbeScan, sectorsMapped, nextSector, probeSectorGoal } from './probes/survey-probe'
const plan: MissionPlan = { id: 'self-plan-test', targetId: 'mercury', work: 'deliver', mineral: 'iron', amount: 3, createdAt: 100 }
const target = STATIC_CATALOG.targets.find(target => target.id === plan.targetId)!
// A surface plan needs the fitted lander, so this player has one on the bench.
const player = () => ({ ...structuredClone(DEFAULT_STATE.player), explorationUnlocked: true, missionsDone: 3, chartedBodies: { mercury: { chartedAt: 1, researchXpAwarded: 12 } }, placed: ['launchpad', 'control-station'], agencyUnlocks: ['data-hub' as const], stash: { iron: 12 }, shipCustomizerParts: { lander: 'lander-module-t1' }, completedMissions: [{ id: 'flyby-mercury', title: 'Mercury flyby', targetId: 'mercury', completedAt: 1, runId: 'flyby-mercury:1' }, { id: 'orbiter-mercury', title: 'Mercury orbital insertion', targetId: 'mercury', completedAt: 2, runId: 'orbiter-mercury:2' }] })

describe('self-planned missions', () => {
  it('offers dispatch only for the selected rover staged for a built outpost', () => {
    const plan: MissionPlan = { id: 'self-plan-moon-rover', targetId: 'moon', work: 'mine', mineral: 'iron', amount: 1, createdAt: 1, loadRover: true }
    const player = {
      ...structuredClone(DEFAULT_STATE.player),
      landedSites: { moon: { landedAt: 1, zone: 'prime' as const } },
      outposts: { 'solar:moon:prime': { targetId: 'moon', zone: 'prime' as const, builtAt: 1 } },
      selectedStagedRocketId: '["agency","self-plan-moon-rover","moon"]',
      stagedRockets: [{ id: '["agency","self-plan-moon-rover","moon"]', rocketId: 'explorer', rocket: { ...DEFAULT_STATE.rocket, drill: 'cargo-module-t1' }, location: 'launchpad' as const, source: 'company' as const, missionId: plan.id, targetId: 'moon', payload: { type: 'rover' as const, name: 'TakeOn surface rover', cargoCost: 0 } }],
    }
    expect(isRoverSetupPlan(plan, 'moon', player)).toBe(true)
    expect(isLoadedRoverReadyForDispatch(plan, 'moon', player)).toBe(true)
    expect(isRoverSetupPlan(plan, 'moon', { outposts: undefined })).toBe(false)
    expect(isRoverSetupPlan(plan, 'moon', { outposts: { 'solar:mars:east': { targetId: 'mars', zone: 'east' as const, builtAt: 1 } } })).toBe(false)
    expect(isRoverSetupPlan({ ...plan, loadRover: false }, 'moon', player)).toBe(false)
    expect(isLoadedRoverReadyForDispatch(plan, 'mars', player)).toBe(false)
    expect(isLoadedRoverReadyForDispatch(plan, 'moon', { ...player, stagedRockets: player.stagedRockets.map(vehicle => ({ ...vehicle, location: 'hangar' as const })) })).toBe(false)
    expect(isLoadedRoverReadyForDispatch(plan, 'moon', { ...player, stagedRockets: player.stagedRockets.map(vehicle => ({ ...vehicle, payload: null })) })).toBe(false)
    expect(isLoadedRoverReadyForDispatch(plan, 'moon', { ...player, stagedRockets: player.stagedRockets.map(vehicle => ({ ...vehicle, rocket: { ...vehicle.rocket, drill: 'hand-drill' as const } })) })).toBe(false)
    const label = roverDispatchVehicleLabel(player.stagedRockets[0])
    expect(label).toContain('TakeOn surface rover')
    expect(label).toContain('Explorer')
    expect(label).not.toContain('moon"]')
  })

  it('does not turn a saved mining choice into a quota or rocket requirement', () => {
    const mining = { ...plan, work: 'mine' as const, mineral: 'gold', amount: 999 }
    const mission = missionFromPlan(mining, target, STATIC_CATALOG.minerals)
    expect(mission.requires.minerals).toEqual({})
    expect(mission.requires.cargo_min).toBe(1)
    expect(mission.requires.drill_tier).toBe(1)
    expect(planQuote(mining, player(), STATIC_CATALOG).issues).toEqual([])
  })
  it('requires a close flyby and successful orbit insertion before surface plans', () => {
    const id = 'Mercury'
    const noFlyby = { ...player(), completedMissions: [] }
    for (const work of ['mine', 'deliver'] as const) {
      expect(planQuote({ ...plan, work }, noFlyby, STATIC_CATALOG).issues).toContain(`Fly by ${id} first.`)
    }
    const flybyOnly = { ...player(), completedMissions: player().completedMissions.slice(0, 1) }
    for (const work of ['mine', 'deliver'] as const) {
      expect(planQuote({ ...plan, work }, flybyOnly, STATIC_CATALOG).issues).toContain(`Deploy the orbital probe at ${id} first.`)
    }
    expect(planQuote({ ...plan, work: 'survey' }, noFlyby, STATIC_CATALOG).issues).not.toContain(`Fly by ${id} first.`)
    const mission = missionFromPlan(plan, target, STATIC_CATALOG.minerals)
    expect(loadPlannedCargo({ ...structuredClone(DEFAULT_STATE), screen: 'fab' as const, player: noFlyby }, mission)).toBeNull()
  })

  it('blocks unscanned mining and deliveries before cargo can be deducted', () => {
    const p = { ...player(), chartedBodies: {} }
    for (const work of ['mine', 'deliver'] as const) expect(planQuote({ ...plan, work }, p, STATIC_CATALOG).issues).toContain('Chart Mercury with the scanning satellite first.')
    const mission = missionFromPlan(plan, target, STATIC_CATALOG.minerals)
    const before = { ...structuredClone(DEFAULT_STATE), screen: 'fab' as const, player: p }
    expect(loadPlannedCargo(before, mission)).toBeNull()
    expect(p.stash.iron).toBe(12)
  })
  it('buys missing delivery ore from the marketplace at launch instead of blocking a zero-stash player', () => {
    const p = { ...player(), stash: {}, francs: 9_000_000 }
    const quote = planQuote(plan, p, STATIC_CATALOG)
    expect(quote.issues).toEqual([])
    expect(quote.marketplaceOrders).toMatchObject([{ mineral: 'iron', requested: 3, fromSilo: 0, missing: 3, fee: 150_000 }])
    expect(quote.marketplaceFee).toBe(150_000)
    const mission = missionFromPlan(plan, target, STATIC_CATALOG.minerals)
    const state = { ...structuredClone(DEFAULT_STATE), screen: 'fab' as const, missionId: plan.id, targetId: target.id, player: p }
    const loaded = loadPlannedCargo(state, mission)!
    expect(loaded.player.francs).toBe(8_850_000)
    expect(loaded.player.stash?.iron ?? 0).toBe(0)
    expect(loaded.lastCargo).toEqual({ iron: 3 })
    expect(loadPlannedCargo({ ...state, player: { ...p, francs: 0 } }, mission)).toBeNull()
    const partial = { ...p, stash: { iron: 1 } }
    const partialQuote = planQuote(plan, partial, STATIC_CATALOG)
    expect(partialQuote.marketplaceOrders).toMatchObject([{ fromSilo: 1, missing: 2, fee: 100_000 }])
    const partialLoaded = loadPlannedCargo({ ...state, player: partial }, mission)!
    expect(partialLoaded.player.francs).toBe(8_900_000)
    expect(partialLoaded.player.stash?.iron).toBe(0)
  })
  it('keeps confirmed worlds as historical science data without permitting physical flights', () => {
    const world = { ...target, id: 'exo-confirmed', type: 'exoplanet' as const, orbit: 1 }
    const unconfirmed = { ...world, id: 'exo-unconfirmed' }
    const far = { ...world, id: 'exo-far', orbit: 100 }
    const community: AgencyCommunity = { projects: {} as AgencyCommunity['projects'], surveys: {}, worlds: { [world.id]: world, [far.id]: far }, siteUnlocks: [] }
    const p = { ...player(), agencyCommunity: community }
    const catalog = { ...STATIC_CATALOG, targets: [...STATIC_CATALOG.targets, unconfirmed] }
    expect(plannerTargets(p, catalog, 'survey').filter(body => body.type === 'exoplanet')).toEqual([])
    expect(plannerTargets(p, catalog, 'mine').some(body => body.type === 'exoplanet')).toBe(false)
    const followUp: MissionPlan = { ...plan, targetId: world.id, work: 'survey', mineral: '', amount: 6 }
    const quote = planQuote(followUp, p, catalog)
    expect(quote.issues).toContain('Choose a reachable destination for this work.')
    expect(quote.mission).toBeNull()
    expect(loadPlannedCargo({ ...DEFAULT_STATE, screen: 'fab', player: p }, missionFromPlan(followUp, world, catalog.minerals))).toBeNull()
    expect(planQuote(followUp, { ...p, agencyUnlocks: [], placed: [] }, catalog).issues).toContain('Build the control station to launch a survey probe.')
    const deployed = placeProbe(p, world.id, 1000, 6)
    expect(placeProbe(deployed, world.id, 2000, 6)).toBe(deployed)
    expect(planQuote(followUp, deployed, catalog).issues).toContain('A probe already orbits this body.')
    const runtime = buildRuntimeCatalog({ catalog, explorationUnlocked: true, missionsDone: 3, player: { ...p, missionPlans: { [followUp.id]: followUp } } })
    expect(runtime.targets.some(body => body.id === world.id)).toBe(true)
    expect(runtime.missions.find(mission => mission.id === followUp.id)).toBeUndefined()
    const active = buildRuntimeCatalog({ catalog, explorationUnlocked: true, missionsDone: 3, missionId: followUp.id, targetId: world.id, player: { ...p, missionPlans: { [followUp.id]: followUp } } })
    expect(active.missions.find(mission => mission.id === followUp.id)?.payload?.instrumentId).toBe('survey-probe')
    expect(normalizeAndRepair({ ...DEFAULT_STATE, player: { ...p, missionPlans: { [followUp.id]: followUp } } }).player.missionPlans?.[followUp.id]).toEqual(followUp)
    expect(missionForSavedPlan(followUp, { ...catalog, targets: [...catalog.targets, world] })?.payload?.instrumentId).toBe('survey-probe')
    expect(missionForSavedPlan({ ...followUp, work: 'mine' }, catalog)).toBeNull()
    expect(runtime.missions.some(mission => mission.id === `exo-survey-${world.id}`)).toBe(false)
    expect(p.probes?.[world.id]).toBeUndefined()
    expect(p.francs).toBe(player().francs)
  })

  it('resumes a chosen delivery site through descent and settles its cargo once', () => {
    const sitePlan = { ...plan, zone: 'east' as const }
    const mission = missionFromPlan(sitePlan, target, STATIC_CATALOG.minerals)
    const state = { ...structuredClone(DEFAULT_STATE), screen: 'fab' as const, missionId: plan.id, targetId: target.id, player: player() }
    const loaded = loadPlannedCargo(state, mission)!
    const flying = { ...loaded, screen: 'flight' as const, player: { ...loaded.player, activeMission: { id: plan.id, label: 'Delivery', mission, target }, missionRunId: 'site-run' } }
    const descending = applyDeliveryArrived(flying, 2000)
    expect(descending.screen).toBe('landing')
    expect(descending.player.activeMission?.mission?.customPlan?.zone).toBe('east')
    const restored = normalizeAndRepair(JSON.parse(JSON.stringify(descending)))
    expect(restored.player.activeMission?.mission?.customPlan?.zone).toBe('east')
    const unloading = applyLandingTouchdown(restored)
    expect(unloading.screen).toBe('delivery')
    expect(unloading.lastCargo).toEqual({ iron: 3 })
    const returning = applyDeliveryUnloadComplete(unloading, 4000, 3000)
    expect(deliveryCache(returning.player, target.id)).toEqual({ iron: 3 })
    expect(applyDeliveryUnloadComplete(returning, 4000, 3000)).toBe(returning)
    expect(returning.player.stash?.iron).toBe(9)
  })
  it('binds construction deliveries and their completion to the landed site', () => {
    const sitePlan = { ...plan, zone: 'east' as const, mineral: 'aluminium', amount: 4 }
    const landed = { ...player(), landedSites: { mercury: { landedAt: 1, zone: 'prime' as const } } }
    expect(planQuote(sitePlan, landed, STATIC_CATALOG).issues).toContain('Choose the same site where the lander touched down.')
    const receipts = {
      first: { targetId: 'mercury', zone: 'east' as const, cargo: { aluminium: 4 }, at: 1 },
      second: { targetId: 'mercury', zone: 'east' as const, cargo: { silicon: 4, nickel: 2 }, at: 2 },
      wrongSite: { targetId: 'mars', zone: 'east' as const, cargo: { silicon: 20, nickel: 20 }, at: 3 },
    }
    expect(constructionPartsDelivered({ deliveryReceipts: receipts }, 'mercury', 'east')).toBe(true)
    expect(constructionPartsDelivered({ deliveryReceipts: receipts }, 'mercury', 'west')).toBe(false)
  })
  it('does not promise a full outpost kit when the site rover already holds construction stock', () => {
    const landed = {
      ...player(), stash: { aluminium: 4, silicon: 4, nickel: 2 },
      landedSites: { mercury: { landedAt: 1, zone: 'prime' as const } },
      deliveryReceipts: { partial: { targetId: 'mercury', zone: 'prime' as const, cargo: { aluminium: 2 }, at: 1 } },
    }
    const kitPlan: MissionPlan = { id: 'self-plan-kit', targetId: 'mercury', work: 'deliver', mineral: 'aluminium', amount: 4, createdAt: 1, zone: 'prime', outpostKit: true }
    const blocked = planQuote(kitPlan, landed, STATIC_CATALOG)
    expect(blocked.issues).toContain('This site already holds 2 construction units. The full kit needs 10 free hold slots; ship only the remaining parts instead.')
    const empty = planQuote(kitPlan, { ...landed, deliveryReceipts: {} }, STATIC_CATALOG)
    expect(empty.issues).toEqual([])
    expect(planQuote(kitPlan, { ...landed, deliveryReceipts: { all: { targetId: 'mercury', zone: 'prime' as const, cargo: { aluminium: 4, silicon: 4, nickel: 2 }, at: 1 } } }, STATIC_CATALOG).issues)
      .toContain('The prime site already has all the parts it needs for construction.')
  })
  it('requires a construction-site delivery to carry the full remaining load of one material', () => {
    const landed = { ...player(), stash: { aluminium: 4, silicon: 4, nickel: 2 }, landedSites: { mercury: { landedAt: 1, zone: 'prime' as const } } }
    const site = (mineral: string, amount: number): MissionPlan => ({ id: `self-plan-site-${mineral}`, targetId: 'mercury', work: 'deliver', mineral, amount, createdAt: 1, zone: 'prime' })
    expect(planQuote(site('aluminium', 4), landed, STATIC_CATALOG).issues).toEqual([])
    expect(planQuote(site('aluminium', 2), landed, STATIC_CATALOG).issues).toContain('This site needs 4 Aluminium for construction. Load all 4 in one shipment.')
    const partial = { ...landed, deliveryReceipts: { first: { targetId: 'mercury', zone: 'prime' as const, cargo: { aluminium: 2 }, at: 1 } } }
    expect(planQuote(site('aluminium', 2), partial, STATIC_CATALOG).issues).toEqual([])
    expect(planQuote(site('aluminium', 4), partial, STATIC_CATALOG).issues).toContain('This site needs 2 Aluminium for construction. Load all 2 in one shipment.')
    const complete = { ...landed, deliveryReceipts: { first: { targetId: 'mercury', zone: 'prime' as const, cargo: { aluminium: 4 }, at: 1 } } }
    expect(planQuote(site('aluminium', 4), complete, STATIC_CATALOG).issues).toContain('The prime site already has all the Aluminium it needs for construction.')
  })
  it('offers reachable bodies and honest work-specific requirements and returns', () => {
    const p = player()
    const far = { ...target, id: 'too-far', orbit: 100 }
    const catalog = { ...STATIC_CATALOG, targets: [...STATIC_CATALOG.targets, far] }
    expect(plannerTargets(p, catalog, 'mine').some(target => ['jupiter', 'venus', 'too-far'].includes(target.id))).toBe(false)
    expect(plannerTargets(p, catalog, 'survey').some(target => ['jupiter', 'uranus', 'eros'].includes(target.id))).toBe(false)
    expect(plannerTargets(p, catalog, 'survey').some(target => target.id === 'mercury')).toBe(true)
    const delivery = planQuote(plan, p, catalog)
    expect(delivery.issues).toEqual([])
    expect(delivery.mission?.requires).toMatchObject({ cargo_min: 3, drill_tier: 1, max_orbit: 1 })
    expect(delivery.outboundMs).toBe(10_500)
    const overSilo = planQuote({ ...plan, amount: 4 }, { ...p, stash: { iron: 2 } }, catalog)
    expect(overSilo.issues).toEqual([])
    expect(overSilo.marketplaceOrders).toMatchObject([{ mineral: plan.mineral, requested: 4, fromSilo: 2, missing: 2 }])
    expect(overSilo.marketplaceFee).toBeGreaterThan(0)
    const broke = planQuote({ ...plan, amount: 4 }, { ...p, stash: { iron: 2 }, francs: 0 }, catalog)
    expect(broke.issues.join(' ')).toMatch(/Marketplace order costs/)
    expect(planQuote({ ...plan, work: 'survey', amount: 25 }, p, catalog).issues).toContain('Choose 1–24 sectors.')
  })
  it('keeps advanced mining and delivery inside release area even with a Surveyor', () => {
    const p = { ...player(), missionsDone: 9, agencyLevels: { launch: 3 }, completedMissions: [] }
    const ids = plannerTargets(p, STATIC_CATALOG, 'mine').map(target => target.id)
    expect(ids).not.toContain('psyche')
    expect(ids).not.toContain('europa')
    expect(ids).not.toContain('titan')
    expect(ids).not.toContain('jupiter')
    expect(ids).not.toContain('earth-orbit-planet-scan-satellite')
    // Physical surveys stay on inner worlds.
    const surveyIds = plannerTargets(p, STATIC_CATALOG, 'survey').map(target => target.id)
    expect(surveyIds).toContain('mercury')
    expect(surveyIds).not.toContain('eros')
  })
  it('restores a saved plan and generates the same normal-launch mission after a stale merge', () => {
    const state = { ...structuredClone(DEFAULT_STATE), screen: 'fab' as const, missionId: plan.id, targetId: plan.targetId, player: { ...player(), missionPlans: { [plan.id]: plan } } }
    const restored = normalizeAndRepair(JSON.parse(JSON.stringify(state)))
    expect(restored.screen).toBe('fab')
    const merged = mergeRemoteState(restored, DEFAULT_STATE)
    expect(merged.player.missionPlans?.[plan.id]).toEqual(plan)
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, missionId: plan.id, targetId: plan.targetId, player: merged.player })
    expect(catalog.missions.find(mission => mission.id === plan.id)?.customPlan).toEqual(plan)
    expect(sanitizeMissionPlans({ bad: { ...plan, amount: -1 } })).toEqual({})
  })
  it('preserves a valid zone through save restoration and mission generation', () => {
    const zoned = { ...plan, zone: 'east' as const }
    const state = { ...structuredClone(DEFAULT_STATE), screen: 'fab' as const, missionId: zoned.id, targetId: zoned.targetId, player: { ...player(), missionPlans: { [zoned.id]: zoned } } }
    const restored = normalizeAndRepair(JSON.parse(JSON.stringify(state)))
    const catalog = buildRuntimeCatalog({ catalog: STATIC_CATALOG, explorationUnlocked: true, missionsDone: 3, missionId: zoned.id, targetId: zoned.targetId, player: restored.player })
    expect(catalog.missions.find(mission => mission.id === zoned.id)?.customPlan?.zone).toBe('east')
    expect(sanitizeMissionPlans({ [zoned.id]: { ...zoned, zone: 'unknown' } })[zoned.id]).toEqual(plan)
  })
  it('accepts selected sites for mining but not orbital surveys', () => {
    const site = { ...plan, zone: 'east' as const }
    expect(planQuote({ ...site, work: 'mine' }, player(), STATIC_CATALOG).issues).toEqual([])
    expect(planQuote({ ...site, work: 'survey' }, player(), STATIC_CATALOG).issues).toContain('This landing site is only available for supported surface destinations.')
    expect(missionFromPlan({ ...site, work: 'mine' }, target, STATIC_CATALOG.minerals).customPlan?.zone).toBe('east')
    expect(missionFromPlan({ ...site, work: 'mine' }, target, STATIC_CATALOG.minerals).payload).toBeUndefined()
    expect(missionFromPlan({ ...site, work: 'mine', loadRover: true }, target, STATIC_CATALOG.minerals).payload).toEqual({ type: 'rover', name: 'TakeOn surface rover', cargoCost: 0 })
  })
  it('routes the Mission Board outpost plan through a rover landing and TakeOn site', () => {
    const body = STATIC_CATALOG.targets.find(item => item.id === 'mercury')!
    const outpost = outpostMissionPlan(body)!
    expect(outpost).toMatchObject({ targetId: 'mercury', work: 'mine', zone: 'prime' })
    expect(planQuote(outpost, player(), STATIC_CATALOG).issues).toEqual([])
    expect(missionFromPlan(outpost, body, STATIC_CATALOG.minerals).payload).toBeUndefined()
    const mission = missionFromPlan({ ...outpost, loadRover: true }, body, STATIC_CATALOG.minerals)
    expect(mission.payload?.type).toBe('rover')
    expect(requiredEquipmentFor(mission)).toContain('lander')
    expect(usesTakeOnSurface(mission)).toBe(true)
    expect(outpostMissionPlan(STATIC_CATALOG.targets.find(item => item.id === 'jupiter')!)).toBeNull()
    expect(outpostMissionPlan(STATIC_CATALOG.targets.find(item => item.id === 'venus')!)).toBeNull()
  })
  it('keeps the actual zoned rover mission on its landed TakeOn route after touchdown', () => {
    const body = STATIC_CATALOG.targets.find(item => item.id === 'mercury')!
    const outpost = outpostMissionPlan(body)!
    const mission = missionFromPlan({ ...outpost, loadRover: true }, body, STATIC_CATALOG.minerals)
    const arriving = { ...structuredClone(DEFAULT_STATE), screen: 'landing' as const, missionId: mission.id, targetId: body.id, player: { ...player(), landingStartedAt: 1000, activeMission: { id: mission.id, label: mission.title, mission, target: body } } }
    const landed = applyLandingTouchdown(arriving)
    expect(landed.screen).toBe('mining')
    expect(landed.player.hasLanded).toBe(true)
    expect(usesTakeOnSurface(landed.player.activeMission!.mission!)).toBe(true)
  })
  it('retains a legacy gas-giant surface plan while flagging it for replanning', () => {
    const legacy = { ...plan, targetId: 'jupiter', work: 'mine' as const }
    const state = { ...structuredClone(DEFAULT_STATE), screen: 'fab' as const, missionId: legacy.id, targetId: legacy.targetId, player: { ...player(), missionPlans: { [legacy.id]: legacy } } }
    const restored = normalizeAndRepair(JSON.parse(JSON.stringify(state)))
    expect(restored.player.missionPlans?.[legacy.id]).toEqual(legacy)
    expect(planQuote(legacy, restored.player, STATIC_CATALOG).issues).toContain('Choose a reachable destination for this work.')
  })
  it('loads Earth cargo at launch, unloads exactly once, and never puts delivered cargo back on Earth', () => {
    const mission = missionFromPlan(plan, target, STATIC_CATALOG.minerals)
    const state = { ...structuredClone(DEFAULT_STATE), screen: 'fab' as const, missionId: plan.id, targetId: target.id, player: player() }
    const loaded = loadPlannedCargo(state, mission)!
    expect(state.player.stash.iron).toBe(12)
    expect(loaded.player.stash?.iron).toBe(9)
    expect(loaded.lastCargo).toEqual({ iron: 3 })
    const flying = { ...loaded, screen: 'flight' as const, player: { ...loaded.player, activeMission: { id: plan.id, label: 'Delivery', mission, target }, missionStartedAt: 1000 } }
    expect(loadPlannedCargo(flying, mission)).toBeNull()
    const unloading = applyDeliveryArrived(flying, 2000)
    const returning = applyDeliveryUnloadComplete(unloading, 4000, 3000)
    expect(deliveryCache(returning.player, target.id)).toEqual({ iron: 3 })
    expect(applyDeliveryUnloadComplete(returning, 4000, 3000)).toBe(returning)
    const home = applyReturnArrived(returning)
    expect(home.player.stash?.iron).toBe(9)
    expect(home.deliveredCargo).toEqual({ iron: 3 })
    // Even an empty returning ship visits the pad before its debrief.
    expect(home.player.homeDeliveryPending).toBe(true)
    const merged = mergeRemoteState(home, DEFAULT_STATE)
    expect(deliveryCache(merged.player, target.id)).toEqual({ iron: 3 })
    const shortStash = loadPlannedCargo({ ...state, player: { ...state.player, stash: { iron: 2 } } }, mission)
    expect(shortStash?.player.stash?.iron).toBe(0)
    expect(shortStash?.player.francs).toBe(9_000_000 - 50_000)
  })
  it('loads a plan from review only when a real selected vehicle is already on the pad', () => {
    const mission = missionFromPlan(plan, target, STATIC_CATALOG.minerals)
    const state = { ...structuredClone(DEFAULT_STATE), screen: 'rocket-buy' as const, missionId: plan.id, targetId: target.id, player: player() }
    expect(loadPlannedCargo(state, mission)).toBeNull()
    const vehicle = { id: 'owned-pad', rocketId: 'explorer', rocket: state.rocket, location: 'launchpad' as const, source: 'company' as const, missionId: plan.id, targetId: target.id }
    const ready = { ...state, player: { ...state.player, stagedRockets: [vehicle], selectedStagedRocketId: vehicle.id } }
    expect(loadPlannedCargo(ready, mission)?.player.stash?.iron).toBe(9)
    expect(loadPlannedCargo({ ...ready, player: { ...ready.player, stagedRockets: [{ ...vehicle, location: 'hangar' }] } }, mission)).toBeNull()
  })
  it('limits a planned survey to its chosen coverage and keeps ordinary probes mapping all 24 sectors', () => {
    const at = 1000
    const limited = startProbeScan(placeProbe(player(), target.id, at, 6), target.id, at)
    const record = limited.probes![target.id]
    expect(probeSectorGoal(record)).toBe(6)
    expect(sectorsMapped(record, at + 48 * 3_600_000)).toHaveLength(6)
    expect(nextSector(record, at + 48 * 3_600_000)).toBeNull()
    const ordinary = startProbeScan(placeProbe(player(), target.id, at), target.id, at)
    expect(sectorsMapped(ordinary.probes![target.id], at + 48 * 3_600_000)).toHaveLength(24)
    const survey = { ...plan, work: 'survey' as const, amount: 6 }
    expect(planQuote(survey, limited, STATIC_CATALOG).issues).toContain('A probe already orbits this body.')
  })
})
