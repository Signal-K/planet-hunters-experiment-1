import { describe, expect, it } from 'vitest'
import { missionRunIdForCompletion } from './MissionRunLifecycle'

describe('missionRunIdForCompletion', () => {
  it('uses the persisted run id when present', () => {
    expect(missionRunIdForCompletion({ missionRunId: 'run-7', missionsDone: 3 }, 'flyby-moon')).toBe('run-7')
  })

  it('creates a stable completion id for a run without a persisted id', () => {
    expect(missionRunIdForCompletion({ missionRunId: undefined, missionsDone: 3 }, 'flyby-moon')).toBe('flyby-moon:3')
  })
})
