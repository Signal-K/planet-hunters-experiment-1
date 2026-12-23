import type { RoverPart } from '@takeon/engine'
import { describe, expect, it } from 'vitest'
import { GRID_MAX_LINE_WIDTH, GRID_STROKE_DIM, GRID_STROKE_PATTERN, installFieldPresentation, patchGridStroke } from './fieldPresentation'

class FakeContext {
  strokeStyle: unknown = ''
  lineWidth = 1
  strokes = 0
  stroke() { this.strokes++ }
}

describe('field presentation', () => {
  it('softens only the exact grid stroke and keeps terrain strokes intact', () => {
    class FreshContext extends FakeContext {}
    expect(patchGridStroke(FreshContext.prototype as never)).toBe(true)
    expect(patchGridStroke(FreshContext.prototype as never)).toBe(false)
    const grid = new FreshContext()
    grid.strokeStyle = 'rgba(186, 214, 230, 0.24)'
    grid.lineWidth = 1.4
    grid.stroke()
    expect(grid.strokeStyle).toBe(GRID_STROKE_DIM)
    expect(grid.lineWidth).toBeLessThanOrEqual(GRID_MAX_LINE_WIDTH)
    expect(grid.strokes).toBe(1)
    expect(GRID_STROKE_PATTERN.test('rgba(186, 214, 230, 0.24)')).toBe(true)
    expect(GRID_STROKE_PATTERN.test('rgba(186, 214, 230, 0.24) ')).toBe(false)

    const terrain = new FreshContext()
    terrain.strokeStyle = '#b9d4e6'
    terrain.lineWidth = 2
    terrain.stroke()
    expect(terrain.strokeStyle).toBe('#b9d4e6')
    expect(terrain.lineWidth).toBe(2)
  })

  it('disables the bright cyan heading rover part without removing the rover art', () => {
    const parts: RoverPart[] = [
      { id: 'body', draw: () => {} } as unknown as RoverPart,
      { id: 'heading', when: () => true, draw: () => {} } as unknown as RoverPart,
    ]
    const registered: RoverPart[] = []
    const engine = {
      listRoverParts: () => parts,
      registerRoverPart: (part: RoverPart) => { registered.push(part) },
    }
    installFieldPresentation(engine)
    expect(registered).toHaveLength(1)
    expect(registered[0].id).toBe('heading')
    expect(registered[0].when?.({} as never)).toBe(false)
    expect(parts.some(part => part.id === 'body' && part.when === undefined)).toBe(true)
  })
})
