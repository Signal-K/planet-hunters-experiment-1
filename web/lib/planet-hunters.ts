import type { Player } from '@/lib/game-types'
import type { TessCandidate, TessVerdict } from '@/lib/data'

/** Previously classified subjects are never offered again, including after sync. */
export function planetHunterCandidates(candidates: TessCandidate[], player: Pick<Player, 'tessClassifications'>): TessCandidate[] {
  return candidates.filter(candidate => !player.tessClassifications?.[candidate.id])
}

/** Records one observation without replacing a prior verdict or granting duplicate rewards. */
export function recordPlanetHunterClassification<T extends Pick<Player, 'tessClassifications'>>(player: T, subjectId: string, verdict: TessVerdict, at: number): T {
  if (!subjectId || !Number.isFinite(at) || player.tessClassifications?.[subjectId]) return player
  return { ...player, tessClassifications: { ...player.tessClassifications, [subjectId]: { subjectId, verdict, ranges: [], submittedAt: at } } }
}
