import type { RocketConfig } from '@/lib/data'
import type { MissionFrontmatter } from './MissionDefinition'

export interface SurveyMissionParameters {
  surveyName: string
  destinationId: string
  objective: string
  cargoCapacity: number
  maxOrbit: number
  rocket: RocketConfig
}

/** ---
 * id: surface-survey
 * scenes: [solar-system-map, rocket-travel, planet-surface]
 * parameters: surveyName, destinationId, objective, cargoCapacity, maxOrbit, rocket
 * review: operation, destination, objective
 * setup: rocket, maxOrbit
 * completion: Complete the survey objective and return the collected readings.
 * --- */
export const frontmatter: MissionFrontmatter<SurveyMissionParameters> = {
  id: 'surface-survey',
  title: 'Survey mission',
  scenes: ['solar-system-map', 'rocket-travel', 'planet-surface'],
  parameters: { surveyName: 'string', destinationId: 'string', objective: 'string', cargoCapacity: 'number', maxOrbit: 'number', rocket: 'rocket-config' },
  review: [
    { label: 'Operation', format: 'text', parameters: ['surveyName'] },
    { label: 'Destination', format: 'location', parameters: ['destinationId'] },
    { label: 'Objective', format: 'text', parameters: ['objective'] },
  ],
  setup: ['rocket', 'maxOrbit'],
  completion: 'Complete the survey objective and return the collected readings.',
}
