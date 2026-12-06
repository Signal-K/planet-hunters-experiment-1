'use client'

import { sharedDaily } from '@/lib/agency/community'

import { useEffect, useState } from 'react'
import type { Player } from '@/lib/game-types'
import { fetchReviewableAsteroidCandidates } from '@/lib/asteroid-subjects'
import { fetchReviewableSaturnCandidates } from '@/lib/saturn-subjects'
import { fetchReviewableTessCandidates } from '@/lib/tess-subjects'
import { pointedThisWeek } from '@/lib/research/paths'
import {
  asteroidFeedOnline,
  collectInstrumentSignals,
  instrumentDigestDateKey,
  type InstrumentSignal,
} from '@/lib/systems/InstrumentFeedSystem'

export function useInstrumentSignals(player: Player): {
  signals: InstrumentSignal[]
  loading: boolean
} {
  const [signals, setSignals] = useState<InstrumentSignal[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const transitOnline = !!player.explorationUnlocked && !!(player.transitSatelliteLaunchedAt || sharedDaily(player, 'exoplanet-hunters'))
    const deepSpaceOnline = asteroidFeedOnline(player)
    const saturnOnline = !!player.explorationUnlocked && !!(player.saturnImagerLaunchedAt || sharedDaily(player, 'saturn-storms'))
    if (!transitOnline && !deepSpaceOnline && !saturnOnline) {
      setSignals([])
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    // One feed failing must not blank the others: a launched transit
    // telescope still reports when the Saturn or asteroid fetch is down.
    Promise.allSettled([
      transitOnline ? fetchReviewableTessCandidates() : Promise.resolve([]),
      deepSpaceOnline ? fetchReviewableAsteroidCandidates() : Promise.resolve([]),
      saturnOnline ? fetchReviewableSaturnCandidates() : Promise.resolve([]),
    ])
      .then(([tess, asteroids, saturn]) => {
        if (cancelled) return
        const collected = collectInstrumentSignals({
          tess: tess.status === 'fulfilled' ? tess.value : [],
          asteroids: asteroids.status === 'fulfilled' ? asteroids.value : [],
          saturn: saturn.status === 'fulfilled' ? saturn.value : [],
          player,
          dateKey: instrumentDigestDateKey(),
        })
        // The weekly pointing puts what the player aimed at first.
        const aimed = pointedThisWeek(player.telescopeAim, Date.now())
        setSignals([...collected.filter(s => aimed.includes(s.kind as never)), ...collected.filter(s => !aimed.includes(s.kind as never))])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => { cancelled = true }
  }, [
    player.explorationUnlocked,
    player.transitSatelliteLaunchedAt,
    player.deepSpaceTelescopeBuilt,
    player.placed,
    // SSL-802: placing a ground telescope brings its candidates online.
    player.placementPlots,
    player.groundTelescopeGrandfathered,
    player.groundTelescopeLevels,
    player.tessClassifications,
    player.asteroidClassifications,
    player.saturnImagerLaunchedAt,
    player.saturnClassifications,
    player.transitSatelliteLevel,
    player.deepSpaceTelescopeLevel,
    player.agencyCommunity,
    player.agencyLaunches,
    player.agencyDonations,
    player.craftServicedAt,
    player.spaceStorms,
    player.satelliteTargetId,
    player.telescopeAim,
  ])

  return { signals, loading }
}
