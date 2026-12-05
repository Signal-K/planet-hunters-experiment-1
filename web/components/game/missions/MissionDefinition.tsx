import type { ReactNode } from 'react'

export type MissionSceneType = 'planet-surface' | 'solar-system-map' | 'rocket-travel'
export type MissionParameterType = 'string' | 'operation' | 'string[]' | 'number' | 'number-map' | 'rocket-config'
export type MissionReviewFormat = 'text' | 'client' | 'route' | 'cargo' | 'location' | 'operation'

export interface MissionReviewField<Parameters extends object> {
  label: string
  format: MissionReviewFormat
  parameters: readonly (keyof Parameters & string)[]
}

export interface MissionRuntimeFrontmatter {
  id: string
  title: string
  scenes: readonly MissionSceneType[]
  parameters: object
  review: readonly { label: string; format: MissionReviewFormat; parameters: readonly string[] }[]
  setup: readonly string[]
  completion: string
}

export interface MissionFrontmatter<Parameters extends object> {
  id: string
  title: string
  scenes: readonly MissionSceneType[]
  /** Parameter names and value types supplied when a mission instance loads. */
  parameters: { [Key in keyof Parameters]: MissionParameterType }
  /** Ordered, mission-specific summary rows shown before launch. */
  review: readonly MissionReviewField<Parameters>[]
  /** Mission parameters that the setup step consumes or validates. */
  setup: readonly (keyof Parameters & string)[]
  completion: string
}

/** A live mission instance mounted inside its parent scene tree. */
export function MissionBody({
  definition,
  sceneKind,
  parameters,
  children,
}: {
  definition: MissionRuntimeFrontmatter
  sceneKind: MissionSceneType
  parameters: object
  children: ReactNode
}) {
  const parameterNames = Object.keys(definition.parameters)
  const missing = parameterNames.filter(name => !(name in parameters))
  const invalid = Object.entries(definition.parameters)
    .filter(([name, type]) => name in parameters && !matchesParameterType((parameters as Record<string, unknown>)[name], type))
    .map(([name]) => name)
  const declaredNames = new Set(parameterNames)
  const undeclared = [
    ...definition.setup.filter(name => !declaredNames.has(name)),
    ...definition.review.flatMap(field => field.parameters.filter(name => !declaredNames.has(name))),
  ]
  if (missing.length > 0) {
    throw new Error(`Mission "${definition.id}" is missing parameters: ${missing.join(', ')}`)
  }
  if (invalid.length > 0) {
    throw new Error(`Mission "${definition.id}" has invalid parameter formats: ${invalid.join(', ')}`)
  }
  if (undeclared.length > 0) {
    throw new Error(`Mission "${definition.id}" references undeclared parameters: ${[...new Set(undeclared)].join(', ')}`)
  }
  if (!definition.scenes.includes(sceneKind)) {
    throw new Error(`Mission "${definition.id}" cannot load in scene "${sceneKind}"`)
  }
  return (
    <section
      data-mission={definition.id}
      data-mission-scenes={definition.scenes.join(',')}
      data-mission-parameters={parameterNames.join(',')}
      data-mission-review-count={definition.review.length}
      data-mission-setup-parameters={definition.setup.join(',')}
      data-mission-completion={definition.completion}
      style={{ display: 'contents' }}
    >
      {children}
    </section>
  )
}

function matchesParameterType(value: unknown, type: MissionParameterType): boolean {
  switch (type) {
    case 'string': return typeof value === 'string'
    case 'operation': return value === 'mining' || value === 'scan' || value === 'orbit' || value === 'land' || value === 'deliver' || value === 'flyby'
    case 'string[]': return Array.isArray(value) && value.every(item => typeof item === 'string')
    case 'number': return typeof value === 'number' && Number.isFinite(value)
    case 'number-map': return value != null && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every(item => typeof item === 'number' && Number.isFinite(item))
    case 'rocket-config': return value != null && typeof value === 'object' && ['chassis', 'propulsion', 'drill'].every(key => typeof (value as Record<string, unknown>)[key] === 'string')
  }
}
