import type { Target } from '@/lib/data/types'

/** Player navigation is intentionally limited to inner-system planets. */
export function isInnerSystemDestination(target: Pick<Target, 'type' | 'orbit' | 'id'> | null | undefined): target is Target {
  return !!target && target.type === 'planet' && target.orbit <= 4 && !target.id.startsWith('earth-orbit-')
}

export function innerSystemDestination(targetId: string | null | undefined, targets: readonly Target[]): Target | null {
  if (!targetId) return null
  const target = targets.find(item => item.id === targetId)
  return isInnerSystemDestination(target) ? target : null
}
