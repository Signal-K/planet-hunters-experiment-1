'use client'

import type { CompletedMissionRecord, Player } from '@/lib/game-types'
import { useState } from 'react'
import type { Client, Mission, Target } from '@/lib/data'
import { formatCurrency } from '@/lib/format'
import { canonicalSaturnLabel } from '@/lib/saturn-label'
import { retiredMissionDescription, transitLogRecords } from '@/lib/mission-log'
import { probeAnalyses } from '@/lib/probes/survey-probe'
import DestinationLandscape, { type VistaTarget } from '@/components/game/screens/DestinationLandscape'
import BoardFrame from '@/components/layout/frame/BoardFrame'
import styles from './MissionHistoryScreen.module.css'

interface MissionHistoryScreenProps {
  records: CompletedMissionRecord[]
  clients?: Record<string, Client>
  targets?: Target[]
  missions?: Mission[]
  player?: Player
  onNewMission: () => void
  onResumeMission?: () => void
  onBack: () => void
}

function formatCompletedAt(value: number): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'DATE UNKNOWN'
  return date.toISOString().slice(0, 10)
}

function vistaTarget(record: CompletedMissionRecord, missions: Mission[], targets: Target[]): VistaTarget {
  const mission = missions.find(item => item.id === record.id)
  const id = record.targetId ?? mission?.targetId
  const named = targets.find(item => item.id === id || (record.targetName != null && item.name === record.targetName))
  if (named) return { id: named.id, type: named.type, archetype: named.archetype ?? null }
  if (record.kind === 'transit') return { id: 'transit-telescope', type: 'planet', archetype: null }
  return { id: id || record.title, type: 'asteroid', archetype: null }
}

