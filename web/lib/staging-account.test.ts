import { afterEach, describe, expect, it, vi } from 'vitest'
import { isStagingPlaytestAccount, stagingSaveWritesBlocked, stagingSignupFields } from './staging-account'

afterEach(() => vi.unstubAllEnvs())

describe('staging playtest accounts', () => {
  it('recognises the reserved @landnam.test domain', () => {
    expect(isStagingPlaytestAccount('cycle-bot@landnam.test')).toBe(true)
    expect(isStagingPlaytestAccount('player@example.com')).toBe(false)
    expect(isStagingPlaytestAccount(null)).toBe(false)
  })

  it('does not instruct public signup to send verified (PocketBase rejects that)', () => {
    // Helper still describes the Clerk-like intent for tests/docs, but the
    // game create path must not spread these fields onto the shared users API.
    expect(stagingSignupFields('qa@landnam.test').verified).toBe(true)
    expect(stagingSignupFields('real@example.com')).toEqual({})
  })
})

describe('staging save guard', () => {
  it('blocks server writes for a real account on a staging build', () => {
    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'staging')
    expect(stagingSaveWritesBlocked('liam@example.com')).toBe(true)
    expect(stagingSaveWritesBlocked(null)).toBe(true)
  })

  it('lets a @landnam.test playtest account save on staging', () => {
    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'staging')
    expect(stagingSaveWritesBlocked('cycle-bot@landnam.test')).toBe(false)
  })

  it('leaves production and local development alone', () => {
    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'production')
    expect(stagingSaveWritesBlocked('liam@example.com')).toBe(false)
    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'development')
    expect(stagingSaveWritesBlocked('liam@example.com')).toBe(false)
  })
})
