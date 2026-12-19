'use client'
import { communityWorlds } from '@/lib/agency/community'
import { useEffect, useState } from 'react'
import type { Catalog } from '@/lib/catalog'
import type { Player } from '@/lib/game-types'
import { plannerTargets, plannerMinerals, planQuote, deliveryCache, constructionShipments, CONSTRUCTION_PARTS_REQUIREMENTS, type MissionPlan, type PlannedWork } from '@/lib/mission-planner'
import { miningIntelligence } from '@/lib/probes/mining-intelligence'
import { supportsSolarField } from '@/lib/takeon/solarField'
import type { MissionZone } from '@/lib/data/mission-zone'
import { pendingMiningPlan, clearMiningPlan } from '@/lib/mission-planner-nav'
import { moonParent } from '@/lib/solar-moons'
import { hasOutpostAtTarget } from '@/lib/systems/MiningSettlementSystem'
import board from '@/components/game/MissionBoard.module.css'
import styles from './MissionPlannerScreen.module.css'
import { PlannerHeader } from './planner/PlannerHeader'
import { PlannerChart } from './planner/PlannerChart'
import { PlannerSavedPlans } from './planner/PlannerSavedPlans'
import { PlannerTargetFields } from './planner/PlannerTargetFields'
import { PlannerProbeFindings } from './planner/PlannerProbeFindings'
import { PlannerCargoFields } from './planner/PlannerCargoFields'
import { PlannerFlightBrief } from './planner/PlannerFlightBrief'
import { PlannerActionBar } from './planner/PlannerActionBar'

