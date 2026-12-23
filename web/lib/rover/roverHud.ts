import type { TakeOnBlockedReason } from '@/components/takeon/TakeOnMount'
import { outpostCargoLabel } from '@/lib/takeon/moonConstruction'
import { mineralFromSolarResource } from '@/lib/takeon/solarMining'

/** The four fixed movement slots. Never reorder or substitute these. */
export const HUD_MOVE_SLOTS = [
  { id: 'up', moveDir: 3, label: 'Move rover up', arrow: '↑' },
  { id: 'left', moveDir: 2, label: 'Move rover left', arrow: '←' },
  { id: 'right', moveDir: 0, label: 'Move rover right', arrow: '→' },
  { id: 'down', moveDir: 1, label: 'Move rover down', arrow: '↓' },
] as const

export type HudMoveId = typeof HUD_MOVE_SLOTS[number]['id']
export type HudMoveDir = typeof HUD_MOVE_SLOTS[number]['moveDir']

/** Order of the persistent secondary menu, before any state-specific action. */
export const HUD_MENU_ORDER = ['back', 'help', 'view', 'cargo'] as const

export interface HudAction {
  id: string
  label: string
  onSelect?: () => void
  disabled?: boolean
  reason?: string
  testId?: string
  busy?: boolean
  ariaLabel?: string
}

export type HudActionSlot = 'C1' | 'C2' | 'C3'

/** At most three contextual controls: C1 primary, C2 secondary, C3 only when needed. */
export function orderContextActions(actions: readonly (HudAction | null | undefined)[]): Array<HudAction & { slot: HudActionSlot }> {
  const slots: HudActionSlot[] = ['C1', 'C2', 'C3']
  return actions.filter((action): action is HudAction => !!action).slice(0, 3).map((action, index) => ({ ...action, slot: slots[index] }))
}

export function blockedMoveMessage(reason: TakeOnBlockedReason | string | null | undefined): string {
  switch (reason) {
    case 'cliff': return 'Cliff ahead — pick another direction.'
    case 'edge': return 'Edge of the field — pick another direction.'
    case 'battery': return 'Battery too low to move — wait for solar recharge.'
    case 'busy': return 'Rover is busy — wait until it stops.'
    default: return 'That tile cannot be reached — pick another direction.'
  }
}

export function holdResourceLabel(resource: string, deliveredOnly = false): string {
  const mineral = mineralFromSolarResource(resource)
  if (mineral) return mineral.charAt(0).toUpperCase() + mineral.slice(1)
  const label = outpostCargoLabel(resource, deliveredOnly)
  return label.charAt(0).toUpperCase() + label.slice(1)
}

const SHORT_LABELS: Record<string, string> = {
  'iron-plate': 'Al', aluminium: 'Al', silica: 'Si', silicon: 'Si', titanium: 'Ni', nickel: 'Ni', glass: 'Gl',
  stone: 'St', iron: 'Fe', regolith: 'Rg', ice: 'Ic', copper: 'Cu', crystal: 'Cr', sulfur: 'Su', water: 'Wa',
}
const TONES: Record<string, string> = {
  'iron-plate': '#9db8d2', aluminium: '#9db8d2', silica: '#e0ad5a', silicon: '#e0ad5a', titanium: '#9cbc9a', nickel: '#9cbc9a',
  glass: '#7ad7e8', stone: '#aab4c0', iron: '#cf8d6c', regolith: '#b7a796', ice: '#bfe8f5', copper: '#d08a64',
  crystal: '#8fe0c8', sulfur: '#d7cf6b', water: '#6fb2de',
}

export function resourceShortLabel(resource: string, label = holdResourceLabel(resource)): string {
  const mineral = mineralFromSolarResource(resource)
  const key = mineral ?? resource
  return SHORT_LABELS[key] ?? label.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase()
}

export function resourceTone(resource: string): string {
  const mineral = mineralFromSolarResource(resource)
  return TONES[mineral ?? resource] ?? '#9bb1c7'
}

export interface HudResourceItem { id: string; label: string; short: string; tone: string; amount: number }

export function holdResourceItems(cargo: Record<string, number | undefined> | null | undefined, deliveredOnly = false): HudResourceItem[] {
  return Object.entries(cargo ?? {})
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0)
    .map(([id, amount]) => {
      const label = holdResourceLabel(id, deliveredOnly)
      return { id, label, short: resourceShortLabel(id, label), tone: resourceTone(id), amount }
    })
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label))
}

export function holdUnits(cargo: Record<string, number | undefined> | null | undefined): number {
  return Object.values(cargo ?? {}).reduce<number>((sum, amount) => sum + (typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? amount : 0), 0)
}
