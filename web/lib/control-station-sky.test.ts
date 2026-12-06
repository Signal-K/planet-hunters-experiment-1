import { describe, expect, it } from 'vitest'
import { buildControlStation } from '@/lib/control-station'
import { buildStationSky, communityTelescopes, spreadSpots, stationHistory, stationTelescopes } from '@/lib/control-station-sky'
import type { InstrumentSignal } from '@/lib/systems/InstrumentFeedSystem'

const NOW = Date.UTC(2026, 10, 1, 12)
// Before any shower receiver is up, so the sky holds only the player's own instruments.
const QUIET = Date.UTC(2026, 8, 1)
const signals: InstrumentSignal[] = [
  { id: 'toi-1', kind: 'transit', instrumentId: 'transit-telescope', title: 'TOI 1', subtitle: '', inspectorScreen: 'tess-discovery' },
  { id: 'frame-1', kind: 'saturn', instrumentId: 'saturn-imager', title: 'F1', subtitle: '', inspectorScreen: 'saturn-storm-search' },
]
const player = {
  explorationUnlocked: true,
  transitSatelliteLaunchedAt: 1,
  deepSpaceTelescopeBuilt: true,
  saturnImagerLaunchedAt: 1,
  tessClassifications: { 'tic-9': { verdict: 'planet', submittedAt: 5 } },
  asteroidClassifications: { 'neo-2': { verdict: 'likely_real', submittedAt: 9 } },
}

describe('control station sky', () => {
  const model = buildControlStation({ player, signals, bodyId: 'all', now: NOW })
  const telescopes = stationTelescopes(model)

  it('has one Space telescope for both orbit feeds and a ground build prompt', () => {
    expect(telescopes.map(t => t.id)).toEqual(['ground', 'space', 'saturn'])
    expect(telescopes[0]).toMatchObject({ built: false, status: 'Not built' })
    expect(telescopes[1]).toMatchObject({ built: true, readyCount: 1, kinds: ['transit', 'deep-space'] })
  })

  it('splits explored, unexplored and all, and only unexplored ones open a tool', () => {
    const open = buildStationSky({ player, signals, view: 'unexplored', telescope: null, now: QUIET })
    expect(open.map(a => a.state)).toEqual(['unexplored', 'unexplored'])
    expect(open.every(a => a.signal)).toBe(true)
    const done = buildStationSky({ player, signals, view: 'explored', telescope: null, now: QUIET })
    expect(done.map(a => a.detail)).toEqual(['Classified · Likely real', 'Classified · Planet candidate'])
    const all = buildStationSky({ player, signals, view: 'all', telescope: null, now: QUIET })
    expect(all.some(a => a.state === 'catalogue' && a.label === 'Saturn')).toBe(true)
    expect(all).toHaveLength(5)
  })

  it('filters to what one telescope finds, with stable positions', () => {
    const saturn = telescopes.find(t => t.id === 'saturn') ?? null
    const only = buildStationSky({ player, signals, view: 'all', telescope: saturn })
    expect(only.map(a => a.kind)).toEqual(['saturn', 'saturn'])
    const again = buildStationSky({ player, signals, view: 'all', telescope: saturn })
    expect(again.map(a => [a.x, a.y])).toEqual(only.map(a => [a.x, a.y]))
  })

  it('keeps a history tally, newest first', () => {
    expect(stationHistory(player)).toMatchObject({ total: 2, recent: [{ label: 'Asteroid 2' }, { label: 'Transit 9' }] })
  })

  it('adds ORI-1 once the community launches it, and its queue opens the meteor radio', () => {
    const beforeShowers = Date.UTC(2026, 8, 1)
    expect(communityTelescopes({ orionidsEventStage: 1 }, beforeShowers)).toEqual([])
    const radio = { ...player, orionidsEventStage: 2, radioMeteorClassifications: { s1: { filename: 'RAD_BEDOUR_20261021_0215_BEECON_SYS001.png', boxes: [{}, {}], submittedAt: 20 } } }
    const [ori] = communityTelescopes(radio, beforeShowers)
    expect(ori).toMatchObject({ id: 'ori-1', name: 'ORI-1', community: true, readyCount: 2, status: '2 to check', kinds: ['radio'] })
    const only = buildStationSky({ player: radio, signals, view: 'all', telescope: ori, now: beforeShowers })
    expect(only.map(a => [a.label, a.state, a.screen])).toEqual([
      ['Echo · Dourbes', 'explored', null],
      ['ORI-1 recordings', 'unexplored', 'radio-meteors'],
    ])
    expect(communityTelescopes({ orionidsEventStage: 3 }, beforeShowers)[0]).toMatchObject({ readyCount: 0, status: 'Listening' })
  })

  it('parts targets that would sit on top of each other, and leaves spaced ones alone', () => {
    const items = [{ id: 'a', x: 0.86, y: 0.24 }, { id: 'b', x: 0.865, y: 0.25 }, { id: 'c', x: 0.86, y: 0.24 }, { id: 'far', x: 0.2, y: 0.7 }]
    const out = spreadSpots(items)
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        expect(Math.hypot((out[i].x - out[j].x) * 1.35, out[i].y - out[j].y)).toBeGreaterThanOrEqual(0.08)
      }
    }
    expect(out[3]).toBe(items[3])
    expect(spreadSpots(items)).toEqual(out)
  })

  it('swings the map to Saturn when the Saturn satellite is on (SSL-826)', () => {
    const saturn = { id: 'saturn', name: 'Saturn satellite', place: 'offworld' as const, finds: 'Storms', built: true, live: true, status: '', readyCount: 1, kinds: ['saturn' as const], community: false }
    for (const view of ['unexplored', 'explored', 'all'] as const) {
      const sky = buildStationSky({ player, signals, view, telescope: saturn })
      expect(sky[0]).toMatchObject({ id: 'body:saturn', x: 0.5, y: 0.5 })
      for (const item of sky.slice(1)) expect(Math.hypot((item.x - 0.5) * 1.35, item.y - 0.5)).toBeGreaterThan(0.15)
    }
  })
})

