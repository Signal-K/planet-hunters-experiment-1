import { describe, expect, it } from 'vitest'
import { GAME_STATE_STORAGE_KEY, gameStateStorageKey } from '@/lib/game-state-storage'
import { STAGE_GUEST_SAVE_KEY, stageGuestEnabledFor, stageGuestStorageKey } from './stage-guest'

describe('staging guest boundary', () => {
  it('fails closed for production even when the explicit switch is accidentally on', () => {
    expect(stageGuestEnabledFor({ deployEnv: 'production', explicitlyEnabled: 'true', hostname: 'staging.playlandnam.space' })).toBe(false)
    expect(stageGuestEnabledFor({ deployEnv: 'staging', explicitlyEnabled: 'false', hostname: 'staging.playlandnam.space' })).toBe(false)
  })

  it('requires the exact staging host and explicit staging build switch', () => {
    expect(stageGuestEnabledFor({ deployEnv: 'staging', explicitlyEnabled: 'true', hostname: 'staging.playlandnam.space' })).toBe(true)
    expect(stageGuestEnabledFor({ deployEnv: 'staging', explicitlyEnabled: 'true', hostname: 'playlandnam.space' })).toBe(false)
    expect(stageGuestEnabledFor({ deployEnv: 'staging', explicitlyEnabled: 'true', hostname: 'preview.playlandnam.space' })).toBe(false)
  })

  it('keeps guest state separate and signed-in players in their existing account slot', () => {
    expect(stageGuestStorageKey(true, null)).toBe(STAGE_GUEST_SAVE_KEY)
    expect(STAGE_GUEST_SAVE_KEY).not.toBe(GAME_STATE_STORAGE_KEY)
    expect(stageGuestStorageKey(false, 'existing-user')).toBe(gameStateStorageKey(GAME_STATE_STORAGE_KEY, 'existing-user'))
  })
})
