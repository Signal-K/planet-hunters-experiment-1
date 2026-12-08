/**
 * ---
 * id: client-contract
 * title: Client contract
 * scenes: [solar-system-map, rocket-travel, planet-surface]
 * parameters:
 *   clientId: string
 *   originId: string
 *   destinationId: string
 *   deliveryLocationId: string
 *   requiredCargo: Record<string, number>
 *   cargoCapacity: number
 *   maxOrbit: number
 *   drillTier: number
 *   rocket: RocketConfig
 * review: client, route, cargo
 * setup: rocket, cargoCapacity, maxOrbit, drillTier
 * completion: Deliver the requested cargo and settle the client's payout.
 * ---
 */
import { type MissionFrontmatter } from './MissionDefinition'
import type { RocketConfig } from '@/lib/data'

export interface ClientContractParameters {
  clientId: string
  originId: string
  destinationId: string
  deliveryLocationId: string
  requiredCargo: Record<string, number>
  cargoCapacity: number
  maxOrbit: number
  drillTier: number
  rocket: RocketConfig
}

export const frontmatter: MissionFrontmatter<ClientContractParameters> = {
  id: 'client-contract',
  title: 'Client contract',
  scenes: ['solar-system-map', 'rocket-travel', 'planet-surface'],
  parameters: { clientId: 'string', originId: 'string', destinationId: 'string', deliveryLocationId: 'string', requiredCargo: 'number-map', cargoCapacity: 'number', maxOrbit: 'number', drillTier: 'number', rocket: 'rocket-config' },
  review: [
    { label: 'Client', format: 'client', parameters: ['clientId'] },
    { label: 'Route', format: 'route', parameters: ['originId', 'destinationId', 'deliveryLocationId'] },
    { label: 'Cargo', format: 'cargo', parameters: ['requiredCargo'] },
  ],
  setup: ['rocket', 'cargoCapacity', 'maxOrbit', 'drillTier'],
  completion: "Deliver the requested cargo and settle the client's payout.",
}
