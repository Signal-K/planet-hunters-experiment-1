import { describe, expect, it } from 'vitest'
import { canPickMissionFromScreen, canonicalGamePath, canonicalGameRoute, entryScreenForPath } from './game-route'
import { GAME_SCREENS, LEGACY_SCREEN_IDS } from './game-screens'
import { screenForPath } from './offline/offlineNav'

describe('canonical gameplay scene route', () => {
  it.each(GAME_SCREENS.filter(screen => !(screen in LEGACY_SCREEN_IDS)))(
    'keeps the %s scene on its own route',
    screen => {
      expect(canonicalGamePath({ screen, missionId: 'mission-1', targetId: 'eros' }))
        .toBe(`/game/${screen}`)
    },
  )

  it('keeps mission preflight on its own route', () => {
    expect(canonicalGameRoute({ screen: 'fab', missionId: 'mission-1', targetId: 'eros' }))
      .toBe('fab')
  })

  it('preserves the separate bare Exploration build route', () => {
    expect(canonicalGameRoute({ screen: 'fab', missionId: null, targetId: null }))
      .toBe('fab')
  })

  it('preserves routes outside mission creation', () => {
    expect(canonicalGameRoute({ screen: 'mining', missionId: 'mission-1', targetId: 'eros' }))
      .toBe('mining')
  })
})

describe('trayScreenFromPath', () => {
  it('keeps Subsurface on a cold load, nothing else', async () => {
    const { trayScreenFromPath } = await import('./game-route')
    expect(trayScreenFromPath('/game/market')).toBeNull()
    expect(trayScreenFromPath('/game/hub-subsurface/')).toBeNull()
    expect(trayScreenFromPath('/game/mission-history')).toBe('mission-history')
    expect(trayScreenFromPath('/game/missions')).toBeNull()
    expect(trayScreenFromPath('/game/hub')).toBeNull()
  })
})

describe('entryScreenForPath (SSL-476)', () => {
  it('routes the retired intro link to solar-system exploration', () => {
    expect(entryScreenForPath('/game/intro', ['launchpad'])).toBe('missions')
  })

  it('sends old Launchpad bookmarks straight to the mission map', () => {
    expect(entryScreenForPath('/game/launchpad', ['launchpad'])).toBe('missions')
    expect(entryScreenForPath('/game/launchpad', [])).toBe('missions')
    expect(screenForPath('/game/launchpad')).toBe('missions')
  })
  it('keeps the selected silo route regardless of build state', () => {
    expect(entryScreenForPath('/game/surface-silo', ['surface-silo'])).toBe('surface-silo')
    expect(entryScreenForPath('/game/surface-silo', [])).toBe('surface-silo')
  })
  it('folds retired utility pages into common scenes', () => {
    expect(entryScreenForPath('/game/mission-planner', ['launchpad'])).toBe('missions')
    expect(entryScreenForPath('/game/narrative-ledger', ['launchpad'])).toBe('hub')
  })
  it('keeps Base and the tray routes pinned', () => {
    expect(entryScreenForPath('/game/hub', [])).toBe('hub')
    expect(entryScreenForPath('/game/hub-subsurface', [])).not.toBe('hub-subsurface')
    expect(entryScreenForPath('/game/missions', ['launchpad'])).toBe('missions')
  })
  it('lets setup and Workshop screens pick another mission while a rocket is staged', () => {
    for (const screen of ['missions', 'launchpad', 'targets', 'rocket-buy', 'fab', 'hangar'] as const) {
      expect(canPickMissionFromScreen(screen)).toBe(true)
    }
    expect(canPickMissionFromScreen('flight')).toBe(false)
    expect(canPickMissionFromScreen('debrief')).toBe(false)
    expect(canPickMissionFromScreen('hub', true)).toBe(true)
  })

  it('lets the development follow route override the saved gameplay screen', () => {
    expect(entryScreenForPath('/game/missions', ['launchpad'], true)).toBe('missions')
    expect(entryScreenForPath('/game/mining', ['launchpad'], true)).toBe('mining')
    expect(entryScreenForPath('/game/not-a-screen', ['launchpad'], true)).toBeNull()
  })
})