describe('LEO-1 (SSL-831)', () => {
  it('joins the station when the Leonids run is home, owing 3 recordings counted from the run', () => {
    const beforeLeonids = Date.UTC(2026, 10, 1)
    expect(communityTelescopes({}, beforeLeonids).some(t => t.id === 'leo-1')).toBe(false)
    const at = Date.UTC(2026, 10, 17, 10)
    const leo = communityTelescopes({
      showerChains: { 'leonids-2026': { stage: 1, at } },
      radioMeteorClassifications: { old: { submittedAt: at - 1 }, a: { submittedAt: at + 1 } },
    }, beforeLeonids).find(t => t.id === 'leo-1')
    expect(leo?.name).toBe('LEO-1')
    expect(leo?.status).toBe('2 to check')
    expect(communityTelescopes({ showerChains: { 'leonids-2026': { stage: 2, at } } }, beforeLeonids).find(t => t.id === 'leo-1')?.status).toBe('Listening')
  })
})

describe('Receivers go up on the real shower dates (SSL-852)', () => {
  it('puts ORI-1 and LEO-1 up when their showers start, for a player who has flown nothing', () => {
    const ids = (now: number) => communityTelescopes({}, now).map(t => t.id)
    expect(ids(Date.UTC(2026, 9, 18, 23))).toEqual([])
    expect(ids(Date.UTC(2026, 9, 19, 1))).toEqual(['ori-1'])
    expect(ids(Date.UTC(2026, 10, 6, 1))).toEqual(['ori-1', 'leo-1'])
    // A receiver keeps listening after its shower ends.
    expect(ids(Date.UTC(2026, 11, 5))).toEqual(['ori-1', 'leo-1'])
  })

  it('owes nothing on LEO-1 until the run is home: the badge still needs the run first', () => {
    const leo = communityTelescopes({}, Date.UTC(2026, 10, 17)).find(t => t.id === 'leo-1')
    expect(leo).toMatchObject({ status: 'Listening', readyCount: 0 })
  })
})
