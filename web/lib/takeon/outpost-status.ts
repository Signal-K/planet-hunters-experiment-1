export interface OutpostStatusSnapshot {
  status: string
  glassUnits: number
  hasFrame: boolean
  hasPower: boolean
  habitatPowered: boolean
  habitatReady: boolean
  frameProgress: number
}

/** Replace stale action errors with the durable field state that now exists. */
export function reconcileOutpostStatus(input: OutpostStatusSnapshot): string | null {
  const { status, glassUnits, hasFrame, hasPower, habitatPowered, habitatReady, frameProgress } = input
  if (habitatReady) {
    return status.startsWith('Could not make glass') || status === 'Powering habitat…'
      ? 'Habitat complete · saving field…'
      : null
  }
  if (status === 'Powering habitat…' && hasFrame && hasPower && !habitatPowered) {
    return 'Solar array is placed, but the habitat frame has no power. Check daylight and keep the array within range.'
  }
  if (status === 'Powering habitat…' && habitatPowered) {
    return `Habitat construction continuing · ${Math.round(frameProgress * 100)}% complete.`
  }
  if (status.startsWith('Could not make glass') && hasFrame) {
    return habitatPowered
      ? `Habitat construction continuing · ${Math.round(frameProgress * 100)}% complete.`
      : hasPower
        ? 'Glass is saved and the foundation is placed; the habitat frame has no power. Check daylight and array range.'
        : 'Glass is saved and the foundation is placed; habitat power is still required.'
  }
  if (status.startsWith('Could not make glass') && glassUnits > 0) {
    return `${glassUnits} glass saved in rover cargo · foundation materials are still available.`
  }
  return null
}
