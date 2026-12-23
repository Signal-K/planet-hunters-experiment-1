import { describe, expect, it } from 'vitest'
import { consensusRequestFor, stateLabel, tessConsensusReadout, type ConsensusOverview } from './consensus'

describe('consensus stateLabel', () => {
  const base = { supports: 0, disputes: 0, required: 4 }
  it('says what a requester is waiting for', () => {
    expect(stateLabel({ ...base, state: 'open' })).toBe('Waiting for reviewers')
    expect(stateLabel({ ...base, state: 'open', supports: 2 })).toBe('2 of 4 supports')
    expect(stateLabel({ ...base, state: 'verified', supports: 4 })).toBe('Verified')
    expect(stateLabel({ ...base, state: 'disputed', disputes: 4 })).toBe('Disputed')
  })
})

describe('Planet Hunters consensus readout', () => {
  it('shares only the player verdict and dip marks', () => {
    const readout = tessConsensusReadout({ verdict: 'planet', ranges: [{ x1: 0.701, x2: 0.823 }] }, 'TOI 4219.01')
    expect(readout.verdict).toBe('Possible planet')
    expect(readout.rows).toEqual([
      { label: 'Subject', value: 'TOI 4219.01' },
      { label: 'Verdict', value: 'Possible planet' },
      { label: 'Dips marked', value: '1' },
      { label: 'Dip 1', value: '0.70 to 0.82 d' },
    ])
    expect(tessConsensusReadout({ verdict: 'not_planet', ranges: [] }).rows).toEqual([
      { label: 'Verdict', value: 'No transit' },
      { label: 'Dips marked', value: 'None' },
    ])
  })

  it('finds the player own request for a subject in the transit project', () => {
    const overview: Pick<ConsensusOverview, 'mine'> = {
      mine: [
        { id: 'a', project: 'asteroid', subjectId: 's1', state: 'open', supports: 0, disputes: 0, unsure: 0, required: 3, readout: null, reviews: [], createdAt: '' },
        { id: 't', project: 'tess', subjectId: 's1', state: 'open', supports: 1, disputes: 0, unsure: 0, required: 3, readout: null, reviews: [], createdAt: '' },
      ],
    }
    expect(consensusRequestFor(overview, 's1')?.id).toBe('t')
    expect(consensusRequestFor(overview, 'missing')).toBeNull()
    expect(consensusRequestFor(null, 's1')).toBeNull()
  })
})
