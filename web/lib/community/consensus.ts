// SSL-746: the consensus area. The server (pocketbase/consensus.go) owns requests, votes
// and the verification threshold. This file holds the shared shapes and small pure helpers.

export type ConsensusProject = 'tess' | 'asteroid' | 'saturn'
export type ConsensusVerdict = 'support' | 'dispute' | 'unsure'
export type ConsensusState = 'open' | 'verified' | 'disputed'

/** The requester's instrument readout, as the classify scene shows it. Opaque to the server. */
export interface ConsensusReadout {
  verdict: string
  rows: { label: string; value: string }[]
}

export interface ConsensusReview {
  verdict: ConsensusVerdict
  reason?: string
}

/** One of the player's own requests, with the tally only a requester sees. */
export interface ConsensusRequest {
  id: string
  project: ConsensusProject
  subjectId: string
  state: ConsensusState
  supports: number
  disputes: number
  unsure: number
  /** Supports needed to verify, which grows with the number of regular players. */
  required: number
  readout: ConsensusReadout | null
  reviews: ConsensusReview[]
  createdAt: string
}

/** What a reviewer sees first: the subject only, never the readout or a tally. */
export interface ConsensusQueueItem {
  id: string
  project: ConsensusProject
  subjectId: string
  createdAt: string
  /** The reviewer already did their own work and unlocked the readout. */
  revealed: boolean
}

export interface ConsensusOverview {
  required: number
  activePlayers: number
  mine: ConsensusRequest[]
  queue: ConsensusQueueItem[]
}

export const PROJECT_LABEL: Record<ConsensusProject, string> = {
  tess: 'Transit',
  asteroid: 'Asteroid',
  saturn: 'Saturn storm',
}

const TESS_VERDICT_TEXT: Record<string, string> = {
  planet: 'Possible planet',
  not_planet: 'No transit',
  unsure: 'Unsure',
}

/**
 * The readout a Planet Hunters player shares for their own classification.
 * It carries only their own work: verdict and dip marks, never the answer key.
 */
export function tessConsensusReadout(
  classification: { verdict: string; ranges?: readonly { x1: number; x2: number }[] },
  subjectLabel?: string,
): ConsensusReadout {
  const verdict = TESS_VERDICT_TEXT[classification.verdict] ?? classification.verdict
  const ranges = Array.isArray(classification.ranges) ? classification.ranges : []
  const rows: ConsensusReadout['rows'] = []
  if (subjectLabel) rows.push({ label: 'Subject', value: subjectLabel })
  rows.push({ label: 'Verdict', value: verdict })
  rows.push({ label: 'Dips marked', value: ranges.length === 0 ? 'None' : String(ranges.length) })
  ranges.forEach((range, index) => {
    rows.push({ label: `Dip ${index + 1}`, value: `${Number(range.x1).toFixed(2)} to ${Number(range.x2).toFixed(2)} d` })
  })
  return { verdict, rows }
}

/** The player's own consensus request for one subject, if they already asked. */
export function consensusRequestFor(
  overview: Pick<ConsensusOverview, 'mine'> | null | undefined,
  subjectId: string,
  project: ConsensusProject = 'tess',
): ConsensusRequest | null {
  return overview?.mine.find(request => request.project === project && request.subjectId === subjectId) ?? null
}

export function stateLabel(request: Pick<ConsensusRequest, 'state' | 'supports' | 'disputes' | 'required'>): string {
  if (request.state === 'verified') return 'Verified'
  if (request.state === 'disputed') return 'Disputed'
  if (request.supports + request.disputes === 0) return 'Waiting for reviewers'
  return `${request.supports} of ${request.required} supports`
}
