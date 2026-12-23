import { describe, expect, it, vi } from 'vitest'
import {
  HUD_MENU_ORDER,
  HUD_MOVE_SLOTS,
  blockedMoveMessage,
  holdResourceItems,
  holdResourceLabel,
  holdUnits,
  orderContextActions,
  resourceShortLabel,
  resourceTone,
} from './roverHud'

describe('shared rover HUD rules', () => {
  it('locks the four movement slots to one D-pad order and direction map', () => {
    expect(HUD_MOVE_SLOTS.map(slot => [slot.id, slot.moveDir, slot.arrow])).toEqual([
      ['up', 3, '↑'],
      ['left', 2, '←'],
      ['right', 0, '→'],
      ['down', 1, '↓'],
    ])
    expect(HUD_MOVE_SLOTS.map(slot => slot.label)).toEqual(['Move rover up', 'Move rover left', 'Move rover right', 'Move rover down'])
  })

  it('keeps the secondary menu order fixed', () => {
    expect(HUD_MENU_ORDER).toEqual(['back', 'help', 'view', 'cargo'])
  })

  it('shows at most three context actions in C1, C2, C3 order and drops gaps', () => {
    const onSelect = vi.fn()
    const ordered = orderContextActions([
      null,
      { id: 'drill', label: 'Drill', onSelect },
      undefined,
      { id: 'return', label: 'Return to ship', onSelect },
      { id: 'cache', label: 'Store cargo', onSelect },
      { id: 'fourth', label: 'Hidden fourth', onSelect },
    ])
    expect(ordered.map(action => [action.slot, action.id])).toEqual([
      ['C1', 'drill'],
      ['C2', 'return'],
      ['C3', 'cache'],
    ])
  })

  it('explains refused movement in place', () => {
    expect(blockedMoveMessage('cliff')).toContain('Cliff')
    expect(blockedMoveMessage('edge')).toContain('Edge')
    expect(blockedMoveMessage('battery')).toContain('Battery')
    expect(blockedMoveMessage('busy')).toContain('busy')
    expect(blockedMoveMessage(null)).toContain('cannot be reached')
  })

  it('labels delivered kit resources with their manifest names and compact icons', () => {
    const items = holdResourceItems({ 'iron-plate': 4, silica: 4, titanium: 2, glass: 1 }, true)
    expect(items.map(item => [item.label, item.short, item.amount])).toEqual([
      ['Aluminium', 'Al', 4],
      ['Silicon', 'Si', 4],
      ['Nickel', 'Ni', 2],
      ['Glass', 'Gl', 1],
    ])
    expect(holdResourceLabel('iron-plate', true)).toBe('Aluminium')
    expect(holdResourceLabel('iron-plate', false)).toBe('Iron plate')
    expect(resourceShortLabel('silica')).toBe('Si')
    expect(resourceTone('glass')).toMatch(/^#/)
    expect(holdUnits({ silica: 4, glass: 2, missing: undefined })).toBe(6)
    expect(holdResourceItems({ silica: 0, gold: 3 })).toEqual([expect.objectContaining({ label: 'Gold', amount: 3 })])
  })
})
