'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { BaseSite } from '@takeon/base-scene'
import { useGame } from '@/game-context'
import { ASSET_ROOT } from '@/lib/scene/base-site'
import { asLoadout, type BuilderLoadout, type BuilderSlotId } from '@/lib/launchpad/rocketBuilder'
import {
  baseSceneAssetPaths,
  createEarthBaseSite,
  earthBaseSiteInputForPlayer,
  playerRocketId,
  sessionEarthBaseSite,
  sessionEarthBaseSiteCreates,
  setSiteFitted,
  syncSiteVehicle,
  type TakeOnView,
} from '@/lib/scene/takeon-site'

export interface TakeOnSiteValue {
  site: BaseSite
  view: TakeOnView
  revision: number
  assets: Record<string, HTMLImageElement | undefined>
  setView: (view: TakeOnView) => void
  setFitted: (slotId: BuilderSlotId, partId: string | null) => void
  /** Set the hull and fit together, so the site updates once for both. */
  syncVehicle: (rocketId?: string, loadout?: BuilderLoadout, label?: string) => void
}

const TakeOnSiteContext = createContext<TakeOnSiteValue | null>(null)

function loadImages(paths: Record<string, string>): Record<string, HTMLImageElement> {
  const loaded: Record<string, HTMLImageElement> = {}
  for (const [name, file] of Object.entries(paths)) {
    const image = new Image()
    image.src = `${ASSET_ROOT}${file}`
    loaded[name] = image
  }
  return loaded
}

function decodeAll(images: HTMLImageElement[]): Promise<unknown> {
  return Promise.all(images.map(image => (typeof image.decode === 'function' ? image.decode().catch(() => undefined) : Promise.resolve())))
}

/**
 * Holds the one Earth base site for the game session. Mounted once in the game
 * shell; the Workshop and Launchpad only read and update this instance.
 */
export function TakeOnSiteProvider({ children }: { children: ReactNode }) {
  const game = useGame()
  const siteRef = useRef<BaseSite | null>(null)
  if (!siteRef.current) siteRef.current = sessionEarthBaseSite(earthBaseSiteInputForPlayer(game.player))
  const site = siteRef.current
  const vehicleSyncedRef = useRef(false)
  const hydratedRef = useRef(game.hydrated)
  const [revision, setRevision] = useState(site.revision)
  const [view, setViewState] = useState<TakeOnView>('workshop')
  const [assets, setAssets] = useState<Record<string, HTMLImageElement | undefined>>({})

  const assetPaths = useMemo(() => baseSceneAssetPaths(game.player), [game.player.placed, game.player.agencyLevels]) // eslint-disable-line react-hooks/exhaustive-deps
  const assetKey = JSON.stringify(assetPaths)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof Image === 'undefined') return
    let cancelled = false
    const loaded = loadImages(assetPaths)
    void decodeAll(Object.values(loaded)).then(() => {
      if (!cancelled) setAssets(loaded)
    })
    return () => { cancelled = true }
  }, [assetKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const setView = useCallback((next: TakeOnView) => {
    setViewState(current => (current === next ? current : next))
  }, [])
  const setFitted = useCallback((slotId: BuilderSlotId, partId: string | null) => {
    if (setSiteFitted(site, slotId, partId)) setRevision(site.revision)
  }, [site])
  const syncVehicle = useCallback((rocketId?: string, loadout?: BuilderLoadout, label?: string) => {
    if (rocketId || loadout) vehicleSyncedRef.current = true
    if (syncSiteVehicle(site, rocketId, loadout, label)) setRevision(site.revision)
  }, [site])

  // A screen with no vehicle sync of its own (for example the Hub) still gets
  // the hydrated save's rocket and fit once hydration finishes.
  useEffect(() => {
    if (!game.hydrated || hydratedRef.current) return
    hydratedRef.current = true
    if (vehicleSyncedRef.current) return
    syncVehicle(playerRocketId(game.player), asLoadout(game.player.shipCustomizerParts))
  }, [game.hydrated, game.player, syncVehicle])

  // Dev-only bridge so a played scene can be checked from the console.
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return
    const w = window as unknown as { __landnamTakeOnSite?: unknown }
    w.__landnamTakeOnSite = {
      get site() { return site },
      get view() { return view },
      get revision() { return revision },
      snapshot: () => ({ view, site: site.snapshot(), siteCreates: sessionEarthBaseSiteCreates() }),
    }
    return () => { delete w.__landnamTakeOnSite }
  }, [site, view, revision])

  const value = useMemo<TakeOnSiteValue>(() => ({
    site, view, revision, assets, setView, setFitted, syncVehicle,
  }), [site, view, revision, assets, setView, setFitted, syncVehicle])

  return <TakeOnSiteContext.Provider value={value}>{children}</TakeOnSiteContext.Provider>
}

// A safe holder for isolated renders (tests, dev fixtures) outside the game shell.
// It is created lazily once; inside the game the provider above always wins.
let fallbackValue: TakeOnSiteValue | null = null
function fallbackSiteValue(): TakeOnSiteValue {
  if (fallbackValue) return fallbackValue
  const site: BaseSite = createEarthBaseSite({ rocketId: 'explorer', loadout: {} })
  const value: TakeOnSiteValue = {
    site,
    view: 'workshop',
    get revision() { return site.revision },
    assets: {},
    setView: () => undefined,
    setFitted: (slotId, partId) => { setSiteFitted(site, slotId, partId) },
    syncVehicle: (rocketId, loadout, label) => { syncSiteVehicle(site, rocketId, loadout, label) },
  }
  fallbackValue = value
  return value
}

export function useTakeOnSite(): TakeOnSiteValue {
  return useContext(TakeOnSiteContext) ?? fallbackSiteValue()
}
