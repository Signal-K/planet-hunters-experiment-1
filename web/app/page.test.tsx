import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Home from './page'

describe('Landnam landing page', () => {
  afterEach(() => vi.useRealTimers())

  it('links to the Orionids signup flow while the event is active', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-22T12:00:00Z'))
    const markup = renderToStaticMarkup(<Home />)
    expect(markup).toContain('data-testid="landing-orionids"')
    expect(markup).toContain('/game?entry=orionids&amp;gate=signup')
  })

  it.each(['2026-10-17T12:00:00Z', '2026-11-08T00:00:00Z'])(
    'omits the Orionids CTA outside the event window on %s',
    (date) => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date(date))
      expect(renderToStaticMarkup(<Home />)).not.toContain('data-testid="landing-orionids"')
    },
  )

  it('preserves the signup and existing agency entry routes without reset actions', () => {
    const markup = renderToStaticMarkup(<Home />)
    expect(markup).toContain('data-testid="landnam-landing"')
    expect(markup).toMatch(/data-testid="landing-create-account"[^>]*href="\/game\?gate=signup"/)
    expect(markup).toMatch(/data-testid="landing-enter-operations"[^>]*href="\/game"/)
    expect(markup).toMatch(/data-testid="landing-sign-in"[^>]*href="\/game"/)
    expect(markup).toContain('Start playing')
    expect(markup).toContain('Continue')
    expect(markup).not.toContain('Start new game')
    expect(markup).not.toContain('reset')
  })

  it('describes the playable launch-to-discovery journey and does not promise the locked galaxy', () => {
    const markup = renderToStaticMarkup(<Home />)
    for (const text of ['Launch', 'Explore', 'Settle', 'Discover', 'Moon', 'Mercury', 'Venus', 'Mars', 'habitat', 'instruments']) {
      expect(markup).toContain(text)
    }
    expect(markup).not.toContain('settle the galaxy')
    expect(markup).toContain('/game/assets/scenes/instrument-hub/courtyard-dusk.webp')
  })
})
