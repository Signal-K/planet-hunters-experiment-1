import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { middleware } from './middleware'

afterEach(() => vi.unstubAllEnvs())

describe('staging host', () => {
  it('serves the real game, including its API routes', () => {
    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'staging')
    for (const url of ['https://staging.example.test/', 'https://staging.example.test/game/hub', 'https://staging.example.test/game/missions?preview=missions']) {
      const response = middleware(new NextRequest(url))
      expect(response.status, url).toBe(200)
      expect(response.headers.get('location'), url).toBeNull()
    }

    const api = middleware(new NextRequest('https://staging.example.test/api/surveys', { method: 'POST' }))
    expect(api.headers.get('location')).toBeNull()
  })

  it('keeps the account-free fixture route available', () => {
    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'staging')
    const stage = middleware(new NextRequest('https://staging.example.test/game/stage?preset=cp-mid'))
    expect(stage.status).toBe(200)
    expect(stage.headers.get('location')).toBeNull()
  })

  it('leaves production routes unchanged', () => {
    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'production')
    const production = middleware(new NextRequest('https://playlandnam.space/game/hub?preview=missions'))
    expect(production.status).toBe(200)
    expect(production.headers.get('location')).toBeNull()
  })
})
