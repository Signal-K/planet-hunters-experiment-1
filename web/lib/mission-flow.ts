/**
 * Tutorial missions are single-threaded so the authored sequence cannot be
 * bypassed by accepting a second contract. Once Exploration begins, the board is
 * repeatable and this tutorial-only lock no longer applies.
 */
export function isTutorialMissionInProgress(explorationUnlocked: boolean, hasActiveMission: boolean): boolean {
  return !explorationUnlocked && hasActiveMission
}
