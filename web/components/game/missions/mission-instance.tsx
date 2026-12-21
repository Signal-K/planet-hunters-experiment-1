import type { Mission, RocketConfig } from '@/lib/data'
import { ORIONIDS_FRAGMENT_GOAL } from '@/lib/data/missions'
import { showerForRunMission } from '@/lib/data/showers'
import { frontmatter as clientContractFrontmatter, type ClientContractParameters } from './ClientContractMission'
import { frontmatter as explorationUnlockedFrontmatter, type SelfDirectedParameters } from './SelfDirectedMission'
import { frontmatter as deliveryFrontmatter, type DeliveryMissionParameters } from './DeliveryMission'
import { frontmatter as constructionFrontmatter, type ConstructionMissionParameters } from './ConstructionMission'
import { frontmatter as payloadFrontmatter, type PayloadMissionParameters } from './PayloadMission'
import { frontmatter as surveyFrontmatter, type SurveyMissionParameters } from './SurveyMission'
import { frontmatter as showerFrontmatter, type ShowerRunParameters } from './ShowerRunMission'
import { frontmatter as flybyFrontmatter, type FlybyMissionParameters } from './FlybyMission'
import type { MissionFrontmatter, MissionRuntimeFrontmatter } from './MissionDefinition'

export interface MissionInstanceDefinition {
  frontmatter: MissionRuntimeFrontmatter
  parameters: object
  setup: { fields: readonly string[]; cargoCapacity?: number }
}

export interface MissionReviewRow {
  label: string
  value: string
}

