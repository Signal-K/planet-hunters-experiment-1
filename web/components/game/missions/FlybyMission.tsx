import type { RocketConfig } from '@/lib/data'
import type { MissionFrontmatter } from './MissionDefinition'

export interface FlybyMissionParameters {
  destinationId: string
  work: 'flyby'
  maxOrbit: number
  rocket: RocketConfig
}

/** ---
 * id: flyby
 * scenes: [solar-system-map, rocket-travel]
 * parameters: destinationId, work, maxOrbit, rocket
 * review: operation, destination
 * setup: rocket, maxOrbit
 * completion: Complete a close pass and return to Earth.
 * --- */
export const frontmatter: MissionFrontmatter<FlybyMissionParameters> = {
  id: 'flyby',
  title: 'Flyby mission',
  scenes: ['solar-system-map', 'rocket-travel'],
  parameters: { destinationId: 'string', work: 'operation', maxOrbit: 'number', rocket: 'rocket-config' },
  review: [
    { label: 'Operation', format: 'operation', parameters: ['work'] },
    { label: 'Destination', format: 'location', parameters: ['destinationId'] },
  ],
  setup: ['rocket', 'maxOrbit'],
  completion: 'Complete a close pass and return to Earth.',
}
