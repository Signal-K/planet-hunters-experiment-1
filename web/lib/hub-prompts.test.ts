// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE } from '@/lib/game-state'
import {
  HUB_PROMPT_POINT_TELESCOPE,
  HUB_PROMPT_TRANSIT_TELESCOPE,
  dismissHubPrompt,
  browserPromptKey,
  readBrowserHubPrompts,
  dismissBrowserHubPrompt,
  isHubPromptDismissed,
  signalPromptKey,
} from './hub-prompts'
import { mergeRemoteState, normalizeState } from './game-state'

function player(overrides: Partial<typeof DEFAULT_STATE.player> = {}) {
  return { ...DEFAULT_STATE.player, ...overrides }
}

describe('hub prompt dismissal', () => {
  it('remembers each signal through reload, stale sync and changes in the ready count', () => {
    const key = signalPromptKey({ kind: 'transit', id: 'candidate-1' })
    const dismissed = dismissHubPrompt(player(), key)
    const saved = normalizeState({ ...DEFAULT_STATE, player: dismissed })
    const merged = mergeRemoteState(saved, DEFAULT_STATE)
    expect(isHubPromptDismissed(merged.player, key)).toBe(true)
    expect(isHubPromptDismissed(merged.player, signalPromptKey({ kind: 'transit', id: 'candidate-2' }))).toBe(false)
    expect(isHubPromptDismissed(merged.player, signalPromptKey({ kind: 'deep-space', id: 'candidate-1' }))).toBe(false)
  })
  it('preserves the pointing dismissal through reload and stale account sync', () => {
    const online = player({ transitSatelliteLaunchedAt: 1 })
    const dismissed = dismissHubPrompt(online, HUB_PROMPT_POINT_TELESCOPE)
    const saved = normalizeState({ ...DEFAULT_STATE, player: dismissed })
    const stale = { ...DEFAULT_STATE, player: online }
    expect(isHubPromptDismissed(online, HUB_PROMPT_POINT_TELESCOPE)).toBe(false)
    expect(isHubPromptDismissed(mergeRemoteState(saved, stale).player, HUB_PROMPT_POINT_TELESCOPE)).toBe(true)
    expect(isHubPromptDismissed(mergeRemoteState(stale, saved).player, HUB_PROMPT_POINT_TELESCOPE)).toBe(true)
  })

  it('keeps a dismissed telescope prompt hidden until the program launches', () => {
    const ready = player({ transitSatelliteLaunchedAt: null })
    const dismissed = dismissHubPrompt(ready, HUB_PROMPT_TRANSIT_TELESCOPE)
    expect(isHubPromptDismissed(dismissed, HUB_PROMPT_TRANSIT_TELESCOPE)).toBe(true)
  })
})

it('keeps browser dismissals across remounts and new candidates without needing account sync', () => {
  localStorage.clear()
  dismissBrowserHubPrompt(signalPromptKey({ kind: 'transit', id: 'old' }))
  expect(readBrowserHubPrompts()).toContain(browserPromptKey(signalPromptKey({ kind: 'deep-space', id: 'new' })))
  dismissBrowserHubPrompt(HUB_PROMPT_POINT_TELESCOPE)
  expect(readBrowserHubPrompts()).toEqual(['signals-ready', HUB_PROMPT_POINT_TELESCOPE])
  localStorage.clear()
})

it('ignores malformed browser dismissal data', () => {
  localStorage.setItem('landnam:dismissed-base-prompts:v1', '{bad')
  expect(readBrowserHubPrompts()).toEqual([])
  localStorage.clear()
})
