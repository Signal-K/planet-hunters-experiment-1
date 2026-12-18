'use client'
import { communityWorlds } from '@/lib/agency/community'
import { useEffect, useState } from 'react'
import type { Catalog } from '@/lib/catalog'
import type { Player } from '@/lib/game-types'
import { GalaxyMap } from '@/components/game/MissionBoard'
import { plannerTargets, plannerMinerals, planQuote, deliveryCache, CONSTRUCTION_PARTS_REQUIREMENTS, type MissionPlan, type PlannedWork } from '@/lib/mission-planner'
import { miningIntelligence } from '@/lib/probes/mining-intelligence'
import { supportsSolarField } from '@/lib/takeon/solarField'
import { MISSION_ZONES, type MissionZone } from '@/lib/data/mission-zone'
import { pendingMiningPlan, clearMiningPlan } from '@/lib/mission-planner-nav'
import { moonParent } from '@/lib/solar-moons'
import { hasOutpostAtTarget } from '@/lib/systems/MiningSettlementSystem'
import board from '@/components/game/MissionBoard.module.css'
import styles from './MissionPlannerScreen.module.css'

const duration = (ms: number) => ms < 60_000 ? `${Math.ceil(ms / 1000)} s` : `${Math.floor(ms / 60_000)} min ${Math.ceil(ms % 60_000 / 1000)} s`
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
  const availableMinerals = (body: typeof target, work: PlannedWork) => plannerMinerals(player, body, catalog, work)
    .filter(id => !construction || Object.prototype.hasOwnProperty.call(CONSTRUCTION_PARTS_REQUIREMENTS, id))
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
    if (next.targetId !== draft.targetId) { setMoonParentId(moonParent(next.targetId) ?? null); setView(mapView(next.targetId)) }
    setDraft(next); setSavedId(null)
  }
  const save = () => { const plan = { ...draft, id: `self-plan-${crypto.randomUUID()}`, createdAt: Date.now() }; onSave(plan); setDraft(plan); setSavedId(plan.id) }
  const savedPlan = savedId ? player.missionPlans?.[savedId] : undefined
  const reviewReady = !!savedPlan && !quote.issues.length
  return <div className={`${board.scene} ${styles.root} ${embedded ? styles.embedded : ''}`} data-testid="mission-planner" data-component="mission-planner">
    <header className={styles.header}><button onClick={onBack}>{embedded ? '‹ Location missions' : '‹ Mission board'}</button><div><span>YOUR PROGRAM / FLIGHT PLANNING</span><h1>Plan your mission</h1></div></header>
    <main className={styles.layout}>
      {!embedded && <details className={styles.chart} open={mapOpen} onToggle={event => setMapOpen(event.currentTarget.open)}><summary>Destination map</summary><div className={styles.mapViewport}>
        <GalaxyMap targets={mapTargets} mode="pick" view={view} moonParentId={moonParentId} onOpenMoons={id => { setMoonParentId(id); setView('moons') }} onView={setView} selectedId={draft.targetId} candidates={targets.map(target => target.id)} onPick={targetId => { if (targets.some(body => body.id === targetId)) change({ targetId }) }} />
        <div className={styles.mapLabel}><strong>{target?.name ?? 'Choose a destination'}</strong><span>{target ? `Orbit ${target.orbit} · ${target.type}` : 'Only reachable bodies are offered'}</span></div>
      </div></details>}
      <section className={styles.console} aria-label="Mission plan controls">
        <details><summary>Saved plans</summary><label>Saved plans<select aria-label="Saved plans" value={savedId && player.missionPlans?.[savedId] ? savedId : ''} onChange={event => { const plan = player.missionPlans?.[event.target.value]; if (plan) { setDraft(plan); setSavedId(plan.id); setMoonParentId(moonParent(plan.targetId) ?? null); setView(mapView(plan.targetId)) } else setSavedId(null) }}><option value="">New plan</option>{saved.map(plan => <option key={plan.id} value={plan.id}>{plan.work} · {catalog.targets.find(target => target.id === plan.targetId)?.name ?? plan.targetId} · {plan.amount}</option>)}</select></label></details>

        {construction ? <p><strong>Construction parts for {target?.name ?? initialPlan?.targetId} · {draft.zone} landing site</strong></p> : <>
        <fieldset><legend>Work</legend><div className={styles.work}>{(['mine', 'deliver'] as PlannedWork[]).map(work => <button key={work} data-testid={`planner-work-${work}`} aria-pressed={draft.work === work} onClick={() => change({ work, amount: 3 })}>{work}</button>)}</div></fieldset>
        <label>Destination<select aria-label="Destination" data-testid="planner-destination" value={draft.targetId} onChange={event => change({ targetId: event.target.value })}>{sourceWorld && !targets.some(target => target.id === sourceWorld.id) && <option value={sourceWorld.id} disabled>{sourceWorld.name} · requirements not met</option>}{targets.map(target => <option key={target.id} value={target.id}>{target.name} · orbit {target.orbit}</option>)}</select></label>
        {process.env.NEXT_PUBLIC_TAKEON_SOLAR_PREVIEW === '1' && supportsSolarField(draft.targetId) && <label>Landing site<select aria-label="Landing site" data-testid="planner-zone" value={draft.zone ?? ''} onChange={event => change({ zone: event.target.value ? event.target.value as MissionZone : undefined })}><option value="">Standard site</option>{MISSION_ZONES.map(site => <option key={site} value={site}>{({ prime: 'Prime meridian · 0°', east: 'East · 90°', opposite: 'Far side · 180°', west: 'West · 90°' })[site]}</option>)}</select></label>}
        </>}
        {draft.work === 'mine' && intelligence && <details className={styles.intelligence} data-testid="planner-probe-findings"><summary>Probe findings</summary>
          <h2>Probe findings</h2>
          {intelligence.sectors.length ? <>
            <p>{intelligence.sectors.length}/{intelligence.totalSectors} sectors on file · {intelligence.personalSectors} downloaded by you · {intelligence.sharedSectors} shared by the community. Coverage counts overlapping sectors once.</p>
            <ul>{intelligence.findings.map(row => <li key={row.mineral}><strong>{catalog.minerals[row.mineral]?.name ?? row.mineral}</strong> · about {row.tonnes.toLocaleString('en-GB')} t across {row.sectors} sector{row.sectors === 1 ? '' : 's'}</li>)}</ul>
            {!intelligence.findings.length && <p>No mineral deposits found in these sectors.</p>}
            <p>Survey estimates describe deposits, not the pieces your rocket can carry. Use these findings to decide where to mine.</p>
          </> : <p>No probe readings on file for {target?.name}. The body's known composition guides the deposits; you can still plan a flight. Scan the location to chart it.</p>}
        </details>}
        <label>{draft.work === 'deliver' ? 'Ore from your Surface Silo' : 'Ore to mine'}<select aria-label="Mineral" value={draft.mineral} onChange={event => change({ mineral: event.target.value })}>{minerals.length ? minerals.map(id => <option key={id} value={id}>{catalog.minerals[id].name}{draft.work === 'deliver' ? ` · ${player.stash?.[id] ?? 0} in Surface Silo` : ''}</option>) : <option value="">{construction ? 'No construction materials in your Surface Silo' : 'No ore available'}</option>}</select></label>
        {draft.work === 'mine' && hasOutpostAtTarget(player, draft.targetId) && <label className={styles.roverLoad}><input aria-label="Load a surface rover payload" type="checkbox" checked={!!draft.loadRover} onChange={event => change({ loadRover: event.target.checked })} /> Load a surface rover payload</label>}
        {draft.work !== 'mine' && <label>Pieces<div className={styles.amount}><button aria-label="Decrease amount" onClick={() => change({ amount: Math.max(1, draft.amount - 1) })}>−</button><input aria-label="Amount" type="number" min="1" max="999" step="1" value={draft.amount} onChange={event => change({ amount: Number(event.target.value) })} /><button aria-label="Increase amount" onClick={() => change({ amount: draft.amount + 1 })}>+</button></div></label>}
        {quote.mission && <details className={styles.readout} data-testid="planner-estimate"><summary>Flight requirements and expected return</summary>
          <h2>Flight brief</h2><dl><div><dt>Cargo required</dt><dd>{quote.mission.requires.cargo_min} U</dd></div><div><dt>Range required</dt><dd>Orbit {target?.orbit}</dd></div><div><dt>Laser required</dt><dd>{draft.work === 'mine' ? `T${quote.mission.requires.drill_tier}` : 'None'}</dd></div><div><dt>Outbound flight</dt><dd>{duration(quote.outboundMs)} · boost can shorten it</dd></div><div><dt>Agency rocket</dt><dd>{quote.rocket?.name ?? 'No available rocket fits'}</dd></div></dl>
          <p data-testid="planner-return">{draft.work === 'mine' ? `Mine what you find and bring it home to your silo.` : draft.zone && player.landedSites?.[draft.targetId]?.zone === draft.zone ? `${draft.amount} ${catalog.minerals[draft.mineral]?.name ?? 'ore'} ships from Earth to the saved ${draft.zone} site at ${target?.name} for outpost construction.` : `${draft.amount} ${catalog.minerals[draft.mineral]?.name ?? 'ore'} moves from Earth to your forward cache at ${target?.name}. No franc payout. Cache now: ${Object.entries(cache).map(([id, n]) => `${n} ${catalog.minerals[id]?.name ?? id}`).join(', ') || 'empty'}.`}</p>
        </details>}
        {quote.issues.some(issue => issue.startsWith('Scan this location')) && onScan && <button type="button" onClick={() => onScan(draft.targetId)}>Scan location →</button>}
      {quote.issues.length > 0 && <ul className={styles.issues} role="status">{quote.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
        {player.activeMission && <p role="status">Your current flight stays active while you plan. Reviewing this saved plan parks that flight so you can resume it later.</p>}
        <div className={styles.actionBar}>
          <footer className={styles.actions}><button data-testid="planner-save" disabled={!!quote.issues.length} onClick={save}>{preparingRover ? 'Save rover plan' : 'Save plan'}</button><button className={styles.primary} data-testid="planner-review" aria-describedby="planner-review-status" disabled={!reviewReady} onClick={() => reviewReady && savedPlan && onReview(savedPlan.id)}>{preparingRover ? 'Prepare rover →' : 'Review & launch →'}</button></footer>
          <p id="planner-review-status" role="status">{quote.issues.length ? 'Resolve the requirements above before you can continue.' : preparingRover ? reviewReady ? `Plan saved. Prepare the ${target?.name ?? 'surface'} rover, then return to the saved site to dispatch it. Do not launch a mining flight.` : savedId ? 'Saving the rover plan…' : 'Save the rover plan to prepare its payload.' : reviewReady ? 'Plan saved. Review opens the usual rocket and launch checks.' : savedId ? 'Saving the plan…' : 'Save this plan to review the launch.'}</p>
        </div>
      </section>
    </main>
  </div>
}
