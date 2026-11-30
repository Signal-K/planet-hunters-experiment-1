import tokens from '@/lib/scene/tokens.json'
import type { Target } from '@/lib/data'
import { terrainLookForTarget, mixHex } from '@/lib/takeon/terrainColour'
import { weeklyRocketPartById, weeklyRocketPart } from '@/lib/data/weeklyRocketParts'
import type { Player } from '@/lib/game-types'
import { customizerPartById } from '@/lib/data/shipCustomizer'
import { allPartsForSlot, type BuilderSlot } from './rocketBuilder'
export const LIVERY_COLORS = {
  cream: 'var(--ln-blueprint-paper)', blue: 'var(--ln-blueprint-blue)',
  cyan: 'var(--ln-cyan)', ink: 'var(--ln-blueprint-ink)',
} as const
export type LiveryColor = keyof typeof LIVERY_COLORS
export type RocketLivery = { hull: LiveryColor; trim: LiveryColor; decal: typeof LIVERY_DECALS[number]; updatedAt: number }
export function sanitizeLivery(raw: Partial<RocketLivery> | undefined): RocketLivery {
  const color = (value: unknown, fallback: LiveryColor) => typeof value === 'string' && Object.hasOwn(LIVERY_COLORS, value) ? value as LiveryColor : fallback
  return { hull: color(raw?.hull, 'cream'), trim: color(raw?.trim, 'blue'),
    decal: LIVERY_DECALS.includes(raw?.decal as RocketLivery['decal']) ? raw!.decal! : 'none',
    updatedAt: typeof raw?.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0 }
}
export function earnedRocketParts(player: Pick<Player, 'researchRocketParts' | 'researchPath' | 'badges' | 'researchPassportWeeks'>): string[] {
  const ids = new Set<string>(Array.isArray(player.researchRocketParts) ? player.researchRocketParts : [])
  for (const row of Object.values(player.researchPassportWeeks ?? {})) { const part = row.earned ? weeklyRocketPart(row.week) : undefined; if (part) ids.add(part.id) }
  return [...ids].filter(id => Object.values(WEEKLY_ROCKET_PARTS).includes(id) || !!weeklyRocketPartById(id))
}
export function workshopParts(slot: BuilderSlot, player: Pick<Player, 'missionsDone' | 'researchRocketParts' | 'researchPath' | 'badges'>) {
  const earned = earnedRocketParts(player)
  const rewards = earned.map(customizerPartById).filter((part): part is NonNullable<typeof part> => !!part && part.kind === slot.kind && (!slot.match || part.id.includes(slot.match)))
  return [...allPartsForSlot(slot).filter(part => (part.unlockedAtMissions ?? 0) <= player.missionsDone || earned.includes(part.id)), ...rewards.filter(part => !allPartsForSlot(slot).some(existing => existing.id === part.id))]
}
export function workshopPartPrice(partId: string, player: Pick<Player, 'researchRocketParts' | 'researchPath' | 'badges'>): number {
  return earnedRocketParts(player).includes(partId) ? 0 : customizerPartById(partId)?.price ?? 0
}

/** Legacy catalog rewards already stored before SSL-849; new awards use weekly issue IDs. */
const WEEKLY_ROCKET_PARTS: Record<number, string> = {
  2: 'storage-silo-t2', 4: 'fusion-thruster-t2', 5: 'ringed-laser-t3',
}

const LIVERY_DECALS = ['none', 'star', 'orbit', 'stripes'] as const

// Agency cosmetics share the existing workshop/save path; none changes equipment stats.
export const STARTER_ACCENTS = tokens.agencyCosmetics.starter
export type AgencyAccent = { id: string; updatedAt: number }
export const LOCATION_COLOUR_GOALS = [0, 1, 3, 5, 10] as const
export function locationPalette(target: Pick<Target, 'id' | 'type' | 'orbit' | 'archetype'>): string[] {
  const authored = tokens.agencyCosmetics.locations[target.id as keyof typeof tokens.agencyCosmetics.locations]
  if (authored) return authored
  const look = terrainLookForTarget(target)
  return [look.rock[2], look.rock[0], look.ground[0], mixHex(look.ground[0], STARTER_ACCENTS.chalk, .45), STARTER_ACCENTS.chalk]
}
export function locationColourCount(player: Pick<Player, 'chartedBodies' | 'probes' | 'completedMissions' | 'locationColourMissions'>, id: string): number {
  const missions = Math.max(player.locationColourMissions?.[id] ?? 0, new Set((player.completedMissions ?? []).filter(row => row.targetId === id).map(row => row.runId ?? `${row.id}:${row.completedAt}`)).size)
  const scanned = !!player.chartedBodies?.[id] || Object.keys(player.probes?.[id]?.readings ?? {}).length > 0
  return LOCATION_COLOUR_GOALS.filter((goal, index) => index === 0 ? scanned || missions > 0 : missions >= goal).length
}
export function accentColour(player: Pick<Player, 'agencyAccent' | 'chartedBodies' | 'probes' | 'completedMissions' | 'locationColourMissions'>, targets: readonly Target[] = []): string {
  const id = player.agencyAccent?.id ?? ''
  if (Object.hasOwn(STARTER_ACCENTS, id)) return STARTER_ACCENTS[id as keyof typeof STARTER_ACCENTS]
  const [targetId, rawIndex] = id.split(':')
  const target = targets.find(t => t.id === targetId)
  if (rawIndex === 'gradient' && target && locationColourCount(player, targetId) === 5) return locationPalette(target)[2]
  const index = Number(rawIndex)
  return target && Number.isInteger(index) && index >= 0 && index < locationColourCount(player, targetId) ? locationPalette(target)[index] : STARTER_ACCENTS.blue
}

export function accentGradient(player: Parameters<typeof accentColour>[0], targets: readonly Target[] = []): string[] {
  const [id, finish] = (player.agencyAccent?.id ?? '').split(':')
  const target = targets.find(t => t.id === id)
  return finish === 'gradient' && target && locationColourCount(player, id) === 5 ? locationPalette(target) : []
}
