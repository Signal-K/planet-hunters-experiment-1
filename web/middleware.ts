import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

// KES-193: statically-prerendered/ISR-cached routes ("/" and "/game") are
// served from a fast-path cache reader that bypasses next.config.ts's
// headers() entirely — confirmed on both plain `next start` and the
// Cloudflare/OpenNext worker. Vercel masked this by injecting vercel.json's
// headers at their edge, outside Next. Middleware runs in front of that
// cache lookup on every platform, so it's the portable replacement for what
// vercel.json used to do. (public/_headers covers /sw.js separately — that's
// a literal static file served straight off the Workers ASSETS binding and
// never reaches the Worker/middleware at all.)
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const deployEnv = process.env.NEXT_PUBLIC_LANDNAM_ENV ?? process.env.NEXT_PUBLIC_DEPLOY_ENV
  const stagingFixtureHost = deployEnv === 'staged' || deployEnv === 'staging' || deployEnv === 'preview'

  // The staging Worker is a public, account-free fixture host. Keep its page
  // surface on the local scene gallery and make every API unreachable there;
  // app routes, signup, analytics submissions and shared-backend writes belong
  // to the production host only.
  if (stagingFixtureHost) {
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'API routes are unavailable on the fixture host.' }, { status: 404 })
    }
    if (pathname === '/' || (pathname.startsWith('/game') && !/^\/game\/stage(?:\/|$)/.test(pathname))) {
      const fixtureUrl = request.nextUrl.clone()
      fixtureUrl.pathname = '/game/stage'
      fixtureUrl.search = ''
      fixtureUrl.searchParams.set('preset', 'cp-mid')
      return NextResponse.redirect(fixtureUrl)
    }
  }

  const response = NextResponse.next()

  if (pathname === '/') {
    response.headers.set('Cache-Control', 'no-cache')
    response.headers.set('Cross-Origin-Opener-Policy', 'same-origin')
    response.headers.set('Cross-Origin-Embedder-Policy', 'credentialless')
  } else if (pathname.startsWith('/game/') || pathname === '/game') {
    response.headers.set('Cache-Control', 'no-cache')
    response.headers.set('Cross-Origin-Embedder-Policy', 'credentialless')
  }

  return response
}

export const config = {
  matcher: ['/', '/game', '/game/:path*', '/api', '/api/:path*'],
}
