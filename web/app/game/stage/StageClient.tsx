'use client'

import '@/lib/devClock'
import { useEffect, useRef, useState } from 'react'
import { GameProvider, useGame } from '@/game-context'
import { ScreenContent } from '@/components/game/GameScreenRouter'
import OrionidsShowerChrome from '@/components/game/orionids/OrionidsShowerChrome'
import { LOCATION_SCREENS, type Screen } from '@/lib/game-types'
import SuiteHopRail from '@/components/game/SuiteHopRail'
import DevShortcuts from '@/components/dev/DevShortcuts'
import FlightPlan from '@/components/game/FlightPlan'
import { currentTrainingTry } from '@/lib/systems/FlightPlanSystem'
import { trainingTryStep } from '@/lib/data/tutorial'
import { HubWorldBackground } from '@/components/game/hub/HubWorldBackground'
import SettingsSheet from '@/components/game/SettingsSheet'
import FriendsSheet from '@/components/game/FriendsSheet'
import LandnamSyncStatus from '@/components/game/LandnamSyncStatus'
import { OPEN_FRIENDS_EVENT, OPEN_SETTINGS_EVENT } from '@/lib/mining/openChrome'
import { SANDBOX_NOW, isSandboxName } from '@/lib/sandbox'
import { HUB_PROMPT_TRANSIT_TELESCOPE } from '@/lib/hub-prompts'
import SolarVisualFixture from './solar-visual/SolarVisualFixture'
import { requestMissionBoardEvent } from '@/lib/mission-board-nav'

// In the sandbox the base shows the scene, not the player's situation: no clock, no balance, no cargo count.
// `?hud=1` brings them back for a look at how the chrome sits over the scene.
const SANDBOX_CSS = `
[data-stage-sandbox="true"] [data-testid="hub-clock-widget"],
[data-stage-sandbox="true"] [data-testid="hub-francs-chip"],
`

interface StageMode {
  /** The scene stands on its own: no campaign, no real date, no follow-ups (lib/sandbox.ts). */
  sandbox: boolean
  /** The Orionids event is a thing a scene can show on request; otherwise it only appears in its real window. */
  shower: boolean
  hud: boolean
  playtest: boolean
}

