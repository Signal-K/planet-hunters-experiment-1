import type { TessClassification, TessVerdict } from '@/lib/data'
import type { CompletedMissionRecord, Player } from '@/lib/game-types'
import { TRAINING_ID_PREFIX } from '@/lib/visual-fixtures'

const VERDICT_LABEL: Record<TessVerdict, string> = {
  planet: 'Planet candidate',
  not_planet: 'No planet signal',
  unsure: 'Unsure',
}

/**
 * Transit classifications as Mission Log entries. The log only ever held
 * completed missions, so a player's transit work from their own telescope
 * never appeared in it even though it is saved on the player.
 * Flight Plan training verdicts are excluded: they are not real subjects.
 */
export function transitLogRecords(player: Pick<Player, 'tessClassifications'>): CompletedMissionRecord[] {
  return Object.values(player.tessClassifications ?? {})
    .filter((entry: TessClassification) => !!entry && !entry.subjectId.startsWith(TRAINING_ID_PREFIX) && Number.isFinite(entry.submittedAt))
    .map(entry => ({
      id: `transit:${entry.subjectId}`,
      title: 'Transit classified',
      targetName: VERDICT_LABEL[entry.verdict] ?? VERDICT_LABEL.unsure,
      completedAt: entry.submittedAt,
      runId: `transit:${entry.subjectId}`,
      kind: 'transit' as const,
    }))
}

/** Describe retired operations without inferring an outcome beyond the saved completion. */
export function retiredMissionDescription(id: string): string | null {
  if (id.startsWith('probe-launch-')) return 'Deployed a survey probe to this destination.'
  if (id.startsWith('self-directed-probe-')) return 'Flew a targeted mining run based on a probe survey.'
  if (id.startsWith('probe-contract-')) return 'Completed a client contract based on a probe survey.'
  if (id.startsWith('exo-survey-')) return 'Flew a follow-up survey to a discovered world.'
  const descriptions: Record<string, string> = {
    'story-transit-telescope-launch': 'Launched a space telescope for observation and discovery.',
    'story-planet-scan-satellite-launch': 'Deployed a planetary survey satellite into Earth orbit.',
    'story-saturn-imager-launch': 'Launched an observation satellite for Saturn storm research.',
    'story-deep-space-telescope-survey': 'Surveyed the site for a Deep Space Telescope.',
    'community-science-launch': 'Launched a telescope for community research.',
    'service-space-telescope': 'Serviced the space telescope.',
    'service-saturn-satellite': 'Serviced the Saturn observation satellite.',
  }
  return descriptions[id] ?? null
}
