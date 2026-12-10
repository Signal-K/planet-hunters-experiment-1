export function isDevLauncherEnabled(): boolean {
  const deployEnv = process.env.NEXT_PUBLIC_LANDNAM_ENV ?? process.env.NEXT_PUBLIC_DEPLOY_ENV

  if (deployEnv === 'production') return false
  if (process.env.NODE_ENV === 'development') return true
  if (deployEnv === 'staged' || deployEnv === 'staging' || deployEnv === 'preview') return true

  return false
}

/** True on the account-free scene fixture route and its child routes. */
export function isIsolatedFixtureRoute(): boolean {
  if (typeof window === 'undefined') return false
  return /^\/game\/stage(?:\/|$)/.test(window.location.pathname)
}

/** True only for the unseeded, browser-local playthrough on the protected stage route. */
export function isLocalStagingPlaytestRoute(): boolean {
  if (typeof window === 'undefined' || !isDevLauncherEnabled()) return false
  if (window.location.pathname !== '/game/stage') return false
  return new URLSearchParams(window.location.search).get('playtest') === '1'
}

/** Staging and preview deployments must not send production analytics. */
export function isStagingDeployment(): boolean {
  const deployEnv = process.env.NEXT_PUBLIC_LANDNAM_ENV ?? process.env.NEXT_PUBLIC_DEPLOY_ENV
  return deployEnv === 'staged' || deployEnv === 'staging' || deployEnv === 'preview'
}
