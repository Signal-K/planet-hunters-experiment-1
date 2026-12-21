'use client'

import React, { useEffect, useState } from 'react'
import { useGame } from '@/game-context'
import { pbShared } from '@/lib/pb'
import { canOfferFullscreen, enterFullscreen, readFullscreenEnv } from '@/lib/fullscreen'
import { isDevLauncherEnabled } from '@/lib/devAccess'
import { readStoredOrientation, storeOrientation, type OrientationPreference } from '@/lib/orientation'
import { orionidsSkyEarned, orionidsSkyOn } from '@/lib/orionids/access'
import PageSurface from '@/components/ui/PageSurface'
import { PushOptIn } from '@/components/game/PushOptIn'
import { EARTH_BIOMES, biomeLayers } from '@/lib/scene/base-world'
import { SKY_EVENT_CITIES, deviceSkyLocation, sanitizePlayerLocation } from '@/lib/data/sky-event-window'
import LandnamSyncStatus from '@/components/game/LandnamSyncStatus'

interface SettingsSheetProps {
  onClose: () => void
}

type DevGroup = {
  label: string
  color: string
  shots: { key: string; label: string; hint: string }[]
}

const ORIENTATION_CHOICES: { id: OrientationPreference; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'portrait', label: 'Portrait' },
  { id: 'landscape', label: 'Landscape' },
]

const PATCH_NOTES: { title: string; lines: string[] }[] = [
  { title: 'Base and flight scenes', lines: ['Pixel-art launchpad, hangar and underground silo', 'Swipe down from the base to dig', 'Shared dock and HUD on every scene'] },
  { title: 'Laser mining', lines: ['Ship laser mining is the default', 'Buried deposits spaced across the dig', 'Layered strata ground'] },
  { title: 'Solar-system map', lines: ['Choose a world or moon to explore', 'Build and launch a scanning satellite to chart new locations'] },
]

function CloseButton({ onClick, label = 'Close' }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" className="ops-settings__close ln-btn ln-btn--ghost ln-btn--icon" onClick={onClick} aria-label={label} data-testid="settings-close">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  )
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="ops-settings__row">{children}</div>
}

