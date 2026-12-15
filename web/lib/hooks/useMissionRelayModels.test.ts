import { describe, expect, it } from 'vitest'
import { uniqueMissionIdList } from './useMissionRelayModels'

describe('mission card identity', () => {
  it('renders one sourced copy per mission ID without collapsing separate same-title offers', () => {
    const first = { id: 'dcp-today-client-a-0', title: 'Platinum starter contract', payout: 500 }
    const duplicateSource = { ...first, payout: 600 }
    const separateOffer = { id: 'dcp-today-client-b-0', title: 'Platinum starter contract', payout: 650 }

    expect(uniqueMissionIdList([first, duplicateSource, separateOffer])).toEqual([first, separateOffer])
  })
})
