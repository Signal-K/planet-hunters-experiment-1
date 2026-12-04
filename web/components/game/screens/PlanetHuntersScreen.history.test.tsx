// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE } from '@/lib/game-state'
import PlanetHuntersScreen from './PlanetHuntersScreen'

describe('Planet Hunters history', () => {
  it('shows a previous classification and its marked ranges before launch', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const player = { ...DEFAULT_STATE.player, tessClassifications: { old: { subjectId: 'old', verdict: 'planet' as const, ranges: [{ x1: 1, x2: 2 }], submittedAt: 1000 } } }
    await act(async () => { root.render(<PlanetHuntersScreen player={player} onBack={() => {}} onLaunch={() => {}} onClassify={async () => {}} />) })
    const button = [...host.querySelectorAll('button')].find(item => item.textContent?.includes('My classifications'))!
    await act(async () => { button.click() })
    expect(host.textContent).toContain('old')
    expect(host.textContent).toContain('planet')
    expect(host.textContent).toContain('1–2 days marked')
    await act(async () => { root.unmount() })
    host.remove()
  })
})
