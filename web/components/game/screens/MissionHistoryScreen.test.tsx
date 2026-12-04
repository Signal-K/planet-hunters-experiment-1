import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import MissionHistoryScreen from './MissionHistoryScreen'

describe('MissionHistoryScreen', () => {
  it('shows completed operations in reverse completion order', () => {
    const markup = renderToStaticMarkup(
      <MissionHistoryScreen
        onNewMission={() => {}} onBack={() => {}}
        records={[
          { id: 'old', title: 'Old Survey', targetName: 'Mars', completedAt: 100, runId: 'run-old' },
          { id: 'new', title: 'New Survey', clientName: 'Meridian', targetName: 'Luna', completedAt: 200, runId: 'run-new' },
        ]}
      />,
    )

    expect(markup.indexOf('New Survey')).toBeLessThan(markup.indexOf('Old Survey'))
    expect(markup).toContain('MISSIONS COMPLETED')
    expect(markup).toContain('Meridian')
    expect(markup).not.toContain('AFFINITY')
    expect(markup).not.toContain('PROGRAM RIGHTS')
  })

  it('explains how to start when the log is empty', () => {
    const markup = renderToStaticMarkup(<MissionHistoryScreen onNewMission={() => {}} onBack={() => {}} records={[]} />)
    expect(markup).toContain('No completed missions yet')
    expect(markup).toContain('Archive status')
    expect(markup).toContain('agency-new-mission')
    expect(markup).toContain('Agency Hub')
    expect(markup).not.toContain('emptySlots')
  })

  it('explains legacy completions instead of contradicting the lifetime count', () => {
    const markup = renderToStaticMarkup(
      <MissionHistoryScreen
        onNewMission={() => {}} onBack={() => {}}
        records={[]}
        player={{ missionsDone: 1 } as never}
      />,
    )

    expect(markup).toContain('1 completed mission predates detailed mission records')
    expect(markup).not.toContain('No completed missions yet')
  })

  it('lists a classified transit alongside missions', () => {
    const markup = renderToStaticMarkup(
      <MissionHistoryScreen
        onNewMission={() => {}} onBack={() => {}}
        records={[{ id: 'm', title: 'Iron Run', clientName: 'Meridian', completedAt: 100, runId: 'run-m' }]}
        player={{
          missionsDone: 1,
          tessClassifications: { 'toi-9': { subjectId: 'toi-9', verdict: 'planet', ranges: [], submittedAt: 300 } },
        } as never}
      />,
    )

    expect(markup).toContain('Transit classified')
    expect(markup).toContain('TRANSIT TELESCOPE')
    expect(markup.indexOf('Transit classified')).toBeLessThan(markup.indexOf('Iron Run'))
    expect(markup).not.toContain('No completed missions yet')
  })

  it('does not count a transit as a completed mission', () => {
    const markup = renderToStaticMarkup(
      <MissionHistoryScreen
        onNewMission={() => {}} onBack={() => {}}
        records={[]}
        player={{
          missionsDone: 0,
          tessClassifications: { 'toi-9': { subjectId: 'toi-9', verdict: 'unsure', ranges: [], submittedAt: 300 } },
        } as never}
      />,
    )
    expect(markup).toMatch(/>0<\/span><strong>MISSIONS COMPLETED/)
  })
  it('shows saved science records and partial probe work in the archive', () => {
    const markup = renderToStaticMarkup(<MissionHistoryScreen onNewMission={() => {}} onBack={() => {}} records={[]} player={{
      asteroidClassifications: { a: { candidateId: 'a', verdict: 'likely_real', submittedAt: 100 } },
      saturnClassifications: { s: { candidateId: 's', verdict: 'yes', submittedAt: 100, badgeTier: null, cells: { 0: { verdict: 'yes', storm: true, submittedAt: 100 } } } },
      radioMeteorClassifications: { r: { subjectId: 'r', eventId: 'orionids-2026', filename: 'recording', boxes: [], submittedAt: 100 } },
      probes: { mars: { launchedAt: 100, readings: { '0_0': { at: 100, marked: [], deposits: ['iron'], analysis: { at: 101, wavelengths: [1000] }, analysisHistory: [{ at: 102, wavelengths: [1100] }] } }, subsurface: { 2: { startedAt: 100, readings: { '1_0': { at: 100, marked: [], deposits: ['nickel'] } } } } } },
      probeObservations: { o: { id: 'o', eventId: 'orionids-2026', observedAt: 100, bearing: 30, distance: 5 } },
    } as never} />)
    expect(markup).toContain('Citizen science archive')
    expect(markup).toContain('Asteroid a')
    expect(markup).toContain('Saturn frame s')
    expect(markup).toContain('1 of 9 squares recorded')
    expect(markup).toContain('Radio meteor r')
    expect(markup).toContain('Sector 0_0: iron')
    expect(markup).toContain('1000 nm')
    expect(markup).toContain('1100 nm')
    expect(markup).toContain('Sector 1_0: nickel')
    expect(markup).toContain('Field camera')
  })

})
