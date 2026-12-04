'use client'

import { useEffect, useState } from 'react'
import type { TessCandidate, TessVerdict } from '@/lib/data'
import type { Player } from '@/lib/game-types'
import { fetchReviewableTessCandidates } from '@/lib/tess-subjects'
import { planetHunterCandidates } from '@/lib/planet-hunters'
import styles from './PlanetHuntersScreen.module.css'

interface Props {
  player: Player
  onBack: () => void
  onLaunch: () => void
  onClassify: (subjectId: string, verdict: TessVerdict) => Promise<void>
}

export default function PlanetHuntersScreen({ player, onBack, onLaunch, onClassify }: Props) {
  const [candidates, setCandidates] = useState<TessCandidate[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [history, setHistory] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const launched = !!player.transitSatelliteLaunchedAt || !!player.deepSpaceTelescopeLaunchedAt || !!player.deepSpaceTelescopeBuilt
  useEffect(() => {
    if (!launched) return
    let alive = true
    setStatus('loading')
    fetchReviewableTessCandidates().then(rows => { if (alive) { setCandidates(rows); setStatus('ready') } }).catch(() => { if (alive) setStatus('error') })
    return () => { alive = false }
  }, [launched])
  const remaining = planetHunterCandidates(candidates, player)
  const current = remaining[0]
  const records = Object.values(player.tessClassifications ?? {}).sort((a, b) => b.submittedAt - a.submittedAt)
  const submit = async (verdict: TessVerdict) => {
    if (!current || busy) return
    setBusy(true)
    setMessage('')
    try { await onClassify(current.id, verdict); setMessage('Classification saved on this device and queued for sync.') }
    catch { setMessage('Could not save this classification. Please try again.') }
    finally { setBusy(false) }
  }
  return <section className={styles.screen} data-screen="tess-discovery" data-testid="planet-hunters-screen">
    <header className={styles.header}><button onClick={onBack}>‹ Base</button><div><span>EARTH ORBIT</span><h1>Planet Hunters</h1></div></header>
    <main className={styles.content}>
      <nav className={styles.tabs} aria-label="Planet Hunters views"><button aria-pressed={!history} onClick={() => setHistory(false)}>Anomalies</button><button aria-pressed={history} onClick={() => setHistory(true)}>My classifications ({records.length})</button></nav>
      {history ? <section aria-label="Previous classifications"><h2>Your classifications</h2>{records.length === 0 ? <p>No classifications yet.</p> : <ol className={styles.history}>{records.map(record => <li key={record.subjectId}><strong>{record.subjectId}</strong><span>{record.verdict.replaceAll('_', ' ')}</span><span>{Number.isFinite(record.submittedAt) ? new Date(record.submittedAt).toLocaleDateString() : 'Date unknown'}</span>{record.ranges?.length > 0 && <span>{record.ranges.map(range => `${range.x1}–${range.x2}`).join(', ')} days marked</span>}</li>)}</ol>}</section>
      : !launched ? <section><h2>Put a telescope in orbit</h2><p>Launch your space telescope around Earth to inspect observations for possible planets.</p><button className={styles.primary} onClick={onLaunch}>Plan telescope launch</button></section>
      : status === 'loading' ? <p role="status">Loading observations…</p>
      : status === 'error' ? <p role="alert">Could not load observations. Check your connection and return to try again.</p>
      : !current ? <p>No unclassified observations are available right now. Your previous work is in My classifications.</p>
      : <article className={styles.observation}><span>OBSERVATION {candidates.length - remaining.length + 1} / {candidates.length}</span><h2>{current.toi || current.host || current.id}</h2><p>Look for a repeating dip in the star’s brightness. Does this look like a planet passing in front of the star?</p>
        {current.lightcurvePoints?.length ? <Lightcurve points={current.lightcurvePoints} /> : <p className={styles.notice}>The brightness plot is unavailable for this observation. You can skip it if there isn’t enough information to decide.</p>}
        <p>Star: {current.host || current.ticId || current.id} · Sector: {current.sector || 'unknown'}</p><div className={styles.actions}><button disabled={busy || !current.lightcurvePoints?.length} onClick={() => void submit('planet')}>Possible planet</button><button disabled={busy || !current.lightcurvePoints?.length} onClick={() => void submit('not_planet')}>Not a planet</button><button disabled={busy} onClick={() => void submit('unsure')}>Unsure</button></div></article>}
      {message && <p role="status">{message}</p>}
    </main>
  </section>
}

function Lightcurve({ points }: { points: Array<{ x: number; y: number }> }) {
  const valid = points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
  if (valid.length < 2) return <p>Not enough brightness readings to draw a plot.</p>
  const { xmin, xmax, ymin, ymax } = valid.reduce((bounds, p) => ({ xmin: Math.min(bounds.xmin, p.x), xmax: Math.max(bounds.xmax, p.x), ymin: Math.min(bounds.ymin, p.y), ymax: Math.max(bounds.ymax, p.y) }), { xmin: Infinity, xmax: -Infinity, ymin: Infinity, ymax: -Infinity })
  const stride = Math.max(1, Math.ceil(valid.length / 2000))
  const path = valid.filter((_, index) => index % stride === 0).map(p => `${((p.x - xmin) / (xmax - xmin || 1) * 960 + 20).toFixed(1)},${(180 - (p.y - ymin) / (ymax - ymin || 1) * 160).toFixed(1)}`).join(' ')
  return <figure className={styles.plot}><svg viewBox="0 0 1000 200" role="img" aria-label="Star brightness over time"><polyline points={path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg><figcaption>Brightness over time · horizontal axis: days</figcaption></figure>
}
