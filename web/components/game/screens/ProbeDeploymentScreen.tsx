'use client'

import type { Target } from '@/lib/data'
import DebriefShell from './DebriefShell'
import { GhostBtn, PrimaryBtn } from '@/components/ui/Button'
import { UI_ZONES } from '@/lib/ui-zones'
import styles from './DebriefScreen.module.css'

/** Arrival is not deployment: the player releases the probe before reviewing the flight. */
export default function ProbeDeploymentScreen({ target, onDeploy, onBack, onCancel, blocked }: {
  target: Target
  onDeploy: () => void
  onBack: () => void
  onCancel: () => void
  blocked: boolean
}) {
  return <DebriefShell target={target} cargo={[]} header={null} overlay={null}>
    <section className={styles.story} aria-label="Probe deployment">
      <section className={styles.card} data-surface="cream">
        <p className={styles.kicker}>Arrived at {target.name}</p>
        <h1>Release the survey probe</h1>
        <p className={styles.note}>Leave the probe in orbit to prepare its scanner. It will wait for you to start the survey in the Data Hub.</p>
        {blocked && <p className={styles.note} role="alert">This probe cannot be deployed because the saved destination or archive conflicts with this flight. Cancel the flight to return to Base without an additional fee. The flight will end without deployment; archived readings will be kept.</p>}
      </section>
    </section>
    <div className={styles.dock} data-ui-zone={UI_ZONES.bottomActions}>
      {blocked ? <PrimaryBtn kind="cyan" full={false} onClick={onCancel}>Cancel flight · return to Base</PrimaryBtn> : <>
        <GhostBtn full={false} onClick={onBack}>Return to Base</GhostBtn>
        <PrimaryBtn kind="cyan" full={false} onClick={onDeploy}>Deploy probe</PrimaryBtn>
      </>}
    </div>
  </DebriefShell>
}
