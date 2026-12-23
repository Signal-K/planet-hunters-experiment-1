'use client'

import { useCallback, useEffect, useState } from 'react'
import { castConsensusVote, CommunityApiError, fetchConsensus, requestConsensus } from './client'
import type { ConsensusOverview, ConsensusReadout, ConsensusVerdict } from './consensus'
import { pbLandnam } from '@/lib/pb-landnam'
import { pbShared } from '@/lib/pb'

export interface ConsensusHookState {
  overview: ConsensusOverview | null
  /** Set when a verdict is waiting in the offline outbox. */
  queued: boolean
  problem: string | null
  /** Records a verdict and takes the item out of the queue at once. */
  vote: (requestId: string, verdict: ConsensusVerdict, reason?: string) => Promise<boolean>
  /** Asks the community to check one of the player's own classifications. */
  ask: (subjectId: string, readout: ConsensusReadout) => Promise<boolean>
  reload: () => void
}

/**
 * SSL-746: the logbook side of consensus review. Loads the player's own
 * requests and the queue of other players' work. Signed out or offline, the
 * overview simply stays empty so the logbook still works.
 */
export function useConsensus(active: boolean): ConsensusHookState {
  const [overview, setOverview] = useState<ConsensusOverview | null>(null)
  const [queued, setQueued] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!pbShared.authStore.isValid && !pbLandnam.authStore.isValid) {
      setOverview(null)
      return
    }
    try {
      setOverview(await fetchConsensus())
    } catch {
      /* offline or signed out: the area simply stays empty */
    }
  }, [])

  useEffect(() => {
    if (active) void load()
  }, [active, load])

  useEffect(() => {
    if (!active || typeof window === 'undefined') return
    return pbShared.authStore.onChange(() => { void load() })
  }, [active, load])

  const vote = useCallback(async (requestId: string, verdict: ConsensusVerdict, reason?: string) => {
    setProblem(null)
    setOverview(current => current && { ...current, queue: current.queue.filter(item => item.id !== requestId) })
    try {
      const result = await castConsensusVote(requestId, verdict, reason)
      setQueued(result.kind === 'queued')
      return true
    } catch (error) {
      setProblem(error instanceof CommunityApiError ? error.message : 'Your review could not be saved. Try again.')
      void load()
      return false
    }
  }, [load])

  const ask = useCallback(async (subjectId: string, readout: ConsensusReadout) => {
    if (!pbShared.authStore.isValid && !pbLandnam.authStore.isValid) {
      setProblem('Sign in to ask the community for a review.')
      return false
    }
    setProblem(null)
    try {
      await requestConsensus('tess', subjectId, readout)
      await load()
      return true
    } catch (error) {
      setProblem(error instanceof CommunityApiError ? error.message : 'Could not send the request. Check your connection and try again.')
      return false
    }
  }, [load])

  return { overview, queued, problem, vote, ask, reload: () => { void load() } }
}
