/**
 * Staging / playtest identities.
 *
 * Landnam still authenticates through shared PocketBase (not Clerk). The
 * Clerk-style "skip verification on a staging account" behaviour maps here:
 * `@landnam.test` addresses are IANA-reserved (RFC 2606), never a real player.
 * Do not send `verified: true` on the public users create API — PocketBase
 * treats that extra field as a values-mismatch validation error. Shared PB
 * already lets these test accounts sign in without an email challenge; Landnam
 * marks the exchanged users row verified and exposes purge-playtest.
 */
export const STAGING_PLAYTEST_EMAIL_SUFFIX = '@landnam.test'

export function isStagingDeploy(): boolean {
  const deployEnv = process.env.NEXT_PUBLIC_LANDNAM_ENV ?? process.env.NEXT_PUBLIC_DEPLOY_ENV
  if (deployEnv === 'production') return false
  if (deployEnv === 'staged' || deployEnv === 'staging' || deployEnv === 'preview') return true
  return process.env.NODE_ENV !== 'production'
}

/** The one hosted site whose build is a staging build. */
const STAGING_HOST = 'staging.playlandnam.space'

function isStagingBuild(): boolean {
  const deployEnv = process.env.NEXT_PUBLIC_LANDNAM_ENV ?? process.env.NEXT_PUBLIC_DEPLOY_ENV
  if (deployEnv === 'staged' || deployEnv === 'staging' || deployEnv === 'preview') return true
  return typeof window !== 'undefined' && window.location.hostname === STAGING_HOST
}

/**
 * Staging has its own Worker but not its own database: it shares the
 * production PocketBase (see STS-627). A signed-in play there would write the
 * real account's save, so every server write is off unless the account is a
 * throwaway `@landnam.test` playtest identity. The device copy still saves, so
 * the game stays playable.
 */
export function stagingSaveWritesBlocked(email: string | null | undefined): boolean {
  if (!isStagingBuild()) return false
  return !isStagingPlaytestAccount(email)
}

export function isStagingPlaytestAccount(email: string | null | undefined): boolean {
  if (!email) return false
  return email.toLowerCase().endsWith(STAGING_PLAYTEST_EMAIL_SUFFIX)
}

/** Fields that skip the verification gate for a staging playtest signup. */
export function stagingSignupFields(email: string): Record<string, unknown> {
  if (!isStagingPlaytestAccount(email) || !isStagingDeploy()) return {}
  return { verified: true, emailVisibility: true }
}
