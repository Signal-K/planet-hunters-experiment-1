// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { MiningDPad } from './MiningControls'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('steering pad', () => {
  it('holds a direction until the pointer is released or cancelled, and supports keyboard activation', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const speed = vi.fn()
    act(() => root.render(<MiningDPad onAltitude={() => {}} onSpeed={speed} />))
    const right = container.querySelector('[data-testid="mining-dpad-right"]') as HTMLButtonElement
    right.setPointerCapture = vi.fn()
    act(() => { right.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true })) })
    expect(speed).toHaveBeenLastCalledWith(1)
    act(() => { right.dispatchEvent(new Event('pointercancel', { bubbles: true })) })
    expect(speed).toHaveBeenLastCalledWith(0)
    act(() => { right.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })) })
    expect(speed).toHaveBeenLastCalledWith(1)
    act(() => { right.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true, cancelable: true })) })
    expect(speed).toHaveBeenLastCalledWith(0)
    act(() => root.unmount())
    container.remove()
  })
})
