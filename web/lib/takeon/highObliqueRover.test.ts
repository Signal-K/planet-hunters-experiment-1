import { describe, expect, it, vi } from 'vitest'
import type { RoverPart } from '@takeon/engine'
import { installHighObliqueRover } from './highObliqueRover'

describe('installHighObliqueRover', () => {
  it('keeps TakeOn 0.3 native rover parts when the legacy factory is absent', () => {
    const stockPart: RoverPart = { id: 'stock-rover', draw: () => undefined }
    const registerRoverPart = vi.fn()
    const engine = {
      listRoverParts: () => [stockPart],
      registerRoverPart,
    }

    installHighObliqueRover(engine)

    expect(registerRoverPart).not.toHaveBeenCalled()
    expect(engine.listRoverParts()).toEqual([stockPart])
  })
})
