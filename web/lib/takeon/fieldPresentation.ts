/**
 * Host presentation tweaks for the Takeon surface field. Both are small,
 * idempotent and use the engine's public rover-part registry or the canvas
 * context prototype, so the vendored engine stays untouched.
 */
import type { RoverPart } from '@takeon/engine'

/** Exact colour the vendored iso renderer uses for the tile grid. */
export const GRID_STROKE_PATTERN = /^rgba\(\s*186\s*,\s*214\s*,\s*230\s*,\s*0?\.24\s*\)$/
/** A much quieter survey grid: still readable, never a bright mesh. */
export const GRID_STROKE_DIM = 'rgba(186, 214, 230, 0.07)'
export const GRID_MAX_LINE_WIDTH = 0.55

type StrokeContext = { strokeStyle: unknown; lineWidth: number; stroke: () => void }
type StrokePrototype = { stroke: () => void }

const patchedPrototypes = new WeakSet<object>()

/**
 * Make the field grid substantially less prominent without hiding it. The
 * renderer sets its grid strokeStyle immediately before `stroke()`; only that
 * exact colour is softened, so terrain edges and other strokes stay as drawn.
 */
export function patchGridStroke(proto: StrokePrototype | undefined | null): boolean {
  if (!proto || typeof proto.stroke !== 'function' || patchedPrototypes.has(proto)) return false
  patchedPrototypes.add(proto)
  const original = proto.stroke
  proto.stroke = function stroke(this: StrokeContext) {
    if (typeof this.strokeStyle === 'string' && GRID_STROKE_PATTERN.test(this.strokeStyle)) {
      this.strokeStyle = GRID_STROKE_DIM
      this.lineWidth = Math.min(Number.isFinite(this.lineWidth) ? this.lineWidth : 1, GRID_MAX_LINE_WIDTH)
    }
    return original.call(this)
  }
  return true
}

export interface FieldPresentationEngine {
  listRoverParts: () => RoverPart[]
  registerRoverPart: (part: RoverPart) => void
}

/**
 * Install Landnam's field look: remove the bright cyan rover heading pip (the
 * rover art and facing turn already show direction) and soften the iso grid.
 * Returns true when the grid patch was newly installed, so an already warm
 * terrain cache can be rebuilt.
 */
export function installFieldPresentation(engine: FieldPresentationEngine): boolean {
  const heading = engine.listRoverParts().find(part => part.id === 'heading')
  if (heading) engine.registerRoverPart({ ...heading, when: () => false })
  let fresh = false
  if (typeof CanvasRenderingContext2D !== 'undefined') {
    fresh = patchGridStroke(CanvasRenderingContext2D.prototype as unknown as StrokePrototype) || fresh
  }
  const offscreen = (globalThis as { OffscreenCanvasRenderingContext2D?: { prototype: StrokePrototype } }).OffscreenCanvasRenderingContext2D
  if (offscreen) fresh = patchGridStroke(offscreen.prototype) || fresh
  return fresh
}
