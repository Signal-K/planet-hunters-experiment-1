/**
 * ---
 * id: free-operations
 * title: Free operations
 * scenes: [solar-system-map, rocket-travel, planet-surface]
 * parameters:
 *   originId: string
 *   destinationId: string
 *   work: mining | scan | orbit | land
 *   requiredCargo: Record<string, number>
 *   cargoCapacity: number
 *   maxOrbit: number
 *   drillTier: number
 *   rocket: RocketConfig
 * review: operation, destination
 * setup: rocket, cargoCapacity, maxOrbit, drillTier
 * completion: Resolve the chosen operation and return to a location scene.
 * ---
 */
import { type MissionFrontmatter } from './MissionDefinition'
import type { RocketConfig } from '@/lib/data'

export interface FreeOperationsParameters {
  originId: string
  destinationId: string
  work: 'mining' | 'scan' | 'orbit' | 'land'
  requiredCargo: Record<string, number>
  cargoCapacity: number
  maxOrbit: number
  drillTier: number
  rocket: RocketConfig
}

export const frontmatter: MissionFrontmatter<FreeOperationsParameters> = {
  id: 'free-operations',
  title: 'Free operations',
  scenes: ['solar-system-map', 'rocket-travel', 'planet-surface'],
  parameters: { originId: 'string', destinationId: 'string', work: 'operation', requiredCargo: 'number-map', cargoCapacity: 'number', maxOrbit: 'number', drillTier: 'number', rocket: 'rocket-config' },
  review: [
    { label: 'Operation', format: 'operation', parameters: ['work'] },
    { label: 'Destination', format: 'location', parameters: ['destinationId'] },
  ],
  setup: ['rocket', 'cargoCapacity', 'maxOrbit', 'drillTier'],
  completion: 'Resolve the chosen operation and return to a location scene.',
}