export default function MissionPlannerScreen({ player, catalog, initialPlan, initialTargetId, initialZone, embedded = false, construction = false, onBack, onSave, onReview, onScan }: {
  player: Player; catalog: Catalog; initialPlan?: MissionPlan; initialTargetId?: string; initialZone?: MissionZone; embedded?: boolean; construction?: boolean; onBack: () => void; onSave: (plan: MissionPlan) => void; onReview: (id: string) => void; onScan?: (id: string) => void
}) {
  const [mapOpen, setMapOpen] = useState(false)
  useEffect(() => { setMapOpen(window.matchMedia('(min-width: 651px)').matches) }, [])
  const first = plannerTargets(player, catalog, 'mine')
  const firstOre = first[0] ? plannerMinerals(player, first[0], catalog, 'mine')[0] : undefined
  const [selection] = useState(() => construction ? null : pendingMiningPlan())
  useEffect(() => { clearMiningPlan() }, [])
  const [draft, setDraft] = useState<MissionPlan>(() => {
    const usablePlan = initialPlan && initialPlan.work !== 'survey' ? initialPlan : undefined
    let plan: MissionPlan
    if (usablePlan && !selection) {
      plan = { ...usablePlan }
    } else if (selection || (initialPlan && initialPlan.work === 'survey')) {
      const mineTargets = plannerTargets(player, catalog, 'mine')
      const wantedTarget = selection?.targetId ?? initialPlan?.targetId
      const targetId = wantedTarget && mineTargets.some(body => body.id === wantedTarget) ? wantedTarget : mineTargets[0]?.id ?? first[0]?.id ?? ''
      const targetBody = catalog.targets.find(body => body.id === targetId)
      const ores = plannerMinerals(player, targetBody, catalog, 'mine')
      const mineral = selection?.mineral && ores.includes(selection.mineral) ? selection.mineral : ores[0] ?? firstOre ?? 'nickel'
      plan = { id: 'self-plan-draft', targetId, work: 'mine', mineral, amount: 3, createdAt: Date.now() }
    } else {
      plan = { id: 'self-plan-draft', targetId: first[0]?.id ?? '', work: 'mine', mineral: firstOre ?? 'nickel', amount: 3, createdAt: Date.now() }
    }
    if (!construction && initialTargetId && plannerTargets(player, catalog, plan.work).some(target => target.id === initialTargetId)) plan.targetId = initialTargetId
    if (initialZone && supportsSolarField(plan.targetId) && plan.work === 'mine') plan.zone = initialZone
    return plan
  })
  const [savedId, setSavedId] = useState<string | null>(() => !selection && initialPlan && initialPlan.work !== 'survey' && player.missionPlans?.[initialPlan.id] ? initialPlan.id : null)
  const mapView = (id: string): 'inner' | 'outer' | 'belt' | 'moons' => { const body = catalog.targets.find(target => target.id === id); return moonParent(id) ? 'moons' : body?.type === 'asteroid' ? 'belt' : (body?.orbit ?? 0) <= 4 ? 'inner' : 'outer' }
  const [view, setView] = useState<'system' | 'inner' | 'outer' | 'belt' | 'moons'>(() => mapView(draft.targetId))
  const [moonParentId, setMoonParentId] = useState<string | null>(() => moonParent(draft.targetId) ?? null)
  const targets = plannerTargets(player, catalog, draft.work)
  const parentIds = new Set(targets.flatMap(body => moonParent(body.id) ?? []))
  const mapTargets = [...targets, ...catalog.targets.filter(body => parentIds.has(body.id) && !targets.some(target => target.id === body.id))]
  const sourceWorld = communityWorlds(player.agencyCommunity).find(world => world.id === draft.targetId)
  const target = targets.find(target => target.id === draft.targetId) ?? sourceWorld
  const siteZone = construction ? (initialPlan?.zone ?? player.landedSites?.[initialPlan?.targetId ?? '']?.zone) : undefined
  const deliveredParts = construction && initialPlan && siteZone ? constructionShipments(player, initialPlan.targetId, siteZone) : {}
  const partsNeeded = (mineral: string) => Math.max(0, (CONSTRUCTION_PARTS_REQUIREMENTS[mineral] ?? 0) - (deliveredParts[mineral] ?? 0))
  const availableMinerals = (body: typeof target, work: PlannedWork) => plannerMinerals(player, body, catalog, work)
    .filter(id => !construction || (Object.prototype.hasOwnProperty.call(CONSTRUCTION_PARTS_REQUIREMENTS, id) && partsNeeded(id) > 0))
  const minerals = availableMinerals(target, draft.work)
  const intelligence = target ? miningIntelligence(player, target, id => catalog.minerals[id]?.rarity) : null
  const quote = planQuote(draft, player, catalog)
  const preparingRover = draft.work === 'mine' && hasOutpostAtTarget(player, draft.targetId) && draft.loadRover === true
  const saved = Object.values(player.missionPlans ?? {}).filter(plan => construction
    ? plan.work === 'deliver' && plan.targetId === initialPlan?.targetId && plan.zone === initialPlan?.zone && Object.prototype.hasOwnProperty.call(CONSTRUCTION_PARTS_REQUIREMENTS, plan.mineral)
    : plan.work === 'mine' || plan.work === 'deliver').sort((a, b) => b.createdAt - a.createdAt)
  const cache = deliveryCache(player, draft.targetId)
  const change = (patch: Partial<MissionPlan>) => {
    const keys = Object.keys(patch) as (keyof MissionPlan)[]
    if (keys.every(key => draft[key] === patch[key])) return
    const next = { ...draft, ...patch }
    const bodies = plannerTargets(player, catalog, next.work)
    const body = bodies.find(target => target.id === next.targetId) ?? (construction ? undefined : bodies[0])
    if (!construction) next.targetId = body?.id ?? ''
    if (!supportsSolarField(next.targetId)) delete next.zone
    if (next.work !== 'mine' || !hasOutpostAtTarget(player, next.targetId)) delete next.loadRover
    const ores = availableMinerals(body, next.work)
    if (!ores.includes(next.mineral)) next.mineral = ores[0] ?? ''
    if (construction && next.work === 'deliver') {
      const need = partsNeeded(next.mineral)
      if ((patch.mineral !== undefined || patch.work !== undefined) && need > 0) next.amount = need
      else if (need > 0 && Number.isFinite(next.amount) && next.amount > need) next.amount = need
    }
    if (next.targetId !== draft.targetId) { setMoonParentId(moonParent(next.targetId) ?? null); setView(mapView(next.targetId)) }
    setDraft(next); setSavedId(null)
  }
  const save = () => { const plan = { ...draft, id: `self-plan-${crypto.randomUUID()}`, createdAt: Date.now() }; onSave(plan); setDraft(plan); setSavedId(plan.id) }
  const selectSaved = (id: string) => {
    const plan = player.missionPlans?.[id]
    if (plan) { setDraft(plan); setSavedId(plan.id); setMoonParentId(moonParent(plan.targetId) ?? null); setView(mapView(plan.targetId)) } else setSavedId(null)
  }
  const savedPlan = savedId ? player.missionPlans?.[savedId] : undefined
  const reviewReady = !!savedPlan && !quote.issues.length

  return <div className={`${board.scene} ${styles.root} ${embedded ? styles.embedded : ''}`} data-testid="mission-planner" data-component="mission-planner">
    <PlannerHeader embedded={embedded} onBack={onBack} />
    <main className={styles.layout}>
      {!embedded && <PlannerChart
        mapOpen={mapOpen}
        onMapOpenChange={setMapOpen}
        mapTargets={mapTargets}
        view={view}
        moonParentId={moonParentId}
        onOpenMoons={id => { setMoonParentId(id); setView('moons') }}
        onView={setView}
        selectedId={draft.targetId}
        targets={targets}
        onPickTarget={targetId => change({ targetId })}
        target={target}
      />}
      <section className={styles.console} aria-label="Mission plan controls">
        <div className={styles.formFields}>
          <PlannerSavedPlans saved={saved} savedId={savedId} player={player} catalog={catalog} onSelect={selectSaved} />
          <PlannerTargetFields
            construction={construction}
            destinationLabel={target?.name ?? initialPlan?.targetId ?? ''}
            zone={draft.zone}
            work={draft.work}
            targetId={draft.targetId}
            sourceWorld={sourceWorld ? { id: sourceWorld.id, name: sourceWorld.name } : undefined}
            targets={targets}
            onChange={change}
          />
          {draft.work === 'mine' && intelligence && <PlannerProbeFindings intelligence={intelligence} catalog={catalog} targetName={target?.name} />}
          <PlannerCargoFields
            work={draft.work}
            mineral={draft.mineral}
            minerals={minerals}
            stash={player.stash}
            construction={construction}
            canLoadRover={hasOutpostAtTarget(player, draft.targetId)}
            loadRover={draft.loadRover}
            amount={draft.amount}
            requiredAmount={construction && draft.work === 'deliver' && draft.mineral ? partsNeeded(draft.mineral) : undefined}
            catalog={catalog}
            onChange={change}
          />
        </div>
        <div className={styles.briefFields}>
          <PlannerFlightBrief
            quote={quote}
            work={draft.work}
            amount={draft.amount}
            mineral={draft.mineral}
            target={target}
            targetId={draft.targetId}
            zoneAtTarget={player.landedSites?.[draft.targetId]?.zone}
            catalog={catalog}
            cache={cache}
            zone={draft.zone}
            landsAtSavedZone={!!draft.zone && player.landedSites?.[draft.targetId]?.zone === draft.zone}
            onScan={onScan}
          />
          <PlannerActionBar
            issues={quote.issues}
            activeMission={!!player.activeMission}
            preparingRover={preparingRover}
            reviewReady={reviewReady}
            savedId={savedId}
            savedPlanId={savedPlan?.id}
            targetName={target?.name}
            onSave={save}
            onReview={onReview}
          />
        </div>
      </section>
    </main>
  </div>
}
