import { afterEach, describe, expect, it, vi } from 'vitest'
import { isLocalStagingPlaytestRoute } from './devAccess'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('local staging playthrough gate', () => {
  it('accepts the playtest query only on the protected stage route', () => {
    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'staging')
    vi.stubGlobal('window', { location: { pathname: '/game/stage', search: '?playtest=1' } })
    expect(isLocalStagingPlaytestRoute()).toBe(true)

    vi.stubGlobal('window', { location: { pathname: '/game/hub', search: '?playtest=1' } })
    expect(isLocalStagingPlaytestRoute()).toBe(false)
  })

  it('cannot enable the playtest on a production host, even with the query flag', () => {
    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'production')
    vi.stubGlobal('window', { location: { pathname: '/game/stage', search: '?playtest=1' } })
    expect(isLocalStagingPlaytestRoute()).toBe(false)
  })
})
