import type { RocketConfig } from '@/lib/data'
import type { MissionFrontmatter } from './MissionDefinition'

export interface ConstructionMissionParameters {
  jobName: string
  destinationId: string
  requiredCargo: Record<string, number>
  cargoCapacity: number
  maxOrbit: number
  drillTier: number
  rocket: RocketConfig
}

/** ---
 * id: construction-contract
 * scenes: [solar-system-map, rocket-travel, planet-surface]
 * parameters: jobName, destinationId, requiredCargo, cargoCapacity, maxOrbit, drillTier, rocket
 * review: job, destination, materials
 * setup: rocket, cargoCapacity, maxOrbit, drillTier
 * completion: Deliver the materials and complete the structure at the destination.
 * --- */
export const frontmatter: MissionFrontmatter<ConstructionMissionParameters> = {
  id: 'construction-contract',
  title: 'Construction contract',
  scenes: ['solar-system-map', 'rocket-travel', 'planet-surface'],
  parameters: { jobName: 'string', destinationId: 'string', requiredCargo: 'number-map', cargoCapacity: 'number', maxOrbit: 'number', drillTier: 'number', rocket: 'rocket-config' },
  review: [
    { label: 'Build job', format: 'text', parameters: ['jobName'] },
    { label: 'Destination', format: 'location', parameters: ['destinationId'] },
    { label: 'Materials', format: 'cargo', parameters: ['requiredCargo'] },
  ],
  setup: ['rocket', 'cargoCapacity', 'maxOrbit', 'drillTier'],
  completion: 'Deliver the materials and complete the structure at the destination.',
}