export default function MissionHistoryScreen({ records, targets = [], missions = [], player, onNewMission, onResumeMission, onBack }: MissionHistoryScreenProps) {
  const [openKey, setOpenKey] = useState<string | null>(null)
  const recordKey = (record: CompletedMissionRecord) => record.runId ?? `${record.id}-${record.completedAt}`
  const ordered = [...records, ...transitLogRecords(player ?? {})].sort((a, b) => b.completedAt - a.completedAt)
  const missionEntries = ordered.filter(record => record.kind !== 'transit').length
  const lifetimeCompleted = Math.max(player?.missionsDone ?? 0, missionEntries)

  const clientRuns = ordered.filter(record => record.kind !== 'transit' && record.kind !== 'program').length
  const ownRuns = ordered.filter(record => record.kind === 'program').length
  const transits = ordered.filter(record => record.kind === 'transit').length
  const legacyCompleted = Math.max(0, lifetimeCompleted - missionEntries)

  return (
    <section className={styles.screen} data-testid="mission-history-screen">
      <BoardFrame header={<div className={styles.header}>
        <button type="button" className="ln-btn ln-btn--ghost" onClick={onBack} aria-label="Back to base">Back</button>
        <h1>Agency Hub</h1>
      </div>} scene={{ kind: 'planet-surface', locationId: 'earth', structureIds: player?.placed ?? [] }}>
      <div className={styles.shell}>
      <aside className={styles.overview}>
        <h2>{player?.activeMission ? 'Your flight is in progress' : 'Start your next mission'}</h2>
        <p>{player?.activeMission?.label ?? 'Choose a client contract or plan a flight for your agency.'}</p>
        {onResumeMission && <button type="button" className="ln-btn ln-btn--primary" data-testid="agency-resume-mission" onClick={onResumeMission}>Resume mission</button>}
        <button type="button" className={`ln-btn ${onResumeMission ? 'ln-btn--secondary' : 'ln-btn--primary'}`} data-testid="agency-new-mission" onClick={onNewMission}>New mission</button>
        <div className={styles.stats}>
          <p className={styles.stat}><span className={styles.count}>{lifetimeCompleted}</span><strong>MISSIONS COMPLETED</strong></p>
          <p className={styles.stat}><span className={styles.count}>{clientRuns}</span><strong>CLIENT RUNS</strong></p>
          <p className={styles.stat}><span className={styles.count}>{ownRuns}</span><strong>OWN RUNS</strong></p>
          <p className={styles.stat}><span className={styles.count}>{transits}</span><strong>TRANSITS</strong></p>
        </div>
      </aside>
      <div className={styles.history}>
        <h2>Mission log</h2>
        {Object.keys(player?.legacyDiscoveredBodies ?? {}).length > 0 && (
          <div className={styles.empty}>
            <div className={styles.emptyKicker}>Star Sailors discoveries</div>
            {Object.entries(player?.legacyDiscoveredBodies ?? {}).map(([id, body]) => (
              <p key={id} className={styles.emptyMessage}>
                Body #{body.anomalyId} · Discovered{body.rover ? ' · Rover on site' : ''}
              </p>
            ))}
          </div>
        )}
        {player && (Object.keys(player.asteroidClassifications ?? {}).length > 0 || Object.keys(player.saturnClassifications ?? {}).length > 0 || Object.keys(player.radioMeteorClassifications ?? {}).length > 0 || Object.keys(player.probes ?? {}).length > 0 || Object.keys(player.probeObservations ?? {}).length > 0 || Object.keys(player.moonSurveyCharts ?? {}).length > 0) && (
          <section className={styles.scienceArchive} aria-label="Citizen science archive" data-testid="science-archive">
            <h3>Citizen science archive</h3>
            <p>Past work is saved here while these activities are paused.</p>
            {Object.values(player.asteroidClassifications ?? {}).map(entry => <details key={`asteroid:${entry.candidateId}`}><summary>Asteroid {entry.candidateId} · {formatCompletedAt(entry.submittedAt)}</summary><p>Verdict: {entry.verdict.replaceAll('_', ' ')}</p></details>)}
            {Object.values(player.saturnClassifications ?? {}).map(entry => <details key={`saturn:${entry.candidateId}`}><summary>Saturn frame {entry.candidateId} · {formatCompletedAt(entry.submittedAt)}</summary><p>Verdict: {entry.verdict} · {entry.cells ? `${Object.keys(entry.cells).length} of 9 squares recorded` : 'Whole frame recorded'}</p>{entry.cells && <ul>{Object.entries(entry.cells).map(([id, cell]) => <li key={id}>Square {Number(id) + 1}: {cell.verdict}{cell.storm ? ' · storm' : ''}</li>)}</ul>}</details>)}
            {Object.values(player.radioMeteorClassifications ?? {}).map(entry => <details key={`radio:${entry.subjectId}`}><summary>Radio meteor {entry.subjectId} · {formatCompletedAt(entry.submittedAt)}</summary><p>{entry.eventId ?? 'Earlier recording'} · {entry.filename || 'Recording'} · {(entry.boxes ?? []).length} marked regions</p>{(entry.boxes ?? []).map((box, index) => <p key={index}>Region {index + 1}: x {box.x}, y {box.y}, width {box.width}, height {box.height}</p>)}</details>)}
            {Object.entries(player.probes ?? {}).map(([id, probe]) => <details key={`probe:${id}`}><summary>Survey probe · {targets.find(target => target.id === id)?.name ?? id}</summary><p>Launched {formatCompletedAt(probe.launchedAt)} · {Object.keys(probe.readings ?? {}).length} surface sectors downloaded</p>{Object.entries(probe.readings ?? {}).map(([sector, reading]) => <p key={sector}>Sector {sector}: {(reading.deposits ?? []).join(', ') || 'No deposits recorded'}{probeAnalyses(reading).map((analysis, index) => ` · spectrum ${index + 1}: ${analysis.wavelengths.join(', ')} nm (${formatCompletedAt(analysis.at)})`)}</p>)}{Object.entries(probe.subsurface ?? {}).map(([level, pass]) => <div key={level}><p>Subsurface level {level}: {Object.keys(pass.readings).length} sectors downloaded</p>{Object.entries(pass.readings).map(([sector, reading]) => <p key={sector}>Sector {sector}: {(reading.deposits ?? []).join(', ') || 'No deposits recorded'}{probeAnalyses(reading).map((analysis, index) => ` · spectrum ${index + 1}: ${analysis.wavelengths.join(', ')} nm (${formatCompletedAt(analysis.at)})`)}</p>)}</div>)}</details>)}
            {Object.values(player.probeObservations ?? {}).map(entry => <details key={`observation:${entry.id}`}><summary>Field camera · {entry.eventId} · {formatCompletedAt(entry.observedAt)}</summary><p>Moon · bearing {entry.bearing}° · distance {entry.distance}</p></details>)}
            {Object.entries(player.moonSurveyCharts ?? {}).map(([id, chart]) => <details key={`chart:${id}`}><summary>Moon survey chart · {chart.moonId}</summary><p>{chart.tier} · {formatCompletedAt(chart.completedAt)}{chart.frameId ? ` · frame ${chart.frameId}` : ''}</p></details>)}
          </section>
        )}
        {ordered.length === 0 ? (
          <div className={styles.empty}>
            <div className={styles.emptyKicker}>Archive status</div>
            <p className={styles.emptyMessage}>
              {legacyCompleted > 0
                ? `${legacyCompleted} completed ${legacyCompleted === 1 ? 'mission predates' : 'missions predate'} detailed mission records. New missions will appear here with their full debrief.`
                : 'No completed missions yet. Choose a contract from the Mission Board to start your log.'}
            </p>
          </div>
        ) : (
          <div className={styles.list}>
            {ordered.map((record, index) => {
              const key = recordKey(record)
              const open = openKey === key
              const mission = missions.find(item => item.id === record.id)
              const title = canonicalSaturnLabel(record.title)
              const place = vistaTarget(record, missions, targets)
              return (
                <article className={styles.record} key={key} data-open={open || undefined} >
                  <button type="button" className={styles.recordButton} aria-expanded={open} data-testid={`mission-log-entry-${index}`} onClick={() => setOpenKey(open ? null : key)}>
                    <DestinationLandscape className={styles.vista} variant="card" target={place} />
                    <span className={styles.recordCopy}>
                      <span className={styles.index}>{String(ordered.length - index).padStart(2, '0')}</span>
                      <span className={styles.recordTitle}>{title}</span>
                      <span className={styles.recordMeta}>{record.kind === 'transit' ? 'TRANSIT TELESCOPE' : record.kind === 'program' ? 'OWN PROGRAM' : record.clientName ?? 'CLIENT OPERATION'}{record.targetName ? ` · ${record.targetName}` : ''}</span>
                      <time className={styles.date} dateTime={Number.isFinite(new Date(record.completedAt).getTime()) ? new Date(record.completedAt).toISOString() : undefined}>{formatCompletedAt(record.completedAt)}</time>
                    </span>
                  </button>
                  {open && (
                    <div className={styles.debrief} data-testid="mission-log-debrief">
                      <div className={styles.kicker}>Debrief</div>
                      <p>{record.kind === 'transit' ? 'You classified a light curve from your Space Telescope.' : mission ? canonicalSaturnLabel(mission.brief) : retiredMissionDescription(record.id) ?? 'Filed to your record.'}</p>
                      {record.kind === 'transit' && (player?.tessClassifications?.[record.id.slice('transit:'.length)]?.ranges ?? []).map((range, index) => <p key={index}>Marked range {index + 1}: {range.x1}–{range.x2} days</p>)}
                      <dl>
                        <div><dt>Result</dt><dd>Completed {formatCompletedAt(record.completedAt)}</dd></div>
                        {record.targetName && <div><dt>{record.kind === 'transit' ? 'Verdict' : 'Target'}</dt><dd>{record.targetName}</dd></div>}
                        {mission && record.kind !== 'program' && mission.payout.francs > 0 && <div><dt>Payout</dt><dd>{formatCurrency(mission.payout.francs)}</dd></div>}
                      </dl>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>
      </div>
      </BoardFrame>
    </section>
  )
}
