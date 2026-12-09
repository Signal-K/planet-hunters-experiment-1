import posthog from 'posthog-js'
import { isIsolatedFixtureRoute, isStagingDeployment } from '@/lib/devAccess'

let initialised = false
let initialisationScheduled = false
const pendingCalls: Array<() => void> = []

function analyticsDisabled(): boolean {
  return isStagingDeployment() || isIsolatedFixtureRoute()
}

function runWhenReady(call: () => void) {
  if (analyticsDisabled()) return
  if (initialised) {
    call()
    return
  }
  if (typeof window === 'undefined' || !process.env.NEXT_PUBLIC_POSTHOG_KEY) return
  pendingCalls.push(call)
  initPostHog()
}

function initialise() {
  if (initialised || typeof window === 'undefined') return
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY
  if (!key) return
  posthog.init(key, {
    api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com',
    person_profiles: 'always',
    // The app is a single-page SPA (app/game/page.tsx) that swaps an
    // internal `screen` value instead of navigating — the default
    // history-based pageview capture never fires past the initial load, so
    // it's off here and screen changes are captured manually instead (see
    // captureScreenView below, called from GameApp).
    capture_pageview: false,
    // Autocapture unhandled JS errors/promise rejections as PostHog
    // exception events — the game has a lot of offline/cold-start retry
    // paths (PocketBase sync, push scheduling); knowing what actually
    // throws for real players is otherwise invisible.
    capture_exceptions: true,
    // Explicit screen and gameplay events provide the useful product signal;
    // passive heatmap and dead-click listeners add continuous page overhead.
    capture_heatmaps: false,
    capture_dead_clicks: false,
    // Session replay complements the qualitative surveys (mining feel,
    // launch feel, mission friction) by letting the team watch the actual
    // friction instead of only reading a rating. Mask all text inputs by
    // default since survey free-text and auth fields render as ordinary
    // inputs — nothing player-typed should end up in a recording.
    //
    // KES-233: rrweb's continuous mutation observation + periodic snapshot
    // flush (every ~9s, confirmed via network trace against the live preview)
    // was running on 100% of sessions with no sampling, and kept the main
    // thread busy enough that requestIdleCallback never got a clean window
    // after a click — the actual cause of "panels take a second to
    // register a click" on every screen, not just canvas-heavy ones.
    // Sampling keeps replay coverage for triage while avoiding rrweb work in
    // most sessions. KES-447 (Liam, 16.11): raised from 5% to 25% so /game
    // replays (the trigger added to the shared project) arrive often enough to
    // watch; 3 sessions in 4 still skip rrweb entirely.
    session_recording: {
      maskAllInputs: true,
      sampleRate: 0.25,
    },
  })
  initialised = true
  pendingCalls.splice(0).forEach(call => call())
}

export function initPostHog() {
  if (analyticsDisabled()) return
  if (initialised || initialisationScheduled || typeof window === 'undefined') return
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY
  if (!key) return
  initialisationScheduled = true
  const start = () => {
    initialisationScheduled = false
    initialise()
  }
  // `'requestIdleCallback' in window` narrows the else branch to `never`:
  // the DOM lib always declares the method, so a missing runtime method has
  // to be detected from the function value itself.
  const requestIdle = window.requestIdleCallback
  if (typeof requestIdle === 'function') {
    requestIdle(start, { timeout: 2000 })
  } else {
    window.setTimeout(start, 0)
  }
}

// Fires a virtual pageview for the given in-game screen. The SPA never
// changes `window.location`, so PostHog's own pageview capture (disabled
// above) would otherwise see a single URL for the entire session — Paths/
// Trends/Funnels need this to tell screens apart.
export function captureScreenView(screen: string) {
  if (typeof window === 'undefined') return
  runWhenReady(() => posthog.capture('$pageview', {
    $current_url: `${window.location.origin}/game/${screen}`,
    screen,
  }))
}

export function identifyUser(userId: string, props?: Record<string, string>) {
  if (typeof window === 'undefined') return
  runWhenReady(() => posthog.identify(userId, props))
}

// Milestone/checkpoint analytics events, separate from the survey system.
// Surveys are now sampled per player (see lib/surveys.ts) so most players
// stop seeing a popup after their first mission — this keeps every
// player's progress fully visible in Trends/Funnels regardless of whether
// they were also shown a survey at that checkpoint.
export function captureGameEvent(name: string, props?: Record<string, unknown>) {
  if (typeof window === 'undefined') return
  runWhenReady(() => posthog.capture(name, props))
}

export function isPostHogConfigured(): boolean {
  return !analyticsDisabled() && !!process.env.NEXT_PUBLIC_POSTHOG_KEY
}

// The coach hides while sheets or popups are open, so its effect re-runs and
// re-sent the same step hundreds of times. One start event per step per page load.
const startedTutorialSteps = new Set<string>()
export function captureTutorialStepStarted(stepId: string, props: Record<string, unknown>) {
  if (startedTutorialSteps.has(stepId)) return
  startedTutorialSteps.add(stepId)
  captureGameEvent('tutorial_step_started', { step_id: stepId, ...props })
}

// SSL-342: the end of training and the start of Exploration are one moment in
// the agency loop. Two routes reach it (the last guided mission, or placing
// the storage silo), so both call this to emit identical events.
export function captureExplorationUnlocked(missionsDone: number, trigger: 'mission' | 'silo') {
  captureGameEvent('tutorial_completed', { missions_done: missionsDone, trigger })
  captureGameEvent('solar_system_exploration_unlocked', { missions_done: missionsDone, trigger })
}

export { posthog }
