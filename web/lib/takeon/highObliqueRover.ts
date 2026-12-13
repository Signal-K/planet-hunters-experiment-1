import type { RoverPaintContext, RoverPart } from '@takeon/engine'
type ExplorationRoverOptions = {
  when?: (paint: RoverPaintContext) => boolean
  bodyColors?: () => string[]
}
type Registry = {
  listRoverParts: () => RoverPart[]
  registerRoverPart: (part: RoverPart) => void
  /** Compatibility hook from the earlier TakeOn exploration painter. */
  explorationRoverPart?: (options?: ExplorationRoverOptions) => RoverPart
}
const installed = new WeakSet<Registry>()
/** Select Takeon's shared rover model; the instrument-only probe keeps its own glyph. */
export function installHighObliqueRover(engine: Registry): void {
  if (installed.has(engine)) return
  // TakeOn 0.3 includes its native rover painter and removed this older
  // optional factory. Leave those native parts intact when the hook is absent.
  if (!engine.explorationRoverPart) return
  installed.add(engine)
  for (const part of engine.listRoverParts()) {
    engine.registerRoverPart({ ...part, when: p => p.rover.spec.id === 'field-probe' && (part.when?.(p) ?? true) })
  }
  const model = engine.explorationRoverPart({ when: p => p.rover.spec.id !== 'field-probe', bodyColors: () => document.documentElement.dataset.agencyGradient?.split(',').filter(Boolean) ?? [] })
  engine.registerRoverPart({ ...model, draw(ctx, paint) {
    const accent = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue('--agency-accent').trim()
    model.draw(ctx, accent ? { ...paint, body: accent } : paint)
  } })
}
