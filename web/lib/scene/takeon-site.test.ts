import { describe, expect, it } from 'vitest'
import {
  EARTH_BASE_SEED,
  EARTH_BASE_SITE_ID,
  PAD_OBJECT_ID,
  PAD_SEAT,
  PART_RACK_X,
  ROOM_OBJECT_ID,
  createEarthBaseSite,
  launchSiteVehicle,
  partObjectId,
  resetSessionEarthBaseSiteForTests,
  rocketObjectId,
  sessionEarthBaseSite,
  sessionEarthBaseSiteCreates,
  setSiteFitted,
  setSiteRocket,
  siteFacilities,
  siteFittedSlots,
  siteRocket,
  syncSiteLoadout,
  syncSiteVehicle,
  type TakeOnSiteData,
} from './takeon-site'
import { asLoadout, BUILDER_SLOTS, installSlot } from '@/lib/launchpad/rocketBuilder'
import { DEFAULT_STATE } from '@/lib/game-state'
import { ROCKET_MODELS } from '@/lib/data'
import type { Player } from '@/lib/game-types'

describe('Earth base site', () => {
  it('builds one room, pad, rocket and part rack objects from the loadout', () => {
    const loadout = asLoadout({
      engine: 'ion-thruster-t1',
      payload: 'cargo-payload-t1',
      booster: 'vulcan-booster-t1',
    })
    const site = createEarthBaseSite({ rocketId: 'prospector', loadout })
    const snapshot = site.snapshot()
    expect(snapshot.id).toBe(EARTH_BASE_SITE_ID)
    expect(snapshot.seed).toBe(EARTH_BASE_SEED)
    expect(snapshot.objects.map(object => object.id)).toEqual([
      ROOM_OBJECT_ID,
      PAD_OBJECT_ID,
      rocketObjectId('prospector'),
      ...BUILDER_SLOTS.map(slot => partObjectId(slot.id)),
    ])
    const rocket = siteRocket(site)!
    expect(rocket).toMatchObject({
      kind: 'rocket',
      rocketId: 'prospector',
      orientation: 'east',
      worldX: PAD_SEAT.worldX,
      worldZ: PAD_SEAT.worldZ,
      elevation: PAD_SEAT.elevation,
      bias: 0,
      roomPlacement: { roomId: ROOM_OBJECT_ID, x: 0.77 },
    })
    expect(siteFittedSlots(site)).toEqual(['engine', 'cargo-hold', 'booster'])
    for (const slot of BUILDER_SLOTS) {
      const part = site.get(partObjectId(slot.id)) as TakeOnSiteData
      expect(part).toMatchObject({
        kind: 'rocket-part',
        attachTo: rocketObjectId('prospector'),
        attachSlot: slot.id,
        roomPlacement: { roomId: ROOM_OBJECT_ID, x: PART_RACK_X[slot.id] },
      })
      expect(part.fitted).toBe(['engine', 'cargo-hold', 'booster'].includes(slot.id))
    }
    expect(siteFacilities(site)).toEqual([
      { id: ROOM_OBJECT_ID, type: 'workshop', label: 'Workshop bay', worldX: -15, worldZ: 0 },
      { id: PAD_OBJECT_ID, type: 'launchpad', label: 'Launch pad', worldX: -45, worldZ: 0 },
    ])
  })

  it('bumps site.revision on fit and remove, and ignores no-op updates', () => {
    const site = createEarthBaseSite({ rocketId: 'explorer', loadout: {} })
    const initial = site.revision
    expect(setSiteFitted(site, 'booster', 'vulcan-booster-t1')).toBe(true)
    expect(site.revision).toBe(initial + 1)
    expect(site.get('part.booster')).toMatchObject({ fitted: true, partId: 'vulcan-booster-t1' })
    expect(siteFittedSlots(site)).toEqual(['booster'])
    // Same value again is not a change.
    expect(setSiteFitted(site, 'booster', 'vulcan-booster-t1')).toBe(false)
    expect(site.revision).toBe(initial + 1)
    expect(setSiteFitted(site, 'booster', null)).toBe(true)
    expect(site.get('part.booster')).toMatchObject({ fitted: false, partId: null })
    expect(siteFittedSlots(site)).toEqual([])
    expect(site.revision).toBe(initial + 2)
  })

  it('mirrors a saved loadout and keeps a view switch from touching the site snapshot', () => {
    const installed = installSlot({}, BUILDER_SLOTS[4], 'vulcan-booster-t1')
    const site = createEarthBaseSite({ rocketId: 'explorer', loadout: installed })
    const before = site.snapshot()
    // Reading the site for another view (workshop <-> launchpad) changes nothing.
    expect(siteRocket(site)?.rocketId).toBe('explorer')
    expect(siteFittedSlots(site)).toEqual(['booster'])
    expect(siteFacilities(site)).toHaveLength(2)
    expect(syncSiteLoadout(site, installed)).toBe(false)
    expect(setSiteRocket(site, 'explorer')).toBe(false)
    expect(site.snapshot()).toEqual(before)
  })

  it('changes hull on the same site and re-attaches parts without creating a new site', () => {
    const site = createEarthBaseSite({ rocketId: 'explorer', loadout: { engine: 'ion-thruster-t1' } })
    const before = site.snapshot()
    expect(setSiteRocket(site, 'surveyor')).toBe(true)
    expect(site.snapshot().id).toBe(before.id)
    expect(site.snapshot().seed).toBe(before.seed)
    expect(siteRocket(site)).toMatchObject({
      id: rocketObjectId('surveyor'),
      rocketId: 'surveyor',
      orientation: 'east',
      label: ROCKET_MODELS.find(model => model.id === 'surveyor')!.name,
      worldX: PAD_SEAT.worldX,
      elevation: PAD_SEAT.elevation,
    })
    expect(site.get(rocketObjectId('explorer'))).toBeUndefined()
    expect(site.get('part.engine')).toMatchObject({ attachTo: rocketObjectId('surveyor'), rocketId: 'surveyor' })
    expect(siteFittedSlots(site)).toEqual(['engine'])
  })

  it('syncs hull and fit together and ignores a repeat sync', () => {
    const site = createEarthBaseSite({ rocketId: 'explorer', loadout: {} })
    expect(syncSiteVehicle(site, 'prospector', { engine: 'ion-thruster-t1' })).toBe(true)
    expect(siteRocket(site)?.rocketId).toBe('prospector')
    expect(siteFittedSlots(site)).toEqual(['engine'])
    expect(syncSiteVehicle(site, 'prospector', { engine: 'ion-thruster-t1' })).toBe(false)
  })

  it('creates the session site once and returns the same instance', () => {
    resetSessionEarthBaseSiteForTests()
    const first = sessionEarthBaseSite({ rocketId: 'explorer', loadout: {} })
    const second = sessionEarthBaseSite({ rocketId: 'prospector', loadout: {} })
    expect(second).toBe(first)
    expect(sessionEarthBaseSiteCreates()).toBe(1)
    resetSessionEarthBaseSiteForTests()
  })

  it('uses the staged rocket and its pinned loadout for the pad when one exists', () => {
    const base = structuredClone(DEFAULT_STATE.player) as Player
    const player: Player = {
      ...base,
      shipCustomizerParts: { engine: 'ion-thruster-t1' },
      stagedRockets: [{
        id: 'staged-1', rocketId: 'prospector', rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
        location: 'launchpad', source: 'company', missionId: 'mission-a', targetId: 'moon',
        loadout: { engine: 'pulse-thruster-t1', booster: 'vulcan-booster-t1' },
      }],
      selectedStagedRocketId: 'staged-1',
    }
    const staged = launchSiteVehicle(player, 'mission-a', 'moon', 'explorer')
    expect(staged.rocketId).toBe('prospector')
    expect(staged.staged).toBe(true)
    expect(staged.loadout).toEqual({ engine: 'pulse-thruster-t1', booster: 'vulcan-booster-t1' })
    const fallback = launchSiteVehicle({ ...player, stagedRockets: [], selectedStagedRocketId: undefined }, 'mission-a', 'moon', 'explorer')
    expect(fallback.rocketId).toBe('explorer')
    expect(fallback.loadout).toEqual({ engine: 'ion-thruster-t1' })
  })

  it('uses the selected staged rocket when several are staged for the same job', () => {
    const base = structuredClone(DEFAULT_STATE.player) as Player
    const player: Player = {
      ...base,
      shipCustomizerParts: { engine: 'ion-thruster-t1' },
      stagedRockets: [
        {
          id: 'staged-old', rocketId: 'explorer', rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
          location: 'launchpad', source: 'company', missionId: 'mission-a', targetId: 'moon',
          loadout: { engine: 'ion-thruster-t1' },
        },
        {
          id: 'staged-selected', rocketId: 'prospector', rocket: { chassis: 'hull-mk2', propulsion: 'fusion-b2', drill: 'laser-t2' },
          location: 'launchpad', source: 'company', missionId: 'mission-a', targetId: 'moon',
          loadout: { engine: 'pulse-thruster-t1', booster: 'vulcan-booster-t1' },
        },
      ],
      selectedStagedRocketId: 'staged-selected',
    }
    const selected = launchSiteVehicle(player, 'mission-a', 'moon', 'explorer')
    expect(selected.rocketId).toBe('prospector')
    expect(selected.loadout).toEqual({ engine: 'pulse-thruster-t1', booster: 'vulcan-booster-t1' })
    expect(selected.staged).toBe(true)
  })
})
