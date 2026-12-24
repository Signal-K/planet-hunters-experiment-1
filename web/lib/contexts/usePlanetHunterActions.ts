'use client'

import { useCallback, useEffect } from 'react'
import type React from 'react'
import type { GameState } from '@/lib/game-types'
import type { TessVerdict, TransitRange } from '@/lib/data'
import type { Toast } from '@/components/ui/ToastLayer'
import { pbShared } from '@/lib/pb'
import { grantLedgerCounters } from '@/lib/sync/ledger'
import { RESEARCH_XP_PER_FIRST_TESS_CLASSIFICATION } from '@/lib/systems/InstrumentFeedSystem'
import { stampPlayer } from '@/lib/game-state-write'
import { getOutbox, queueSharedCreate } from '@/lib/offline/pbOutbox'
import { fetchOwnSubjectClassifications } from '@/lib/tess-subjects'
import { pointTelescope } from '@/lib/research/paths'
import { clampDec, wrapRa, type SkyAim } from '@/lib/research/sky-map'
import {
  addPlanetHunterReceipt,
  classificationRecordId,
  dipMarkersForRanges,
  hasPendingPlanetHunterReceipts,
  hasUnsettledPlanetHunterReceipts,
  isPracticeSubjectId,
  planetHuntersReceiptId,
  planetHuntersTelescopeOwned,
  planetHuntersUnlocked,
  reconcilePlanetHunterReceipts as reconcilePlayer,
  recordPlanetHunterClassification,
  validatePlanetHunterVerdict,
  type PlanetHunterSubmitResult,
} from '@/lib/planet-hunters'

interface PlanetHunterActionDeps {
  stateRef: React.MutableRefObject<GameState>
  setState: React.Dispatch<React.SetStateAction<GameState>>
  addToast: (message: string, kind?: Toast['kind'], options?: { sticky?: boolean }) => void
}

function queuedPlanetHunterSubjects(): Set<string> {
  const subjects = new Set<string>()
  for (const item of getOutbox().pending()) {
    if (item.op.type !== 'shared-create' || item.op.collection !== 'subject_classifications') continue
    const subject = String((item.op.data as { subject?: unknown }).subject ?? '')
    if (subject) subjects.add(subject)
  }
  return subjects
}

/**
 * SSL-934: Planet Hunters science submissions.
 *
 * A real verdict is saved locally as the first-verdict record, given a pending
 * research receipt, stamped, and queued to the shared `subject_classifications`
 * collection through the offline outbox with a deterministic record id. The
 * receipt settles to accepted when the player's own server row exists, and to
 * rejected when the shared read succeeds with no row and nothing left queued.
 * Training/practice subjects stay on this device with no science credit.
 */
