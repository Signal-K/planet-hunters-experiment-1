import type { useGame } from '@/game-context'
import type { RocketConfig } from '@/lib/data'
import { installSlot, type BuilderLoadout, type BuilderSlot } from '@/lib/launchpad/rocketBuilder'
import { requiredEquipmentFor, vehicleReadiness } from '@/lib/launchpad/vehicle'
import styles from './AgencyWorkshopScreen.module.css'

type Game = ReturnType<typeof useGame>

export function WorkshopFlightRequirements({ game, rocket, loadout, slot, candidateId }: {
  game: Game
  rocket: RocketConfig
  loadout: BuilderLoadout
  slot: BuilderSlot
  candidateId?: string
}) {
  const { mission, target, player, catalog } = game
  if (!mission || !target) return null
  const fit = (parts: BuilderLoadout) => vehicleReadiness({
    mission, target, player, catalog,
    vehicle: {
      rocket: mission.payload?.type === 'rover' ? { ...rocket, drill: 'cargo-module-t1' } : rocket,
      loadout: parts, landerFitted: !!parts.lander,
    },
  })
  const without = { ...loadout }
  if (slot.id === 'mining-laser') {
    delete without['mining-laser']
    if (without.booster?.includes('laser')) delete without.booster
  } else if (slot.id !== 'booster' || !without.booster?.includes('laser')) delete without[slot.kind]
  const baseline = fit(without)
  const current = fit(loadout)
  const proposed = candidateId ? fit(installSlot(loadout, slot, candidateId)) : null
  const relevantHolds = slot.id === 'cargo-hold' ? ['cargo'] : slot.id === 'mining-laser' ? ['drill'] : slot.id === 'lander' ? [] : ['orbit']
  const needsSlot = slot.id === 'lander'
    ? requiredEquipmentFor(mission).includes('lander')
    : baseline.holds.some(hold => relevantHolds.includes(hold.kind))
  const stillShort = slot.id === 'lander'
    ? !!proposed?.missingEquipment.includes('lander')
    : !!proposed?.holds.some(hold => relevantHolds.includes(hold.kind))
  const fitLabel = !needsSlot ? 'Optional for this mission'
    : !proposed ? 'Required for this mission'
    : stillShort ? 'Required slot · this part falls short'
    : 'Required slot · this part meets the requirement'

  return <section className={styles.flightRequirements} aria-label="This mission's fit requirements">
    <strong>{mission.title}</strong>
    <span>{fitLabel}</span>
    <span>{current.ok ? 'Current fit meets launch requirements.' : current.problems[0]}</span>
  </section>
}
