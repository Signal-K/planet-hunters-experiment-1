'use client'

import styles from '../MissionPlannerScreen.module.css'

export function PlannerActionBar({
  issues, activeMission, preparingRover, reviewReady, savedId, savedPlanId, targetName, onSave, onReview,
}: {
  issues: string[]
  activeMission: boolean
  preparingRover: boolean
  reviewReady: boolean
  savedId: string | null
  savedPlanId?: string
  targetName?: string
  onSave: () => void
  onReview: (id: string) => void
}) {
  const status = issues.length
    ? 'Resolve the requirements above before you can continue.'
    : preparingRover
      ? reviewReady
        ? `Plan saved. Prepare the ${targetName ?? 'surface'} rover, then return to the saved site to dispatch it. Do not launch a mining flight.`
        : savedId ? 'Saving the rover plan…' : 'Save the rover plan to prepare its payload.'
      : reviewReady ? 'Plan saved. Review opens the usual rocket and launch checks.' : savedId ? 'Saving the plan…' : 'Save this plan to review the launch.'
  return <>
    {issues.length > 0 && <ul className={styles.issues} role="status">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
    {activeMission && <p role="status">Your current flight stays active while you plan. Reviewing this saved plan parks that flight so you can resume it later.</p>}
    <div className={styles.actionBar}>
      <footer className={styles.actions}>
        <button className="ln-btn ln-btn--secondary" data-testid="planner-save" disabled={!!issues.length} onClick={onSave}>{preparingRover ? 'Save rover plan' : 'Save plan'}</button>
        <button
          className="ln-btn ln-btn--primary"
          data-testid="planner-review"
          aria-describedby="planner-review-status"
          disabled={!reviewReady}
          onClick={() => reviewReady && savedPlanId && onReview(savedPlanId)}
        >{preparingRover ? 'Prepare rover →' : 'Review & launch →'}</button>
      </footer>
      <p id="planner-review-status" role="status">{status}</p>
    </div>
  </>
}
