// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LAUNCH_COMPLETE_MS, LaunchSequenceCanvas } from './LaunchSequenceCanvas'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('LaunchSequenceCanvas', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.useFakeTimers()
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.useRealTimers()
  })

  it('holds ignition through launch before completing', async () => {
    const done = vi.fn()
    await act(async () => {
      root = createRoot(container)
      root.render(<LaunchSequenceCanvas rocketName="Explorer" rocketImage="/rocket.png" targetName="Moon" onComplete={done} />)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(container.querySelector('canvas')).not.toBeNull()
    expect(container.querySelector('[data-testid="launch-starfield"]')).not.toBeNull()
    expect(container.textContent).toContain('Moon')
    expect(container.querySelector('[data-phase="countdown"]')).not.toBeNull()
    const ignition = container.querySelector('[data-testid="hold-ignition"]') as HTMLButtonElement
    ignition.setPointerCapture = vi.fn()
    await act(async () => { ignition.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
    await act(async () => { await vi.advanceTimersByTimeAsync(2_500) })
    expect(container.querySelector('[data-phase="ascent"]')).not.toBeNull()
    expect(Number((container.querySelector('[data-testid="launch-fade"]') as HTMLElement).style.opacity)).toBe(0)
    expect(done).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(LAUNCH_COMPLETE_MS) })
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('cancels an interrupted hold without launching', async () => {
    const done = vi.fn()
    await act(async () => {
      root = createRoot(container)
      root.render(<LaunchSequenceCanvas rocketName="Explorer" rocketImage="/rocket.png" targetName="Moon" onComplete={done} />)
    })
    const ignition = container.querySelector('[data-testid="hold-ignition"]') as HTMLButtonElement
    ignition.setPointerCapture = vi.fn()
    await act(async () => { ignition.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    await act(async () => { ignition.dispatchEvent(new Event('pointercancel', { bubbles: true })) })
    await act(async () => { await vi.advanceTimersByTimeAsync(LAUNCH_COMPLETE_MS) })
    expect(done).not.toHaveBeenCalled()
    expect(container.querySelector('[data-phase="countdown"]')).not.toBeNull()
  })
})
