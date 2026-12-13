// A one-visit handoff, like mission-board-nav: browsing evidence never changes a saved run.
export type MiningPlanSelection = { targetId: string; mineral: string; work?: 'survey' }
let pending: MiningPlanSelection | null = null


export function pendingMiningPlan(): MiningPlanSelection | null { return pending }
export function clearMiningPlan(): void { pending = null }


let probeTarget: string | null = null
