import { describe, expect, it } from 'vitest'
import { ClientResponseError } from 'pocketbase'
import { sharedCreateAlreadyApplied } from './pbOutbox'

const op = {
  type: 'shared-create' as const,
  collection: 'subject_classifications',
  id: 'abc123abc123abc',
  data: { user: 'user-1', subject: 'subject-1', verdict: 'planet', dip_markers: [0.76] },
}

function uniqueError(field: string): ClientResponseError {
  return new ClientResponseError({ status: 400, response: { data: { [field]: { code: 'validation_not_unique' } } } })
}

describe('shared create replay classification', () => {
  it('treats our own record id replay and the one-verdict-per-user/subject index as already applied', () => {
    expect(sharedCreateAlreadyApplied(op, uniqueError('id'))).toBe(true)
    expect(sharedCreateAlreadyApplied(op, uniqueError('subject'))).toBe(true)
    expect(sharedCreateAlreadyApplied(op, uniqueError('user'))).toBe(true)
  })

  it('keeps real validation failures and network errors out of already-applied', () => {
    expect(sharedCreateAlreadyApplied(op, new ClientResponseError({ status: 400, response: { data: { verdict: { code: 'validation_invalid_value' } } } }))).toBe(false)
    expect(sharedCreateAlreadyApplied(op, new ClientResponseError({ status: 0 }))).toBe(false)
    expect(sharedCreateAlreadyApplied(op, new Error('offline'))).toBe(false)
  })
})