/** Resolve every catalog mission to a typed, mission-specific review/setup definition. */
export function missionInstanceDefinition(
  mission: Mission,
  state: { targetId: string | null; deliveryTargetId?: string | null; rocket: RocketConfig },
): MissionInstanceDefinition {
  const targetId = state.targetId ?? mission.targetId ?? 'earth'
  const cargoCapacity = mission.requires.cargo_min
  const commonSetup = { maxOrbit: mission.requires.max_orbit, rocket: state.rocket }

  if (mission.construction) {
    const structure = mission.construction.structureKind.split('-').map(word => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`).join(' ')
    const parameters: ConstructionMissionParameters = {
      jobName: `Build ${structure}`,
      destinationId: targetId,
      requiredCargo: { ...mission.requires.minerals },
      cargoCapacity,
      maxOrbit: mission.requires.max_orbit,
      drillTier: mission.requires.drill_tier,
      rocket: state.rocket,
    }
    return defineInstance(constructionFrontmatter, mission, parameters)
  }

  const shower = showerForRunMission(mission.id)
  if (shower) {
    const parameters: ShowerRunParameters = {
      eventName: shower.name,
      destinationId: targetId,
      objective: `Catch ${ORIONIDS_FRAGMENT_GOAL} ${shower.fragmentLabel}`,
      ...commonSetup,
    }
    return defineInstance(showerFrontmatter, mission, parameters)
  }

  if (mission.id.startsWith('flyby-')) {
    const parameters: FlybyMissionParameters = {
      destinationId: targetId,
      work: 'flyby',
      maxOrbit: mission.requires.max_orbit,
      rocket: state.rocket,
    }
    return defineInstance(flybyFrontmatter, mission, parameters)
  }

  if (mission.customPlan?.work === 'deliver') {
    const parameters: DeliveryMissionParameters = {
      originId: 'earth',
      destinationId: targetId,
      work: 'deliver',
      requiredCargo: { ...mission.requires.minerals },
      cargoCapacity,
      maxOrbit: mission.requires.max_orbit,
      rocket: state.rocket,
    }
    return defineInstance(deliveryFrontmatter, mission, parameters)
  }

  if ((mission.survey?.scanRequired && !mission.client) || mission.customPlan?.work === 'survey' || mission.tag === 'SCIENCE') {
    const count = mission.survey?.scanCount ?? mission.customPlan?.amount ?? 1
    const parameters: SurveyMissionParameters = {
      surveyName: mission.customPlan?.work === 'survey'
        ? 'Deploy survey probe'
        : mission.survey?.scanSource === 'satellite' ? 'Orbital survey' : 'Surface survey',
      destinationId: targetId,
      objective: mission.customPlan?.work === 'survey'
        ? `Map ${count} sectors`
        : mission.programReward?.outcome ?? `Capture ${count} readings`,
      cargoCapacity,
      maxOrbit: mission.requires.max_orbit,
      rocket: state.rocket,
    }
    const definition = cargoCapacity > 0
      ? { ...surveyFrontmatter, setup: [...surveyFrontmatter.setup, 'cargoCapacity' as const] }
      : surveyFrontmatter
    return defineInstance(definition, mission, parameters)
  }

  if (mission.payload) {
    const parameters: PayloadMissionParameters & { issuer: string } = {
      issuer: mission.client ?? 'Your agency',
      payloadName: mission.payload.name,
      destinationId: targetId,
      maxOrbit: mission.requires.max_orbit,
      rocket: state.rocket,
    }
    const definition: MissionFrontmatter<PayloadMissionParameters & { issuer: string }> = {
      ...payloadFrontmatter,
      parameters: { ...payloadFrontmatter.parameters, issuer: 'string' as const },
      review: mission.client
        ? [{ label: 'Client', format: 'client' as const, parameters: ['issuer'] }, ...payloadFrontmatter.review]
        : payloadFrontmatter.review,
    }
    return defineInstance(definition, mission, parameters)
  }

  if (mission.client) {
    const parameters: ClientContractParameters = {
      clientId: mission.client,
      originId: 'earth',
      destinationId: targetId,
      deliveryLocationId: mission.deliveryTargetId ? state.deliveryTargetId ?? mission.deliveryTargetId : '',
      requiredCargo: { ...mission.requires.minerals },
      cargoCapacity,
      maxOrbit: mission.requires.max_orbit,
      drillTier: mission.requires.drill_tier,
      rocket: state.rocket,
    }
    return defineInstance(clientContractFrontmatter, mission, parameters)
  }

  const parameters: SelfDirectedParameters = {
    originId: 'earth',
    destinationId: targetId,
    work: operationFor(mission),
    requiredCargo: { ...mission.requires.minerals },
    cargoCapacity,
    maxOrbit: mission.requires.max_orbit,
    drillTier: mission.requires.drill_tier,
    rocket: state.rocket,
  }
  const definition: MissionFrontmatter<SelfDirectedParameters> = Object.keys(parameters.requiredCargo).length
    ? { ...explorationUnlockedFrontmatter, review: [...explorationUnlockedFrontmatter.review, { label: 'Cargo', format: 'cargo', parameters: ['requiredCargo'] }] }
    : explorationUnlockedFrontmatter
  return defineInstance(definition, mission, parameters)
}

/** Build only the ordered rows declared by this mission's review contract. */
export function missionReviewRows(
  mission: Mission,
  state: { targetId: string | null; deliveryTargetId?: string | null; rocket: RocketConfig },
  catalog: {
    targets: Array<{ id: string; name: string }>
    clients: Record<string, { name: string }>
    minerals: Record<string, { name: string }>
  },
): MissionReviewRow[] {
  const instance = missionInstanceDefinition(mission, state)
  const values = instance.parameters as Record<string, unknown>
  return instance.frontmatter.review.map(field => ({
    label: field.label,
    value: formatReviewField(field, values, catalog),
  }))
}

function defineInstance<Parameters extends object>(
  template: MissionFrontmatter<Parameters>,
  mission: Mission,
  parameters: Parameters,
): MissionInstanceDefinition {
  const frontmatter: MissionRuntimeFrontmatter = {
    ...template,
    id: mission.id,
    title: mission.title,
  }
  const values = parameters as Record<string, unknown>
  return {
    frontmatter,
    parameters,
    setup: {
      fields: template.setup,
      cargoCapacity: typeof values.cargoCapacity === 'number' ? values.cargoCapacity : undefined,
    },
  }
}

function operationFor(mission: Mission): SelfDirectedParameters['work'] {
  if (mission.payload) return 'scan'
  const work = mission.customPlan?.work
  if (work === 'survey') return 'scan'
  if (work === 'deliver') return 'land'
  return 'mining'
}

function formatReviewField(
  field: MissionRuntimeFrontmatter['review'][number],
  parameters: Record<string, unknown>,
  catalog: { targets: Array<{ id: string; name: string }>; clients: Record<string, { name: string }>; minerals: Record<string, { name: string }> },
): string {
  const values = field.parameters.map(name => parameters[name])
  const locationName = (value: unknown) => {
    const id = String(value ?? '')
    if (id === 'earth') return 'Earth'
    return catalog.targets.find(target => target.id === id)?.name ?? id
  }
  switch (field.format) {
    case 'text': return String(values[0] ?? '')
    case 'client': {
      const id = String(values[0] ?? '')
      return catalog.clients[id]?.name ?? id
    }
    case 'route':
      return values.map(locationName).filter(Boolean).join(' → ')
    case 'cargo': {
      const cargo = values[0] as Record<string, number> | undefined
      const items = Object.entries(cargo ?? {}).map(([id, amount]) => `${catalog.minerals[id]?.name ?? id} ×${amount}`)
      return items.length ? items.join(', ') : 'No cargo required'
    }
    case 'location':
      return locationName(values[0])
    case 'operation':
      return ({ mining: 'Mine materials', scan: 'Scan a location', orbit: 'Enter orbit', land: 'Land at destination', deliver: 'Deliver cargo', flyby: 'Close flyby' } as const)[String(values[0]) as SelfDirectedParameters['work'] | 'deliver' | 'flyby'] ?? String(values[0] ?? '')
  }
}