export function usePlanetHunterActions({ stateRef, setState, addToast }: PlanetHunterActionDeps) {
  /** Lock the Planet Hunters telescope onto one patch of sky for this UTC week. */
  const aimPlanetHunterTelescope = useCallback((aim: SkyAim) => {
    if (!Number.isFinite(aim.ra) || !Number.isFinite(aim.dec)) return
    const now = Date.now()
    const lockedAim: SkyAim = { ra: wrapRa(aim.ra), dec: clampDec(aim.dec) }
    setState(current => {
      if (!planetHuntersUnlocked(current.player) || !planetHuntersTelescopeOwned(current.player)) return current
      const player = pointTelescope(current.player, 'transit', now, lockedAim)
      return player === current.player ? current : { ...current, player }
    })
  }, [setState])

  const reconcilePlanetHunterReceipts = useCallback(async () => {
    if (!hasUnsettledPlanetHunterReceipts(stateRef.current.player)) return
    const userId = pbShared.authStore.record?.id
    if (!userId) return
    // Attempt queued shared writes first so a pending receipt can settle now.
    try { await getOutbox().flush() } catch { /* offline: pending stays pending */ }
    let rows
    try {
      rows = await fetchOwnSubjectClassifications(userId)
    } catch {
      return
    }
    if (pbShared.authStore.record?.id !== userId) return
    const acceptedSubjects = new Set(rows.map(row => row.subject))
    const queuedSubjects = queuedPlanetHunterSubjects()
    setState(current => {
      const player = reconcilePlayer(current.player, { acceptedSubjects, queuedSubjects })
      return player === current.player ? current : { ...current, player }
    })
  }, [setState, stateRef])

  const classifyPlanetHunter = useCallback(async (
    subjectId: string,
    verdict: TessVerdict,
    ranges: TransitRange[] = [],
  ): Promise<PlanetHunterSubmitResult> => {
    const id = subjectId.trim()
    const current = stateRef.current
    if (!id) return { ok: false, status: 'error', receiptId: null, message: 'Choose an observation to classify.' }
    if (current.player.tessClassifications?.[id]) {
      return {
        ok: false,
        status: 'existing',
        receiptId: planetHuntersReceiptId(id),
        message: 'This observation already has your verdict. Previous classifications are kept and cannot be replaced.',
      }
    }
    const validation = validatePlanetHunterVerdict(verdict, ranges)
    if (!validation.ok) return { ok: false, status: 'error', receiptId: null, message: validation.error }
    const submittedAt = Date.now()
    const practice = isPracticeSubjectId(id)
    if (practice) {
      setState(s => {
        const recorded = recordPlanetHunterClassification(s.player, id, verdict, validation.ranges, submittedAt)
        return recorded.first ? { ...s, player: recorded.player } : s
      })
      return {
        ok: true,
        status: 'practice',
        receiptId: null,
        message: 'Practice saved on this device only. No science credit was recorded.',
      }
    }
    const userId = pbShared.authStore.record?.id
    if (!userId) {
      return {
        ok: false,
        status: 'error',
        receiptId: null,
        message: 'Sign in to submit this observation to the shared science pipeline.',
      }
    }
    const sharedRecordId = classificationRecordId(userId, id)
    setState(s => {
      const recorded = recordPlanetHunterClassification(s.player, id, verdict, validation.ranges, submittedAt)
      if (!recorded.first) return s
      const withReceipt = addPlanetHunterReceipt(recorded.player, {
        subjectId: id,
        verdict,
        completedAt: submittedAt,
        sharedRecordId,
      })
      const stamped = stampPlayer(withReceipt.player, 'classification', submittedAt, 'exoplanet-hunters')
      return grantLedgerCounters({ ...s, player: stamped }, `research:tess:${sharedRecordId}`, { researchXP: RESEARCH_XP_PER_FIRST_TESS_CLASSIFICATION })
    })
    await queueSharedCreate('subject_classifications', {
      user: userId,
      subject: id,
      verdict,
      dip_markers: dipMarkersForRanges(validation.ranges),
    }, sharedRecordId)
    try { await getOutbox().flush() } catch { /* offline or signed out: the queued write stays */ }
    let rows
    try {
      rows = await fetchOwnSubjectClassifications(userId)
    } catch {
      addToast('Classification saved. It will be sent when you are back online.', 'warn')
      return {
        ok: true,
        status: 'pending',
        receiptId: planetHuntersReceiptId(id),
        message: 'Saved on this device. Pending confirmation — it will be sent when you reconnect.',
      }
    }
    const acceptedSubjects = new Set(rows.map(row => row.subject))
    const queuedSubjects = queuedPlanetHunterSubjects()
    setState(s => {
      const player = reconcilePlayer(s.player, { acceptedSubjects, queuedSubjects })
      return player === s.player ? s : { ...s, player }
    })
    if (acceptedSubjects.has(id)) {
      addToast('Planet Hunters classification accepted by the shared pipeline.', 'ok')
      return {
        ok: true,
        status: 'accepted',
        receiptId: planetHuntersReceiptId(id),
        message: 'Accepted by the shared science pipeline. Your verdict is recorded for this observation.',
      }
    }
    if (queuedSubjects.has(id)) {
      addToast('Classification saved and queued for the shared science pipeline.', 'ok')
      return {
        ok: true,
        status: 'pending',
        receiptId: planetHuntersReceiptId(id),
        message: 'Saved on this device and queued for the shared science pipeline. Pending confirmation.',
      }
    }
    addToast('The shared science pipeline did not accept this observation.', 'warn')
    return {
      ok: true,
      status: 'rejected',
      receiptId: planetHuntersReceiptId(id),
      message: 'The shared science pipeline did not accept this observation. You can try another observation.',
    }
  }, [addToast, setState, stateRef])

  // Settle receipts when the app mounts, signs in, reconnects or returns to the
  // foreground; the 30 s timer polls while receipts are still pending. Rejected
  // receipts are re-checked on mount/sign-in/online/foreground so late
  // acceptance from another device still reconciles to accepted.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const run = (includeRejected: boolean) => {
      const player = stateRef.current.player
      const wanted = includeRejected ? hasUnsettledPlanetHunterReceipts(player) : hasPendingPlanetHunterReceipts(player)
      if (wanted && pbShared.authStore.record?.id) void reconcilePlanetHunterReceipts()
    }
    const runAll = () => run(true)
    window.addEventListener('online', runAll)
    document.addEventListener('visibilitychange', runAll)
    const unsubscribeAuth = pbShared.authStore.onChange(runAll)
    const timer = window.setInterval(() => run(false), 30_000)
    runAll()
    return () => {
      unsubscribeAuth()
      window.removeEventListener('online', runAll)
      document.removeEventListener('visibilitychange', runAll)
      window.clearInterval(timer)
    }
  }, [reconcilePlanetHunterReceipts, stateRef])

  return { classifyPlanetHunter, reconcilePlanetHunterReceipts, aimPlanetHunterTelescope }
}
