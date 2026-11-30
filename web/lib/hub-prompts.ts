import type { Player } from '@/lib/game-types'

export const HUB_PROMPT_TRANSIT_TELESCOPE = 'transit-telescope'

export const HUB_PROMPT_POINT_TELESCOPE = 'point-telescope'

export type HubPromptKey = typeof HUB_PROMPT_TRANSIT_TELESCOPE | typeof HUB_PROMPT_POINT_TELESCOPE | `signal:${string}:${string}`

/** Identity follows the candidate, not its position or the changing ready count. */
export function signalPromptKey(signal: { kind: string; id: string }): HubPromptKey {
  return `signal:${signal.kind}:${signal.id}`
}

export function isHubPromptDismissed(
  player: Pick<Player, 'dismissedHubPrompts' | 'transitSatelliteLaunchedAt'>,
  key: HubPromptKey,
): boolean {
  const dismissedAt = player.dismissedHubPrompts?.[key]
  if (dismissedAt == null) return false
  return dismissedAt >= hubPromptValue(key, player)
}

export function dismissHubPrompt(player: Player, key: HubPromptKey): Player {
  return {
    ...player,
    dismissedHubPrompts: {
      ...(player.dismissedHubPrompts ?? {}),
      [key]: hubPromptValue(key, player),
    },
  }
}

function hubPromptValue(key: HubPromptKey, player: Pick<Player, 'transitSatelliteLaunchedAt'>): number {
  return key === HUB_PROMPT_TRANSIT_TELESCOPE && player.transitSatelliteLaunchedAt ? 0 : 1
}

const BROWSER_PROMPTS_KEY = 'landnam:dismissed-base-prompts:v1'

/** Candidate IDs rotate; dismissing the introduction keeps that prompt type quiet. */
export function browserPromptKey(key: HubPromptKey): string {
  return key.startsWith('signal:') ? 'signals-ready' : key
}

export function readBrowserHubPrompts(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(BROWSER_PROMPTS_KEY) ?? '[]')
    return Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string') : []
  } catch { return [] }
}

export function dismissBrowserHubPrompt(key: HubPromptKey): string[] {
  const keys = [...new Set([...readBrowserHubPrompts(), browserPromptKey(key)])]
  try { localStorage.setItem(BROWSER_PROMPTS_KEY, JSON.stringify(keys)) } catch { /* Storage may be disabled. */ }
  return keys
}
