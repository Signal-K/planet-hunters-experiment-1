import { REVIEWABLE_TESS_SUBJECT_FILTER, TESS_SUBJECT_SORT } from '@/lib/citizen-science/open-anomaly'
import { STAGE_TESS_FEED, stageFeedOn } from '@/lib/stage-feed'
import { pbShared } from '@/lib/pb'
import { isReviewableTessSubject, toTessCandidate, type TessCandidate, type TessVerdict } from '@/lib/data'

export { REVIEWABLE_TESS_SUBJECT_FILTER, TESS_SUBJECT_SORT }

export interface LastConfirmedDiscovery {
  lastConfirmedAt: string | null
  subjectId: string | null
}

export interface OwnSubjectClassificationRow {
  id: string
  subject: string
  verdict: TessVerdict
}

/** Shared TESS `subjects` pool for Planet Hunters. Stage has no sign-in, so it uses fixed records. */
export async function fetchReviewableTessCandidates(): Promise<TessCandidate[]> {
  if (stageFeedOn()) return STAGE_TESS_FEED
  // Let PocketBase make the request even while auth restoration is finishing.
  // The screen can mount in the same commit as the restored auth record; an
  // `isValid` early return here made that one-shot effect silently resolve to
  // an empty feed and never retry when the token arrived (KES-318).
  const records = await pbShared.collection('subjects').getFullList({
    filter: REVIEWABLE_TESS_SUBJECT_FILTER,
    // Shared `subjects` has no `created`/`updated` system fields; `id` is stable.
    sort: TESS_SUBJECT_SORT,
    // The screen and the instrument-feed poll can request this list at the same
    // time. Disable request-key cancellation so one consumer cannot abort the other.
    requestKey: null,
  })
  return records
    .filter(isReviewableTessSubject)
    .map(toTessCandidate)
}

/** One shared TESS subject by id, for reviewing another player's consensus request. */
export async function fetchTessCandidate(subjectId: string): Promise<TessCandidate | null> {
  if (!subjectId) return null
  if (stageFeedOn()) return STAGE_TESS_FEED.find(candidate => candidate.id === subjectId) ?? null
  try {
    const record = await pbShared.collection('subjects').getOne(subjectId, { requestKey: null })
    return toTessCandidate(record)
  } catch {
    return null
  }
}

/** The signed-in player's own shared subject_classifications rows (list rule: user = auth id). */
export async function fetchOwnSubjectClassifications(userId: string): Promise<OwnSubjectClassificationRow[]> {
  if (stageFeedOn() || !userId) return []
  const safeUserId = userId.replace(/["\\]/g, '')
  const records = await pbShared.collection('subject_classifications').getFullList({
    filter: `user = "${safeUserId}"`,
    requestKey: null,
  })
  return records
    .map(record => ({
      id: String(record.id ?? ''),
      subject: String(record.subject ?? ''),
      verdict: String(record.verdict ?? '') as TessVerdict,
    }))
    .filter(row => row.subject.length > 0)
}

export interface LastConfirmedDiscoveryResponse {
  lastConfirmedAt: string | null
  subjectId: string | null
}

// Backs the global "immediate re-pick" notification — see
// GET /api/ss/subjects/last-confirmed in ~/Navigation/backend/main.go.
export async function fetchLastConfirmed(): Promise<LastConfirmedDiscoveryResponse | null> {
  if (!pbShared.authStore.isValid) return null
  try {
    const result = await pbShared.send<{ lastConfirmedAt: string | null; subjectId?: string }>(
      '/api/ss/subjects/last-confirmed',
      { method: 'GET' },
    )
    return { lastConfirmedAt: result.lastConfirmedAt ?? null, subjectId: result.subjectId ?? null }
  } catch {
    return null
  }
}
