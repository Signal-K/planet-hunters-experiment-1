import type { Mission } from '@/lib/data'

/** Zoned landings are TakeOn surface operations, even when their work type is mining. */
export function usesTakeOnSurface(mission: Pick<Mission, 'customPlan'>): boolean {
  return mission.customPlan?.work === 'mine' && !!mission.customPlan.zone
}
