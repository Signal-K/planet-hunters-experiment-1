import Link from 'next/link'
import {redirect} from 'next/navigation'
import {ARCADE_REVIEW_SCOPE,arcadeReviewEnabled} from '@/lib/arcade-review-scope'
import { PRODUCT_DESCRIPTOR, PRODUCT_WORDMARK } from '@/lib/brand'
import { isOrionidsWindow } from '@/lib/data/sky-events'
import styles from './landing.module.css'

// Evaluate the event window on each request, including after a date boundary.
export const dynamic = 'force-dynamic'

const JOURNEY = [
  { tag: '01', name: 'Launch', line: 'Build a rocket and fly your first mission.' },
  { tag: '02', name: 'Explore', line: 'Chart the Moon, Mercury, Venus and Mars.' },
  { tag: '03', name: 'Settle', line: 'Deliver supplies and establish a habitat.' },
  { tag: '04', name: 'Discover', line: 'Use instruments to study the sky.' },
]

const LAUNCHPAD_ART = '/art/scenes/launchpad'

function LaunchIllustration() {
  return (
    <figure className={styles.illustration}>
      <div className={styles.scene} aria-hidden="true">
        {/* Reuse the shipped instrument hub and Explorer art instead of
            loading the live Base canvas on an unauthenticated page. */}
        <img className={styles.courtyard} src="/game/assets/scenes/instrument-hub/courtyard-dusk.webp" alt="" width={1672} height={941} fetchPriority="high" />
        <div className={styles.rocket}>
          <img src={`${LAUNCHPAD_ART}/explorer-core.png`} alt="" width={169} height={450} />
          <img src={`${LAUNCHPAD_ART}/explorer-booster-left.png`} alt="" width={169} height={450} />
          <img src={`${LAUNCHPAD_ART}/explorer-booster-right.png`} alt="" width={169} height={450} />
        </div>
      </div>
      <figcaption className={styles.caption}>
        <span>Earth base</span>
        <span>Explorer launch vehicle</span>
      </figcaption>
    </figure>
  )
}

export default function Home() {
  // Opt-in local review mode; normal production entry stays unchanged.
  if(arcadeReviewEnabled(process.env.LANDNAM_ARCADE_REVIEW))redirect(ARCADE_REVIEW_SCOPE.entry)
  return (
    <main className={`theme-blueprint ${styles.page}`} data-testid="landnam-landing">
      <div className={styles.shell}>
        <header className={styles.top}>
          <span className={styles.brand}>{PRODUCT_WORDMARK}<i>{PRODUCT_DESCRIPTOR}</i></span>
          <Link className={styles.signin} href="/game" prefetch={false} data-testid="landing-sign-in">Sign in</Link>
        </header>

        <section className={styles.hero} aria-labelledby="landing-title">
          <div className={styles.intro}>
            <p className={styles.eyebrow}>Your own space program</p>
            <h1 className={styles.title} id="landing-title">One launchpad.<br />Four worlds to explore.</h1>
            <p className={styles.copy}>Build rockets, fly missions, grow an outpost and discover the science beyond Earth.</p>
            <div className={styles.actions}>
              <Link className={styles.primary} href="/game?gate=signup" prefetch={false} data-testid="landing-create-account">Start playing <span aria-hidden="true">→</span></Link>
              <Link className={styles.secondary} href="/game" prefetch={false} data-testid="landing-enter-operations">Continue</Link>
            </div>
            <p className={styles.resume}>Already have an agency? Continue where you left off.</p>
          </div>
          <LaunchIllustration />
          {isOrionidsWindow(Date.now()) && (
            <aside className={styles.event} aria-label="Orionids event">
              <div>
                <span>ORIONIDS LIVE</span>
                <strong>Fly through the meteor shower</strong>
                <p>Start with one guided launch, catch fragments and keep the badge in your full Landnam game.</p>
              </div>
              <Link className={styles.eventCta} href="/game?entry=orionids&amp;gate=signup" prefetch={false} data-testid="landing-orionids">
                FLY THE ORIONIDS
              </Link>
            </aside>
          )}
        </section>

        <section className={styles.journey} aria-labelledby="landing-journey">
          <div className={styles.journeyHeading}>
            <h2 id="landing-journey">Your first agency</h2>
            <span>From launch to discovery</span>
          </div>
          <ol className={styles.steps}>
            {JOURNEY.map(step => (
              <li key={step.tag}>
                <span className={styles.number}>{step.tag}</span>
                <div><b>{step.name}</b><p>{step.line}</p></div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  )
}
