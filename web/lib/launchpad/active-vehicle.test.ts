import { describe, expect, it } from 'vitest'
import type { StagedRocket } from '@/lib/game-types'
import { activeStagedRocket } from './vehicle'

const vehicle = (id: string, missionId: string, targetId: string): StagedRocket => ({
  id,
  rocketId: 'explorer',
  rocket: { chassis: 'hull-mk1', propulsion: 'ion-a1', drill: 'hand-drill' },
  location: 'launchpad',
  source: 'company',
  missionId,
  targetId,
})

describe('activeStagedRocket', () => {
  it('ignores a selected rocket built for another mission or target', () => {
    const moon = vehicle('moon-scan', 'story-planet-scan-satellite-launch', 'moon')
    const player = { stagedRockets: [moon], selectedStagedRocketId: moon.id }
    expect(activeStagedRocket(player, 'story-planet-scan-satellite-launch', 'mars')).toBeUndefined()
    expect(activeStagedRocket(player, 'lander-mars', 'moon')).toBeUndefined()
  })

  it('returns the selected rocket only for its exact job', () => {
    const moon = vehicle('moon-scan', 'story-planet-scan-satellite-launch', 'moon')
    const mars = vehicle('mars-scan', 'story-planet-scan-satellite-launch', 'mars')
    const player = { stagedRockets: [moon, mars], selectedStagedRocketId: mars.id }
    expect(activeStagedRocket(player, 'story-planet-scan-satellite-launch', 'mars')).toBe(mars)
  })

  it('finds a matching job rocket when the stored selection is stale', () => {
    const moon = vehicle('moon-scan', 'story-planet-scan-satellite-launch', 'moon')
    const mars = vehicle('mars-scan', 'story-planet-scan-satellite-launch', 'mars')
    const player = { stagedRockets: [moon, mars], selectedStagedRocketId: moon.id }
    expect(activeStagedRocket(player, 'story-planet-scan-satellite-launch', 'mars')).toBe(mars)
  })

  it('returns nothing without both a mission and a target', () => {
    const moon = vehicle('moon-scan', 'story-planet-scan-satellite-launch', 'moon')
    const player = { stagedRockets: [moon], selectedStagedRocketId: moon.id }
    expect(activeStagedRocket(player, null, 'moon')).toBeUndefined()
    expect(activeStagedRocket(player, 'story-planet-scan-satellite-launch', null)).toBeUndefined()
  })
})
