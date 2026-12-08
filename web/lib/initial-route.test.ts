import { describe, expect, it } from 'vitest'
import { returningScreen } from './initial-route'
import { GAME_SCREENS, LEGACY_SCREEN_IDS } from './game-screens'

describe('returning player entry route', () => {
  it.each(GAME_SCREENS.filter(screen => !(screen in LEGACY_SCREEN_IDS)))('preserves the selected %s scene after inactivity', screen => {
    expect(returningScreen(JSON.stringify({ screen }))).toBe(screen)
  })

  it('sends a save resting on the retired build screen to the map', () => {
    expect(returningScreen(JSON.stringify({ screen: 'build', player: { placed: [] } }))).toBe('missions')
  })

  it('falls back to the map for malformed or non-home screens', () => {
    expect(returningScreen('{broken')).toBe('missions')
    expect(returningScreen(JSON.stringify({ screen: 'skills' }))).toBe('missions')
  })
})