// Minimal shell: same wrapper classes as the live game so CSS matches, but none
// of the loop machinery (Flight Plan, auth gate, tickers, sync, analytics).
function Stage() {
  const game = useGame()
  const patched = useRef(false)
  // Decided in the first effect, which runs before any screen mounts, so a screen never sees the real date first.
  const [mode, setMode] = useState<StageMode | null>(null)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const sandbox = isSandboxName(params.get('preset'))
    const shower = params.get('shower') === '1'
    const w = window as unknown as { __LANDNAM_DEV_NOW?: number; __LANDNAM_FORCE_ORIONIDS?: boolean; __LANDNAM_STAGE_FEED?: boolean }
    // The stage has no sign-in, so the instrument feeds answer from fixed records (lib/stage-feed.ts). ?feed=off shows the empty feed.
    w.__LANDNAM_STAGE_FEED = params.get('playtest') !== '1' && params.get('feed') !== 'off'
    if (sandbox) {
      w.__LANDNAM_DEV_NOW = SANDBOX_NOW
      // Every screen's first-visit help sheet (ln-help-seen:<topic>) counts as seen. Nothing is written, so it never reaches the real game.
      const read = Storage.prototype.getItem
      Storage.prototype.getItem = function (this: Storage, key: string): string | null {
        return key.startsWith('ln-help-seen:') ? '1' : read.call(this, key)
      }
    }
    const preset = params.get('preset')
    if (preset === 'ui-map-live-event' || preset === 'ui-map-event-expired') {
      w.__LANDNAM_DEV_NOW = Date.parse(preset === 'ui-map-live-event' ? '2026-11-17T12:00:00Z' : '2026-12-01T12:00:00Z')
    }
    if (sandbox && shower) w.__LANDNAM_FORCE_ORIONIDS = true
    setMode({ sandbox, shower, hud: params.get('hud') === '1', playtest: params.get('playtest') === '1' })
  }, [])

  useEffect(() => {
    if (!game.hydrated || patched.current) return
    patched.current = true
    const params = new URLSearchParams(window.location.search)
    const flowCheck = params.get('t') === 'orionids-flow-check' || params.get('preset') === 'ui-orionids-ready'
    const raw = params.get('patch')
    // Hub follow-up prompts ("Build a control station", "Launch a space telescope") are campaign nudges, not part of
    // the scene being built. Every stage preset keeps them dismissed unless `&prompts=1` asks to see them.
    if (params.get('prompts') !== '1') {
      game.setPlayer(player => ({
        ...player,
        dismissedHubPrompts: { ...player.dismissedHubPrompts, [HUB_PROMPT_TRANSIT_TELESCOPE]: 1_000_000_000 },
      }))
    }
    if (flowCheck) {
      // The followable Orionids check starts after the field guide. It remains
      // a preview-only patch, so a clean campaign or saved account is untouched.
      game.setPlayer(player => ({
        ...player,
        missionsDone: Math.max(player.missionsDone, 3),
        explorationUnlocked: true,
        fireballSpotter: { readAt: 1, passedAt: 1 },
        orionidsEventStage: 0,
      }))
      requestMissionBoardEvent('orionids-2026')
      game.setMissionId(null)
      game.setTargetId(null)
      game.setScreenFromUrl('missions')
    }
    // ?target=<id> swaps the fixture's destination (check one scene against another body).
    const targetOverride = params.get('target')
    if (targetOverride) game.setTargetId(targetOverride)
    if (!raw) return
    try {
      const patch = JSON.parse(raw)
      game.setPlayer(p => ({ ...p, ...patch }))
    } catch { /* bad patch JSON: render the unpatched fixture */ }
  }, [game, game.hydrated])

  // ?click=testid1,testid2 clicks those [data-testid] elements in order once the screen has mounted,
  // so a post-action state (e.g. a resolved debrief) can be rendered without playing the loop.
  useEffect(() => {
    if (!game.hydrated) return
    const ids = (new URLSearchParams(window.location.search).get('click') ?? '').split(',').filter(Boolean)
    if (!ids.length) return
    let cancelled = false
    ;(async () => {
      for (const id of ids) {
        for (let i = 0; i < 40 && !cancelled; i++) {
          const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
          if (el) { el.click(); break }
          await new Promise(r => setTimeout(r, 150))
        }
        await new Promise(r => setTimeout(r, 400))
      }
      document.querySelectorAll<HTMLElement>('.screen-scroll').forEach(el => { el.scrollTop = 0 })
    })()
    return () => { cancelled = true }
  }, [game.hydrated])

  // ?chrome=1 mounts the Base overlays (DEV badge, Friends, Hub, suite rail) so their overlaps can be checked.
  const [chrome, setChrome] = useState(false)
  const [signed, setSigned] = useState(false)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setChrome(params.get('chrome') === '1')
    setSigned(params.get('signed') === '1')
  }, [])
  // ?plan=1 mounts the live Flight Plan strip (same step lookup as the live shell) so an objective can be asserted.
  const [plan, setPlan] = useState(false)
  useEffect(() => { setPlan(new URLSearchParams(window.location.search).get('plan') === '1') }, [])
  const [settingsOpen, setSettingsOpen] = useState(false)
  useEffect(() => {
    const open = () => setSettingsOpen(true)
    window.addEventListener(OPEN_SETTINGS_EVENT, open)
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, open)
  }, [])
  const [friendsOpen, setFriendsOpen] = useState(false)
  useEffect(() => {
    const open = () => setFriendsOpen(true)
    window.addEventListener(OPEN_FRIENDS_EVENT, open)
    return () => window.removeEventListener(OPEN_FRIENDS_EVENT, open)
  }, [])
  const activeTry = currentTrainingTry(game.player.flightPlan)
  const planStep = plan && activeTry
    ? trainingTryStep(activeTry, game.screen)
    : undefined
  const immersive = LOCATION_SCREENS.has(game.screen as Screen)

  return (
    <main className="game-stage" aria-label="Landnam stage" data-stage-ready={game.hydrated && mode ? 'true' : 'false'} data-stage-screen={game.screen} data-stage-sandbox={mode?.sandbox ? 'true' : 'false'}>
      {mode?.playtest && <div style={{ position: 'fixed', zIndex: 1000, top: 'max(8px, env(safe-area-inset-top))', left: 'max(8px, env(safe-area-inset-left))', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 999, color: '#e8f4fa', background: 'rgba(10, 27, 43, .88)', border: '1px solid rgba(205, 230, 241, .35)', font: '600 14px/1 system-ui, sans-serif' }}>
        <span>STAGING · local save</span>
        <button type="button" aria-label="Reset local staging playthrough" title="Reset local staging playthrough" onClick={() => { localStorage.removeItem('landnam-staging-playtest-local-v1'); window.location.assign('/game/stage?playtest=1') }} style={{ width: 44, height: 44, borderRadius: 999, border: '1px solid rgba(205, 230, 241, .45)', background: 'transparent', color: 'inherit', fontSize: 18, cursor: 'pointer' }}>↺</button>
      </div>}
      {mode?.sandbox && !mode.hud && <style>{SANDBOX_CSS}</style>}
      {!immersive && (
        <div className="game-stage-backdrop" aria-hidden="true" style={{ position: 'absolute', inset: 0, zIndex: 0, overflow: 'hidden' }}>
          <HubWorldBackground phase="day" />
        </div>
      )}
      <div className={`portrait-canvas ${immersive ? 'portrait-canvas--full-page' : ''} ${game.screen === 'mining' ? 'portrait-canvas--mining' : ''}`}>
        <div className="game-stage-main">
          {mode && (!mode.sandbox || mode.shower) && <OrionidsShowerChrome />}
              {chrome && (
            <>
              <DevShortcuts />
            </>
          )}
          <div className="game-screen-area">
            {game.hydrated && mode && <ScreenContent screen={game.screen} game={game} onboardingActive={false} />}
          </div>
          <div className="flight-plan-slot" data-testid="flight-plan-slot">
            {planStep && <FlightPlan key={planStep.id} stepIndex={['mining', 'scan', 'part'].indexOf(planStep.try)} step={planStep} total={3} onSkip={() => {}} />}
          </div>
        </div>
      </div>
      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} />}
      {friendsOpen && <FriendsSheet onClose={() => setFriendsOpen(false)} />}
      {/* ?signed=1 also shows the signed-in sync chip where it lands on this scene. */}
      {signed && <LandnamSyncStatus preview />}
    </main>
  )
}

export default function StageClient() {
  const [solarReview, setSolarReview] = useState<boolean | null>(null)
  useEffect(() => { setSolarReview(new URLSearchParams(window.location.search).get('preset')?.replace(/^sandbox:/, '') === 'solar-visual') }, [])
  if (solarReview === null) return null
  if (solarReview) return <SolarVisualFixture />
  return <GameProvider urlSync={false}><Stage /></GameProvider>
}
