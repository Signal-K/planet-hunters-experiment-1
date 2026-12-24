'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { Target } from '@/lib/data'
import type { MissionZone } from '@/lib/data/mission-zone'
import { pbLandnam } from '@/lib/pb-landnam'
import { GuestSolarFieldSync } from '@/lib/takeon/GuestSolarFieldSync'
import { SolarFieldSync, solarFieldId } from '@/lib/takeon/SolarFieldSync'
import panelStyles from './missions/LocationPanel.module.css'
import PlayerOutpostField from './screens/PlayerOutpostField'

/**
 * Established outpost at the picked location. The destination screen only
 * offers this once a habitat exists: visit the site to resume work, or pick a
 * follow-up mission (client contracts, or the Planet Hunters telescope launch).
 */
export function OutpostOperationsPanel({ target, zone, guest, owner, telescopeAvailable, telescopeInFlight, telescopeOwned, roverOnClientJob, onChooseFollowUp, onLaunchTelescope }: {
  target: Target
  zone: MissionZone
  guest: boolean
  owner?: string | null
  telescopeAvailable: boolean
  telescopeInFlight: boolean
  telescopeOwned: boolean
  roverOnClientJob?: boolean
  onChooseFollowUp: () => void
  onLaunchTelescope?: () => void
}) {
  const [adapter, setAdapter] = useState<GuestSolarFieldSync | SolarFieldSync | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const id = solarFieldId(target.id, zone)

  const resumeWork = async () => {
    if (busy || roverOnClientJob) return
    setBusy(true)
    setError('')
    try {
      if (!guest && (!owner || pbLandnam.authStore.record?.id !== owner)) throw new Error('Reconnect to visit your outpost.')
      const next = guest ? new GuestSolarFieldSync() : new SolarFieldSync()
      const loaded = await next.loadMission(id)
      if (!loaded) throw new Error('Could not open this outpost site. Try again.')
      setAdapter(next)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open this outpost site.')
    } finally {
      setBusy(false)
    }
  }

  if (adapter) {
    return createPortal(<PlayerOutpostField
      target={target}
      siteId={id}
      adapter={adapter}
      localOnly={guest}
      requireDeliveredParts
      partsDelivered
      fromDestination
      onBack={() => setAdapter(null)}
    />, document.body)
  }

  return <section id="location-outpost-site" tabIndex={-1} className={panelStyles.subpanel} data-testid="location-outpost" aria-label="Outpost operations">
    <h3>Outpost · {zone} site</h3>
    <p role="status">Habitat built at {target.name}. The site stays yours.</p>
    {telescopeOwned
      ? <p className={panelStyles.compactNote}>Planet Hunters telescope online · open Planet Hunters from Base.</p>
      : telescopeInFlight
        ? <p className={panelStyles.compactNote}>Planet Hunters telescope launch in progress.</p>
        : null}
    <div className={panelStyles.actions}>
      <button type="button" className="ln-btn ln-btn--primary" data-testid="location-outpost-resume" disabled={busy || roverOnClientJob} onClick={() => void resumeWork()}>{roverOnClientJob ? 'Site rover on client job' : busy ? 'Opening site…' : 'Resume work · visit site'}</button>
      <button type="button" className="ln-btn ln-btn--secondary" data-testid="location-outpost-follow-up" onClick={onChooseFollowUp}>Choose a follow-up mission</button>
      {telescopeAvailable && onLaunchTelescope && <button type="button" className="ln-btn ln-btn--secondary" data-testid="location-outpost-telescope" onClick={onLaunchTelescope}>Launch Planet Hunters telescope</button>}
    </div>
    {error && <p role="alert">{error}</p>}
  </section>
}
