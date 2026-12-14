import { describe, expect, it } from 'vitest'
import { usesTakeOnSurface } from './mission-surface'
import type { MissionPlan } from './mission-planner'

const plan = (zone?: MissionPlan['zone']): MissionPlan => ({ id: 'self-plan-test', targetId: 'moon', work: 'mine', mineral: 'iron', amount: 1, createdAt: 1, ...(zone ? { zone } : {}) })

describe('mission surface routing', () => {
  it('routes zoned mining plans to TakeOn before the generic mining screen', () => {
    expect(usesTakeOnSurface({ customPlan: plan('prime') })).toBe(true)
  })

  it('keeps unzoned mining operations on the ordinary mining screen', () => {
    expect(usesTakeOnSurface({ customPlan: plan() })).toBe(false)
  })
})
