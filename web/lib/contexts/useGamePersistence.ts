import { useMemo } from 'react'
import {
  completeMissionRun,
  landnamUserId,
  recordMissionLog,
  setMissionRunPhase,
  sharedUserId,
  startMissionRun,
} from '@/lib/mission-run-sync'
import { queueMeteoriteMastery, queueOrionidsFind } from '@/lib/orionids/persist'

/**
 * The persistence port for the game loop. Domain rules decide when a run
 * starts or closes; this adapter owns the writes. Keeping the hook here means
 * useGameLoop has no PocketBase, outbox or run-table imports.
 */
export function useGamePersistence(guestMode = false) {
  return useMemo(() => ({
    sharedUserId: guestMode ? () => null : sharedUserId,
    landnamUserId: guestMode ? () => null : landnamUserId,
    startMissionRun,
    setMissionRunPhase,
    recordMissionLog,
    completeMissionRun,
    queueMeteoriteMastery: guestMode ? () => {} : queueMeteoriteMastery,
    queueOrionidsFind: guestMode ? () => {} : queueOrionidsFind,
  }), [guestMode])
}

export type GamePersistence = ReturnType<typeof useGamePersistence>
