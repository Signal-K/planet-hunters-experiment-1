import { REVIEWABLE_TESS_SUBJECT_FILTER, TESS_SUBJECT_SORT } from '@/lib/citizen-science/open-anomaly'
import { STAGE_TESS_FEED, stageFeedOn } from '@/lib/stage-feed'
import { pbShared } from '@/lib/pb'
import { isReviewableTessSubject, toTessCandidate, type TessCandidate } from '@/lib/data'

export { REVIEWABLE_TESS_SUBJECT_FILTER, TESS_SUBJECT_SORT }


export interface LastConfirmedDiscovery {
  lastConfirmedAt: string | null
  subjectId: string | null
}

// Backs the global "immediate re-pick" notification — see
// GET /api/ss/subjects/last-confirmed in ~/Navigation/backend/main.go.
