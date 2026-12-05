import type { RocketConfig } from '@/lib/data'
import type { MissionFrontmatter } from './MissionDefinition'

export interface ShowerRunParameters {
  eventName: string
  destinationId: string
  objective: string
  maxOrbit: number
  rocket: RocketConfig
}

/** ---
 * id: shower-run
 * scenes: [solar-system-map, rocket-travel, planet-surface]
 * parameters: eventName, destinationId, objective, maxOrbit, rocket
 * review: event, location, objective
 * setup: rocket, maxOrbit
 * completion: Catch the event fragments and return to Earth.
 * --- */
export const frontmatter: MissionFrontmatter<ShowerRunParameters> = {
  id: 'shower-run',
  title: 'Meteor shower run',
  scenes: ['solar-system-map', 'rocket-travel', 'planet-surface'],
  parameters: { eventName: 'string', destinationId: 'string', objective: 'string', maxOrbit: 'number', rocket: 'rocket-config' },
  review: [
    { label: 'Event', format: 'text', parameters: ['eventName'] },
    { label: 'Location', format: 'location', parameters: ['destinationId'] },
    { label: 'Objective', format: 'text', parameters: ['objective'] },
  ],
  setup: ['rocket', 'maxOrbit'],
  completion: 'Catch the event fragments and return to Earth.',
}
