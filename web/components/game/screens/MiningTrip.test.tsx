// @vitest-environment jsdom
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { MINERAL_META, TARGETS } from '@/lib/data'
import MiningTrip from './MiningTrip'

let collect: (mineral: string) => void
vi.mock('./MiningCanvas', () => ({ default: (props: { onCollect: (mineral: string) => void; onReady: () => void }) => {
  collect = props.onCollect
  useEffect(() => { props.onReady() }, [])
  return null
} }))

describe('mining trip', () => {
  it('returns the mixed haul when the hold fills and persists the collected cargo', async () => {
    const host = document.createElement('div'), root = createRoot(host), onComplete = vi.fn(), onPersist = vi.fn()
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    await act(async () => root.render(<MiningTrip target={TARGETS[0]} minerals={MINERAL_META} rocketImageSrc="/ship.png" capacity={2} laserTier={1} onPersist={onPersist} onBack={() => {}} onComplete={onComplete} />))
    await act(async () => collect('iron'))
    expect(onComplete).not.toHaveBeenCalled()
    await act(async () => collect('nickel'))
    expect(onPersist).toHaveBeenLastCalledWith({ iron: 1, nickel: 1 }, 80)
    expect(onComplete).toHaveBeenCalledOnce()
    expect(onComplete).toHaveBeenCalledWith({ iron: 1, nickel: 1 })
    await act(async () => root.unmount())
  })
  it('returns the saved haul when the laser is empty', async () => {
    const host = document.createElement('div'), root = createRoot(host), onComplete = vi.fn()
    await act(async () => root.render(<MiningTrip target={TARGETS[0]} minerals={MINERAL_META} rocketImageSrc="/ship.png" capacity={6} laserTier={1} initialCargo={{ iron: 1 }} initialCharges={0} onPersist={() => {}} onBack={() => {}} onComplete={onComplete} />))
    expect(onComplete).toHaveBeenCalledWith({ iron: 1 })
    await act(async () => root.unmount())
  })
})
