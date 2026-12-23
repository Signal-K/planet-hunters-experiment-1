// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RoverHud, { type RoverHudProps } from './RoverHud'

beforeEach(() => {
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => cb(performance.now()), 0))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id))
})
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = '' })

function baseProps(overrides: Partial<RoverHudProps> = {}): RoverHudProps {
  const onMove = vi.fn()
  return {
    label: 'Test stage',
    title: 'Test · Moon',
    lamp: 'on',
    steps: [
      { id: 'one', label: 'Frame', state: 'active', value: 'placing' },
      { id: 'two', label: 'Habitat', state: 'wait', value: 'wait' },
    ],
    stepsTestId: 'test-steps',
    status: 'Ready to build',
    statusTestId: 'test-status',
    save: { state: 'saved', testId: 'test-save' },
    menu: {
      backLabel: 'Back',
      onBack: vi.fn(),
      backTestId: 'test-back',
      onToggleView: vi.fn(),
      help: <p>Help content here</p>,
      cargo: <p>Cargo breakdown here</p>,
      extra: [{ id: 'site', label: 'Open site construction', onSelect: vi.fn(), testId: 'test-extra' }],
    },
    minimap: <div data-testid="test-minimap">map</div>,
    movement: { onMove },
    resources: {
      label: 'Rover hold',
      used: 9,
      capacity: 10,
      testId: 'test-resources',
      items: [
        { id: 'iron-plate', label: 'Aluminium', short: 'Al', tone: '#9db8d2', amount: 4 },
        { id: 'glass', label: 'Glass', short: 'Gl', tone: '#7ad7e8', amount: 1 },
      ],
    },
    context: {
      anchor: { x: 11, y: 10 },
      project: () => ({ x: 220, y: 300 }),
      actions: [
        { id: 'begin', label: 'Begin construction', testId: 'action-begin', onSelect: vi.fn() },
        { id: 'blocked', label: 'Await parts', testId: 'action-await', disabled: true, reason: 'Unload the kit first.' },
      ],
      status: 'Kit ready.',
      statusTestId: 'test-context-status',
    },
    children: <canvas data-testid="test-canvas" />,
    ...overrides,
  }
}

function mount(props: RoverHudProps): { host: HTMLElement; root: Root } {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(<RoverHud {...props} />))
  return { host, root }
}

