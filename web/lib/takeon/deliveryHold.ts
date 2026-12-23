/** Shared hold-room rule for site deliveries (guest browser and delivery screen). */
export interface HoldRoom {
  used: number
  capacity: number
  added: number
  free: number
  overflow: number
  fits: boolean
}

export function cargoUnits(cargo: Record<string, number | undefined> | null | undefined): number {
  return Object.values(cargo ?? {}).reduce<number>((sum, amount) => sum + (typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? amount : 0), 0)
}

/**
 * How a delivery manifest fits in a site rover's hold right now. `declaredUsed`
 * is the snapshot's cargoUsed when present; it must agree with the summed hold.
 */
export function holdRoom(input: {
  cargo: Record<string, number | undefined> | null | undefined
  capacity: number
  additions?: Record<string, number> | null
  declaredUsed?: number
}): HoldRoom {
  const used = cargoUnits(input.cargo)
  const added = cargoUnits(input.additions)
  const capacity = input.capacity
  const free = Math.max(0, capacity - used)
  const overflow = Math.max(0, used + added - capacity)
  return {
    used,
    capacity,
    added,
    free,
    overflow,
    fits: Number.isSafeInteger(capacity) && capacity > 0 && overflow === 0 && (input.declaredUsed === undefined || input.declaredUsed === used),
  }
}

/** Small hold summary for the HUD and the delivery recovery copy. */
export function holdRoomMessage(room: HoldRoom, kitUnits: number): string {
  if (room.fits) return `Site rover hold ${room.used}/${room.capacity}. The ${kitUnits}-unit kit fits.`
  if (room.used === 0) return `Site rover capacity is ${room.capacity}; the ${kitUnits}-unit kit will not fit.`
  return `Site rover hold has ${room.used}/${room.capacity} units. The ${kitUnits}-unit kit needs ${room.overflow} more space.`
}
