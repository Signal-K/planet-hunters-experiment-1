import { GAME_STATE_STORAGE_KEY, gameStateStorageKey } from '@/lib/game-state-storage'

export const STAGE_GUEST_MODE_KEY = 'landnam-stage-guest-mode-v1'
export const STAGE_GUEST_SAVE_KEY = `${GAME_STATE_STORAGE_KEY}:stage-guest`

export function stageGuestEnabledFor(input: { deployEnv?: string; explicitlyEnabled?: string; hostname: string }): boolean {
  return input.deployEnv === 'staging'
    && input.explicitlyEnabled === 'true'
    && input.hostname === 'staging.playlandnam.space'
}

export function stageGuestStorageKey(guestMode: boolean, userId: string | null | undefined): string {
  if (guestMode) return STAGE_GUEST_SAVE_KEY
  return gameStateStorageKey(GAME_STATE_STORAGE_KEY, userId)
}

export function isStageGuestAllowedOnCurrentHost(): boolean {
  if (typeof window === 'undefined') return false
  return stageGuestEnabledFor({
    deployEnv: process.env.NEXT_PUBLIC_LANDNAM_ENV,
    explicitlyEnabled: process.env.NEXT_PUBLIC_LANDNAM_STAGE_GUEST_ENABLED,
    hostname: window.location.hostname,
  })
}
