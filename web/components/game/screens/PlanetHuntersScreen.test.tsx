import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE } from '@/lib/game-state'
import PlanetHuntersScreen from './PlanetHuntersScreen'

describe('Planet Hunters screen', () => {
  it('offers launch while still making past classifications accessible', () => {
    const player = { ...DEFAULT_STATE.player, tessClassifications: { old: { subjectId: 'old', verdict: 'planet' as const, ranges: [], submittedAt: 1 } } }
    const html = renderToStaticMarkup(<PlanetHuntersScreen player={player} onBack={() => {}} onLaunch={() => {}} onClassify={async () => {}} />)
    expect(html).toContain('Plan telescope launch')
    expect(html).toContain('My classifications (1)')
    expect(html).not.toContain('Possible planet</button>')
  })
  it('does not ask owners of an existing telescope to launch again', () => {
    const player = { ...DEFAULT_STATE.player, transitSatelliteLaunchedAt: 1 }
    const html = renderToStaticMarkup(<PlanetHuntersScreen player={player} onBack={() => {}} onLaunch={() => {}} onClassify={async () => {}} />)
    expect(html).toContain('Loading observations')
    expect(html).not.toContain('Plan telescope launch')
  })
})
