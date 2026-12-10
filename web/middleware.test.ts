import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { middleware } from './middleware'

afterEach(() => vi.unstubAllEnvs())

describe('staging playtest host', () => {
  it('redirects app routes to a fresh local playthrough and blocks APIs', () => {
    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'staging')
    const root = middleware(new NextRequest('https://preview.example.test/'))
    expect(root.status).toBe(307)
    expect(root.headers.get('location')).toBe('https://preview.example.test/game/stage?playtest=1')

    const app = middleware(new NextRequest('https://preview.example.test/game/hub?preview=missions'))
    expect(app.status).toBe(307)
    expect(app.headers.get('location')).toBe('https://preview.example.test/game/stage?playtest=1')

    const api = middleware(new NextRequest('https://preview.example.test/api/surveys', { method: 'POST' }))
    expect(api.status).toBe(404)
  })

  it('leaves the local playthrough available and production routes unchanged', () => {
    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'staging')
    const stage = middleware(new NextRequest('https://preview.example.test/game/stage?preset=cp-mid'))
    expect(stage.status).toBe(200)
    const playtest = middleware(new NextRequest('https://preview.example.test/game/stage?playtest=1'))
    expect(playtest.status).toBe(200)

    vi.stubEnv('NEXT_PUBLIC_LANDNAM_ENV', 'production')
    const production = middleware(new NextRequest('https://playlandnam.space/game/hub?preview=missions'))
    expect(production.status).toBe(200)
    expect(production.headers.get('location')).toBeNull()
  })
})
