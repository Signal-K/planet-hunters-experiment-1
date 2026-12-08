// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_STATE } from '@/lib/game-state'
import { MINERAL_META, MISSIONS } from '@/lib/data'
import HomecomingScreen from './HomecomingScreen'

vi.mock('./HubScreen', () => ({ default: () => <div data-testid="base" /> }))

describe('return to Earth', () => {
  it('finishes landing without a cargo sheet when the hold is empty', async () => {
    const host = document.createElement('div'), root = createRoot(host), onLanded = vi.fn(), onConfirm = vi.fn()
    ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    await act(async () => root.render(<HomecomingScreen player={DEFAULT_STATE.player} mission={MISSIONS[0]} cargo={{}} minerals={MINERAL_META} rocketImageSrc="/rocket.png" landed onLanded={onLanded} onConfirm={onConfirm} />))
    expect(onLanded).toHaveBeenCalledOnce()
    expect(onConfirm).not.toHaveBeenCalled()
    expect(host.querySelector('[data-testid="delivery-sheet"]')).toBeNull()
    await act(async () => root.unmount())
  })
  it('keeps the cargo sheet for a returned haul', async () => {
    const host = document.createElement('div'), root = createRoot(host), onLanded = vi.fn()
    await act(async () => root.render(<HomecomingScreen player={DEFAULT_STATE.player} mission={MISSIONS[0]} cargo={{ iron: 1 }} minerals={MINERAL_META} rocketImageSrc="/rocket.png" landed onLanded={onLanded} onConfirm={() => {}} />))
    expect(onLanded).not.toHaveBeenCalled()
    expect(host.querySelector('[data-testid="delivery-sheet"]')).not.toBeNull()
    await act(async () => root.unmount())
  })
  it('sells a haul without a silo and settles immediately when confirmed', async () => {
    const host = document.createElement('div'), root = createRoot(host), onConfirm = vi.fn()
    await act(async () => root.render(<HomecomingScreen player={{ ...DEFAULT_STATE.player, placed: [] }} mission={MISSIONS[0]} cargo={{ iron: 2 }} minerals={MINERAL_META} rocketImageSrc="/rocket.png" landed onLanded={() => {}} onConfirm={onConfirm} />))
    expect(host.querySelector('[data-testid="split-iron-market"]')?.textContent).toBe('2')
    await act(async () => (host.querySelector('[data-testid="delivery-confirm"]') as HTMLButtonElement).click())
    expect(onConfirm).toHaveBeenCalledOnce()
    expect(onConfirm.mock.calls[0][0].iron.market).toBe(2)
    await act(async () => root.unmount())
  })

  it('offers to sell the whole haul when the silo is full', async () => {
    const host = document.createElement('div'), root = createRoot(host), onConfirm = vi.fn()
    const player = { ...DEFAULT_STATE.player, storageBonus: 1, stash: { iron: 1000, nickel: 2 } }
    await act(async () => root.render(<HomecomingScreen player={player} mission={{ ...MISSIONS[0], client: undefined }} cargo={{ nickel: 2 }} minerals={MINERAL_META} rocketImageSrc="/rocket.png" landed onLanded={() => {}} onConfirm={onConfirm} />))
    expect(host.querySelector('[data-testid="split-nickel-market"]')?.textContent).toBe('2')
    expect((host.querySelector('[data-testid="delivery-confirm"]') as HTMLButtonElement).disabled).toBe(false)
    await act(async () => (host.querySelector('[data-testid="delivery-confirm"]') as HTMLButtonElement).click())
    expect(onConfirm.mock.calls[0][0].nickel.market).toBe(2)
    await act(async () => root.unmount())
  })

})
