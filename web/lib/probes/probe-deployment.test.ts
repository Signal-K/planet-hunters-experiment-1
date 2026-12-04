import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE } from '@/lib/game-state'
import { applyAbandonMission } from '@/lib/systems/ProgressionSystem'
import { archivedProbeBlocksLaunch, deployMissionProbe, probeDeploymentPending } from './probe-deployment'

describe('probe deployment', () => {
  it('blocks review until this flight puts its probe in orbit, then stays idempotent', () => {
    const pending = { ...DEFAULT_STATE.player, probeDeployment: { missionId: 'survey-1', targetId: 'mars' } }
    expect(probeDeploymentPending(pending, 'survey-1')).toBe(true)
    expect(deployMissionProbe(pending, 'another-flight', 100)).toBe(pending)
    const deployed = deployMissionProbe(pending, 'survey-1', 100, 4)
    expect(deployed.probes?.mars).toMatchObject({ launchedAt: 100, scanStartedAt: null, goalSectors: 4 })
    expect(probeDeploymentPending(deployed, 'survey-1')).toBe(false)
    expect(deployMissionProbe(deployed, 'survey-1', 200)).toBe(deployed)
  })

  it('preserves legacy debriefs and permits failed flights to end', () => {
    expect(probeDeploymentPending(DEFAULT_STATE.player, 'legacy-flight')).toBe(false)
    expect(probeDeploymentPending({ ...DEFAULT_STATE.player, shipDestroyed: true, probeDeployment: { missionId: 'survey-1', targetId: 'mars' } }, 'survey-1')).toBe(false)
  })

  it('does not overwrite an archived probe record', () => {
    const pending = { ...DEFAULT_STATE.player, probeDeployment: { missionId: 'survey-1', targetId: 'mars' }, probes: { mars: { launchedAt: 10, archivedAt: 20, readings: {} } } }
    expect(deployMissionProbe(pending, 'survey-1', 100)).toBe(pending)
    expect(probeDeploymentPending(pending, 'survey-1')).toBe(true)
    const probe = { payload: { type: 'satellite' as const, name: 'Survey probe', cargoCost: 0, instrumentId: 'survey-probe' as const } }
    expect(archivedProbeBlocksLaunch(pending, probe, 'mars')).toBe(true)
    expect(archivedProbeBlocksLaunch(pending, probe, 'venus')).toBe(false)
    expect(archivedProbeBlocksLaunch(pending, { payload: undefined }, 'mars')).toBe(false)
    const cancelled = applyAbandonMission({ ...DEFAULT_STATE, missionId: 'survey-1', targetId: 'mars', player: pending }, [], { waivePenalty: true })
    expect(cancelled.player.probes?.mars).toEqual(pending.probes.mars)
    expect(cancelled.player.probeDeployment).toBeUndefined()
    expect(cancelled.missionId).toBeNull()
  })
})
