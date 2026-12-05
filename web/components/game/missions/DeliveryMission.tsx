import type { RocketConfig } from '@/lib/data'
import type { MissionFrontmatter } from './MissionDefinition'

export interface DeliveryMissionParameters {
  originId: string
  destinationId: string
  work: 'deliver'
  requiredCargo: Record<string, number>
  cargoCapacity: number
  maxOrbit: number
  rocket: RocketConfig
}

/** ---
 * id: forward-delivery
 * scenes: [solar-system-map, rocket-travel, planet-surface]
 * parameters: originId, destinationId, work, requiredCargo, cargoCapacity, maxOrbit, rocket
 * review: operation, route, cargo
 * setup: rocket, cargoCapacity, maxOrbit
 * completion: Deliver the loaded cargo to the selected forward cache.
 * --- */
export const frontmatter: MissionFrontmatter<DeliveryMissionParameters> = {
  id: 'forward-delivery',
  title: 'Forward delivery',
  scenes: ['solar-system-map', 'rocket-travel', 'planet-surface'],
  parameters: { originId: 'string', destinationId: 'string', work: 'operation', requiredCargo: 'number-map', cargoCapacity: 'number', maxOrbit: 'number', rocket: 'rocket-config' },
  review: [
    { label: 'Operation', format: 'operation', parameters: ['work'] },
    { label: 'Route', format: 'route', parameters: ['originId', 'destinationId'] },
    { label: 'Cargo', format: 'cargo', parameters: ['requiredCargo'] },
  ],
  setup: ['rocket', 'cargoCapacity', 'maxOrbit'],
  completion: 'Deliver the loaded cargo to the selected forward cache.',
}
