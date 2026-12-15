/** Current cycle's ordinary exploration map. A general exploration flag or old
 * chart does not unlock the belt or outer system. Keep historical saves intact. */
const INNER_SYSTEM_BODIES = new Set(['moon', 'mercury', 'venus', 'mars'])

export function isInnerSystemBody(id: string | null | undefined): id is string {
  return !!id && INNER_SYSTEM_BODIES.has(id)
}
