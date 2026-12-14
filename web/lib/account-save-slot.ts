import { loadState } from '@/lib/game-state'
import type { GameState } from '@/lib/game-types'
import { accountGameStateStorageKey } from '@/lib/game-state-storage'
import { localAccountSlotIsRealSave } from '@/lib/game-state-sync'

/** The per-account local save slot. Auth owns identity; this module owns its key and access. */
export function accountSaveKey(storageKey: string, userId: string): string {
  return accountGameStateStorageKey(storageKey, userId)
}

export function hasRealAccountSave(storageKey: string, userId: string): boolean {
  return localAccountSlotIsRealSave(localStorage.getItem(accountSaveKey(storageKey, userId)))
}

export function loadAccountSave(storageKey: string, userId: string): GameState {
  return loadState(accountSaveKey(storageKey, userId))
}

export function clearAccountSave(storageKey: string, userId: string): void {
  localStorage.removeItem(accountSaveKey(storageKey, userId))
}

export function clearGuestSave(storageKey: string): void {
  localStorage.removeItem(storageKey)
}