describe('shared RoverHud', () => {
  it('keeps exactly four fixed movement slots with their D-pad semantics in every state', () => {
    const onMove = vi.fn()
    const { host, root } = mount(baseProps({ movement: { onMove, note: 'Cliff ahead.' } }))
    for (const id of ['up', 'left', 'right', 'down']) expect(host.querySelector(`[data-testid="move-${id}"]`)).toBeTruthy()
    expect([...host.querySelectorAll('[data-testid="hud-dpad"] button')].map(button => button.getAttribute('data-dir'))).toEqual(['up', 'left', 'right', 'down'])
    for (const [id, dir] of [['up', 3], ['left', 2], ['right', 0], ['down', 1]] as const) {
      act(() => host.querySelector<HTMLButtonElement>(`[data-testid="move-${id}"]`)!.click())
      expect(onMove).toHaveBeenLastCalledWith(dir)
    }
    expect(host.querySelector<HTMLButtonElement>('[data-testid="move-up"]')!.disabled).toBe(false)
    act(() => root.render(<RoverHud {...baseProps({ movement: { disabled: true, reason: 'Saving the field before leaving…' } })} />))
    for (const id of ['up', 'left', 'right', 'down']) expect(host.querySelector<HTMLButtonElement>(`[data-testid="move-${id}"]`)!.disabled).toBe(true)
    expect(host.textContent).toContain('Saving the field before leaving…')
    act(() => root.unmount())
  })

  it('shows at most three contextual actions with the primary first and reasons in place', async () => {
    const onSelect = vi.fn()
    const props = baseProps({
      context: {
        anchor: { x: 11, y: 10 },
        project: () => ({ x: 200, y: 260 }),
        actions: [
          { id: 'a', label: 'Drill', testId: 'ctx-a', onSelect },
          { id: 'b', label: 'Return to ship', testId: 'ctx-b', onSelect },
          { id: 'c', label: 'Store cargo', testId: 'ctx-c', onSelect },
          { id: 'd', label: 'Fourth action', testId: 'ctx-d', onSelect },
          { id: 'e', label: 'Unavailable action', testId: 'ctx-e', disabled: true, reason: 'Hold is full.' },
        ],
        status: 'Drilling here.',
      },
    })
    const { host, root } = mount(props)
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('[data-testid="context-actions"] button')]
    expect(buttons.map(button => [button.getAttribute('data-slot'), button.textContent])).toEqual([
      ['C1', 'Drill'],
      ['C2', 'Return to ship'],
      ['C3', 'Store cargo'],
    ])
    expect(host.querySelector('[data-testid="ctx-d"]')).toBeNull()
    expect(buttons[0].disabled).toBe(false)
    act(() => buttons[0].click())
    expect(onSelect).toHaveBeenCalledTimes(1)

    act(() => root.render(<RoverHud {...baseProps({
      context: {
        actions: [{ id: 'no', label: 'Power Habitat', testId: 'ctx-no', disabled: true, reason: 'Place the solar array within 5 tiles first.' }],
        status: 'Solar array is out of range.',
      },
    })} />))
    const disabled = host.querySelector<HTMLButtonElement>('[data-testid="ctx-no"]')!
    expect(disabled.disabled).toBe(true)
    expect(disabled.getAttribute('data-slot')).toBe('C1')
    expect(host.textContent).toContain('Place the solar array within 5 tiles first.')
    // No projection is available: actions stay visible rather than disappearing.
    await act(async () => { await new Promise(resolve => window.setTimeout(resolve, 30)) })
    const cluster = host.querySelector<HTMLElement>('[data-testid="context-actions"]')!
    expect(cluster.style.opacity).toBe('1')
    // Without a target anchor no false marker is drawn; actions remain reachable.
    expect(host.querySelector('[data-testid="context-marker"]')).toBeNull()
    act(() => root.unmount())
  })

  it('keeps the normal scene to at most eight actionable controls and keeps the menu ordered', () => {
    const onBack = vi.fn()
    const onToggleView = vi.fn()
    const onExtra = vi.fn()
    const props = baseProps({
      menu: {
        backLabel: 'Back', onBack, backTestId: 'test-back', onToggleView, help: <p>Help content here</p>, cargo: <p>Cargo breakdown here</p>,
        extra: [{ id: 'site', label: 'Open site construction', onSelect: onExtra, testId: 'test-extra' }],
      },
    })
    const { host, root } = mount(props)
    // Four movement, one menu, up to three context actions.
    expect(host.querySelectorAll('button')).toHaveLength(7)
    expect(host.querySelectorAll('button').length).toBeLessThanOrEqual(8)
    expect(host.querySelector('[data-testid="hud-menu-panel"]')).toBeNull()

    const menu = host.querySelector<HTMLButtonElement>('[data-testid="hud-menu"]')!
    expect(menu.getAttribute('aria-expanded')).toBe('false')
    act(() => menu.click())
    expect(menu.getAttribute('aria-expanded')).toBe('true')
    const entries = [...host.querySelectorAll<HTMLButtonElement>('[data-testid="hud-menu-panel"] button')].map(button => button.textContent)
    expect(entries).toEqual(['Back', 'Help', 'Change view', 'Cargo', 'Open site construction'])

    act(() => host.querySelector<HTMLButtonElement>('[data-testid="hud-menu-help"]')!.click())
    expect(host.querySelector('[data-testid="hud-menu-help-panel"]')?.textContent).toContain('Help content here')
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="hud-menu-cargo"]')!.click())
    expect(host.querySelector('[data-testid="hud-menu-cargo-panel"]')?.textContent).toContain('Cargo breakdown here')
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="hud-menu-view"]')!.click())
    expect(onToggleView).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[data-testid="hud-menu-panel"]')).toBeNull()

    act(() => host.querySelector<HTMLButtonElement>('[data-testid="hud-menu"]')!.click())
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="test-extra"]')!.click())
    expect(onExtra).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[data-testid="hud-menu-panel"]')).toBeNull()

    act(() => host.querySelector<HTMLButtonElement>('[data-testid="hud-menu"]')!.click())
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="test-back"]')!.click())
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[data-testid="hud-menu-panel"]')).toBeNull()

    // Escape closes the menu and leaves focus on the single menu button.
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="hud-menu"]')!.click())
    expect(host.querySelector('[data-testid="hud-menu-panel"]')).toBeTruthy()
    expect(document.activeElement).not.toBe(menu)
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(host.querySelector('[data-testid="hud-menu-panel"]')).toBeNull()
    expect(document.activeElement).toBe(menu)
    act(() => root.unmount())
  })

  it('renders the world marker, anchored actions, minimap, progress, save state and hold readout', async () => {
    const { host, root } = mount(baseProps())
    await act(async () => { await new Promise(resolve => window.setTimeout(resolve, 30)) })
    expect(host.querySelector('[data-testid="test-canvas"]')).toBeTruthy()
    expect(host.querySelector('[data-testid="test-minimap"]')).toBeTruthy()
    expect(host.querySelector('[data-testid="test-steps"]')?.textContent).toContain('Frame')
    expect(host.querySelector('[data-testid="test-status"]')?.textContent).toBe('Ready to build')
    expect(host.querySelector('[data-testid="test-save"]')?.textContent).toBe('Saved')
    expect(host.querySelector('[data-testid="test-resources"]')?.textContent).toContain('9/10')
    expect(host.querySelector('[data-testid="test-resources"]')?.textContent).toContain('Al')
    expect(host.querySelector('[data-testid="context-marker"]')?.getAttribute('data-tone')).toBe('target')
    expect(host.querySelector<HTMLElement>('[data-testid="context-marker"]')!.style.opacity).toBe('1')
    expect(host.querySelector<HTMLElement>('[data-testid="context-marker"]')!.style.transform).toContain('translate3d(220px, 300px')
    expect(host.querySelector<HTMLElement>('[data-testid="context-actions"]')!.style.opacity).toBe('1')
    expect(host.querySelector('[data-testid="test-context-status"]')?.textContent).toBe('Kit ready.')
    // The menu button is the sole secondary-menu trigger and exposes its state.
    expect(host.querySelector('[data-testid="hud-menu"]')?.getAttribute('aria-haspopup')).toBe('true')
    act(() => root.unmount())
  })
})
