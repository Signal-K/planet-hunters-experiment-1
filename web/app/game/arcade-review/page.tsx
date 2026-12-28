import Link from 'next/link'
import {notFound} from 'next/navigation'
import {ARCADE_REVIEW_SCOPE as scope,arcadeReviewEnabled} from '@/lib/arcade-review-scope'
import styles from './review.module.css'
export const dynamic='force-dynamic'
export default function ArcadeReview(){
  if(!arcadeReviewEnabled(process.env.LANDNAM_ARCADE_REVIEW))notFound()
  return <main className={styles.entry} data-testid="arcade-review-entry">
    <span>LANDNÁM · ARCADE REVIEW</span>
    <h1>Choose a challenge.</h1>
    {scope.challenges.map(c=><Link key={c.id} className={styles.primary} href={c.route}>{c.title}<small>{c.goal}</small></Link>)}
    <Link className={styles.secondary} href={scope.sandbox.route}>{scope.sandbox.title}</Link>
    <small>Local practice only. No account or live rewards.</small>
    <Link className={styles.legacy} href={scope.legacy}>Existing agency · legacy game</Link>
  </main>
}
