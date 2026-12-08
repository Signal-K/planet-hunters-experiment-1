import type { RocketConfig } from '@/lib/data'
import type { MissionFrontmatter } from './MissionDefinition'

export interface PayloadMissionParameters {
  payloadName: string
  destinationId: string
  maxOrbit: number
  rocket: RocketConfig
}

/** ---
 * id: payload-deployment
 * scenes: [solar-system-map, rocket-travel, planet-surface]
 * parameters: payloadName, destinationId, maxOrbit, rocket
 * review: payload, destination
 * setup: rocket, maxOrbit
 * completion: Deploy the payload and return the rocket.
 * --- */
export const frontmatter: MissionFrontmatter<PayloadMissionParameters> = {
  id: 'payload-deployment',
  title: 'Payload deployment',
  scenes: ['solar-system-map', 'rocket-travel', 'planet-surface'],
  parameters: { payloadName: 'string', destinationId: 'string', maxOrbit: 'number', rocket: 'rocket-config' },
  review: [
    { label: 'Payload', format: 'text', parameters: ['payloadName'] },
    { label: 'Destination', format: 'location', parameters: ['destinationId'] },
  ],
  setup: ['rocket', 'maxOrbit'],
  completion: 'Deploy the payload and return the rocket.',
}