export default function SettingsSheet({ onClose }: SettingsSheetProps) {
  const game = useGame()
  const [confirmReset, setConfirmReset] = useState(false)
  const [moveBiome, setMoveBiome] = useState(game.player.earthBiome ?? 'mountains')
  const [confirmMoveBase, setConfirmMoveBase] = useState(false)
  const initialSkyLocation = game.player.skyEventLocation ?? deviceSkyLocation()
  const [skyCity, setSkyCity] = useState(game.player.skyEventLocation?.city ?? '')
  const [skyLatitude, setSkyLatitude] = useState(String(initialSkyLocation.latitude))
  const [skyTimeZone, setSkyTimeZone] = useState(initialSkyLocation.timeZone)
  const [showPatchNotes, setShowPatchNotes] = useState(false)
  const [showFullscreen, setShowFullscreen] = useState(false)
  const [orientation, setOrientation] = useState<OrientationPreference>('auto')
  const [showDebug, setShowDebug] = useState(false)
  const [devGroups, setDevGroups] = useState<DevGroup[]>([])
  const email = pbShared.authStore.record?.email as string | undefined

  useEffect(() => {
    setOrientation(readStoredOrientation())
    // Presets stay on the dev launcher. A normal player build, and ordinary
    // play without ?dev=1, never shows the Debug section.
    if (isDevLauncherEnabled() && new URLSearchParams(window.location.search).get('dev') === '1') {
      setShowDebug(true)
    }
    const update = () => setShowFullscreen(canOfferFullscreen(readFullscreenEnv()))
    update()
    const mq = window.matchMedia('(orientation: landscape)')
    mq.addEventListener('change', update)
    document.addEventListener('fullscreenchange', update)
    return () => {
      mq.removeEventListener('change', update)
      document.removeEventListener('fullscreenchange', update)
    }
  }, [])

  useEffect(() => {
    if (!showDebug) return
    let live = true
    void import('@/lib/devPresets').then(({ DEV_GROUPS }) => {
      if (live) setDevGroups(DEV_GROUPS)
    })
    return () => { live = false }
  }, [showDebug])

  function chooseOrientation(next: OrientationPreference) {
    setOrientation(next)
    storeOrientation(next)
  }

  function handleSignOut() {
    onClose()
    game.signOut()
  }

  function handleReset() {
    if (!confirmReset) { setConfirmReset(true); return }
    onClose()
    game.resetGame()
  }

  function jumpPreset(key: string) {
    const url = new URL(window.location.href)
    url.searchParams.set('preset', key)
    window.location.href = url.toString()
  }

  return (
    <PageSurface
      tray
      className="ops-settings"
      contentClassName="ops-settings__card"
      style={{ inset: 0, position: 'fixed', zIndex: 'var(--ln-z-settings, 130)' as unknown as number }}
      testId="settings-sheet"
      ariaLabel="Settings"
    >
      {showPatchNotes ? (
        <>
          <header className="ops-settings__head">
            <h2 className="ops-settings__page">Patch notes</h2>
            <CloseButton onClick={() => setShowPatchNotes(false)} label="Back" />
          </header>
          <div className="ops-settings__stack ops-settings__stack--notes" data-testid="patch-notes">
            {PATCH_NOTES.map(note => (
              <article key={note.title} className="ops-settings__panel ops-settings__note">
                <h3>{note.title}</h3>
                <ul>
                  {note.lines.map(line => <li key={line}>{line}</li>)}
                </ul>
              </article>
            ))}
          </div>
        </>
      ) : (
        <>
          <header className="ops-settings__head">
            <h2 className="ops-settings__page">Settings</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CloseButton onClick={onClose} />
            </div>
          </header>

          <div className="ops-settings__stack">
            <section>
              <h3 className="ops-settings__label">Display</h3>
              <div className="ops-settings__panel">
                <div className="ops-settings__field ops-settings__field--orient">
                  <div className="ops-settings__copy">
                    <div className="ops-settings__name">Screen orientation</div>
                    <div className="ops-settings__sub" style={{ display: 'block' }}>Lock to portrait or landscape</div>
                  </div>
                  <div className="ln-set-segment ops-settings__choices ops-settings__choices--three" role="group" aria-label="Screen orientation" data-testid="orientation-segment">
                    {ORIENTATION_CHOICES.map(choice => (
                      <button
                        key={choice.id}
                        type="button"
                        className="ln-btn ln-btn--secondary"
                        aria-pressed={orientation === choice.id}
                        onClick={() => chooseOrientation(choice.id)}
                      >
                        {choice.label}
                      </button>
                    ))}
                  </div>
                </div>
                {showFullscreen && (
                  <Row>
                    <div className="ops-settings__copy">
                      <div className="ops-settings__name">Fullscreen</div>
                      <div className="ops-settings__sub">Use the whole screen</div>
                    </div>
                    <button type="button" className="ops-settings__btn ln-btn ln-btn--secondary" onClick={() => { enterFullscreen().catch(() => {}) }}>
                      Enter
                    </button>
                  </Row>
                )}
              </div>
            </section>

            {game.player.placed.length > 0 && !game.player.earthBiomeMoveUsed && <section>
              <h3 className="ops-settings__label">Base landscape</h3>
              <div className="ops-settings__panel">
                <div className="base-biome-move-grid" role="group" aria-label="Choose a new base landscape">
                  {EARTH_BIOMES.map(id => <button key={id} type="button" className="base-biome-option" aria-pressed={moveBiome === id} onClick={() => { setMoveBiome(id); setConfirmMoveBase(false) }}>
                    <img src={biomeLayers(id)[0].src} alt="" draggable={false} />{id}
                  </button>)}
                </div>
                <Row>
                  <div className="ops-settings__copy"><div className="ops-settings__name">Move base</div><div className="ops-settings__sub">Available once</div></div>
                  <button type="button" className={`ops-settings__btn ln-btn ${confirmMoveBase ? 'ln-btn--primary' : 'ln-btn--secondary'}`} onClick={() => {
                    if (!confirmMoveBase) { setConfirmMoveBase(true); return }
                    game.setPlayer(current => ({ ...current, earthBiome: moveBiome, earthBiomeChosenAt: Date.now(), earthBiomeMoveUsed: true }))
                    setConfirmMoveBase(false)
                  }}>{confirmMoveBase ? 'Confirm move' : 'Move'}</button>
                </Row>
              </div>
            </section>}

            <section>
              <h3 className="ops-settings__label">Sky events</h3>
              <div className="ops-settings__panel" data-testid="sky-event-location-settings">
                <label className="ops-settings__field"><span>City</span><select value={skyCity} onChange={event => {
                  const city = SKY_EVENT_CITIES.find(candidate => candidate.city === event.target.value)
                  setSkyCity(event.target.value)
                  if (city) { setSkyLatitude(String(city.latitude)); setSkyTimeZone(city.timeZone) }
                }}><option value="">Manual</option>{SKY_EVENT_CITIES.map(city => <option key={city.city} value={city.city}>{city.city}</option>)}</select></label>
                <label className="ops-settings__field"><span>Coarse latitude</span><input type="number" min="-90" max="90" step="1" value={skyLatitude} onChange={event => { setSkyCity(''); setSkyLatitude(event.target.value) }} /></label>
                <label className="ops-settings__field"><span>Timezone</span><input value={skyTimeZone} onChange={event => { setSkyCity(''); setSkyTimeZone(event.target.value) }} placeholder="Europe/Tallinn" /></label>
                <p className="ops-settings__sub">Only the city, latitude rounded to 1°, and timezone are saved. No longitude or GPS.</p>
                <div className="ops-settings__actions">
                  <button type="button" className="ops-settings__btn ln-btn ln-btn--primary" data-testid="save-sky-event-location" onClick={() => {
                    const next = sanitizePlayerLocation({ city: skyCity || undefined, latitude: Number(skyLatitude), timeZone: skyTimeZone })
                    if (next) game.setPlayer(player => ({ ...player, skyEventLocation: next }))
                  }}>Save</button>
                  <button type="button" className="ops-settings__btn ln-btn ln-btn--secondary" data-testid="clear-sky-event-location" onClick={() => game.setPlayer(player => ({ ...player, skyEventLocation: null }))}>Clear</button>
                </div>
              </div>
            </section>

            {orionidsSkyEarned(game.player) && <section>
              <h3 className="ops-settings__label">Sky</h3>
              <div className="ops-settings__panel">
                <Row>
                  <div className="ops-settings__copy">
                    <div className="ops-settings__name">Orionids in the sky</div>
                    <p className="ops-settings__sub">The Orionids shower falls over your base at night. Cosmetic only.</p>
                  </div>
                  <button type="button" role="switch" aria-checked={orionidsSkyOn(game.player)} className="ops-settings__btn ln-btn ln-btn--secondary" data-testid="orionids-sky-toggle"
                    onClick={() => game.setPlayer(player => ({ ...player, orionidsSkyEffect: !orionidsSkyOn(player) }))}>
                    {orionidsSkyOn(game.player) ? 'On' : 'Off'}
                  </button>
                </Row>
              </div>
            </section>}

            {game.player.explorationUnlocked && <section>
              <h3 className="ops-settings__label">Game</h3>
              <div className="ops-settings__panel">
                <Row>
                  <div className="ops-settings__copy">
                    <div className="ops-settings__name">Mission alerts</div>
                  </div>
                  <div className="ops-settings__alerts">
                    <PushOptIn userId={game.authUserId ?? undefined} />
                  </div>
                </Row>
              </div>
            </section>}

            <section>
              <h3 className="ops-settings__label">Account</h3>
              <div className="ops-settings__panel">
                <Row>
                  <div className="ops-settings__copy">
                    <div className="ops-settings__name">{email ?? 'Signed in'}</div>
                  </div>
                  <button type="button" className="ops-settings__btn ln-btn ln-btn--secondary" onClick={handleSignOut}>Sign out</button>
                </Row>
                <LandnamSyncStatus settings />
              </div>
            </section>

            <section>
              <div className="ops-settings__panel ops-settings__panel--danger">
                <Row>
                  <div className="ops-settings__copy">
                    <div className="ops-settings__name">Reset progress</div>
                    <div className="ops-settings__sub">{confirmReset ? 'This cannot be undone' : 'Erases the saved game'}</div>
                  </div>
                  <button type="button" className="ops-settings__btn ops-settings__btn--danger ln-btn ln-btn--danger" data-testid="reset-progress" onClick={handleReset}>
                    {confirmReset ? 'Confirm: erase all progress' : 'Reset progress'}
                  </button>
                </Row>
              </div>
            </section>


            {showDebug && (
              <section>
                <h3 className="ops-settings__label">Debug</h3>
                <div className="ops-settings__panel">
                  <Row>
                    <div className="ops-settings__copy">
                      <div className="ops-settings__name">My game</div>
                      <div className="ops-settings__sub">Leave the stage preset</div>
                    </div>
                    <button type="button" className="ops-settings__btn ln-btn ln-btn--secondary" onClick={() => { onClose(); window.location.href = '/game' }}>Open</button>
                  </Row>
                  {devGroups.map(group => (
                    <div key={group.label} className="ops-settings__presets">
                      <h4 className="ops-settings__label">{group.label}</h4>
                      <div className="ops-settings__preset-row">
                        {group.shots.map(shot => (
                          <button key={shot.key} type="button" className="ops-settings__preset ln-btn ln-btn--secondary" onClick={() => jumpPreset(shot.key)} title={shot.hint}>
                            {shot.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <button type="button" className="ops-settings__notes-link ln-btn ln-btn--ghost" data-testid="patch-notes-button" onClick={() => setShowPatchNotes(true)}>
              Patch notes
            </button>
          </div>
        </>
      )}
    </PageSurface>
  )
}
