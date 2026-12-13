// SSL-757: community ballots on the Community research screen. The server owns the
// ballot content, the closing time and the tallies (pocketbase/ballots.go). This file
// holds the shared shapes and the small pure helpers the screen needs.

export type BallotCategory = 'astronomy' | 'launch'
export type BallotPhase = 'pending' | 'open' | 'closed'

export interface BallotPolicy {
  /** What the community builds next if this option wins. */
  template: 'observatory-instrument' | 'spaceport-launch-site' | string
  focusRef: string
}

export interface BallotOption {
  id: string
  label: string
  detail: string
  /** YYYY-MM-DD, UTC. */
  windowStart: string
  windowEnd?: string
  sourceLabel: string
  sourceUrl: string
  /** YYYY-MM-DD the dates were checked against a second source. Missing means not confirmed. */
  verifiedAt?: string
  policy: BallotPolicy
}

export interface Ballot {
  key: string
  category: BallotCategory
  title: string
  blurb: string
  disclaimer: string
  phase: BallotPhase
  opensAt: number
  closesAt: number
  defaultOption?: string
  options: BallotOption[]
  myVote?: string
  /** Withheld by the server until the player has voted or the ballot is closed. */
  counts?: Record<string, number>
  total?: number
  winner?: string
}

export interface BallotsResponse { ballots: Ballot[]; now: number }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function dayLabel(key: string): string {
  const [, m, d] = key.split('-').map(Number)
  return `${d} ${MONTHS[(m || 1) - 1]}`
}

/** "13–15 Dec", "11 Feb 2027". The year is shown only when it is not this year. */

/** "Closes in 4 days", "Closes in 5 hours", "Closes soon". Closed ballots return "Closed". */

/** Whole-number share of the vote for one option, 0 when nobody has voted. */


/** What the community builds next, in the words the player sees. */
