import { describe, expect, it } from 'vitest'
import { quoteSandboxMissionEconomics } from './sandboxMissionEconomics'

describe('sandbox mission economics', () => {
  it('compares an actual baseline contract under both formulas', () => {
    expect(quoteSandboxMissionEconomics('flat-plus-variable', 24_000_000, 1, 1)).toMatchObject({
      launchCharge: 100_000,
      contractCredit: 25_210_000,
    })
    expect(quoteSandboxMissionEconomics('proportional', 24_000_000, 1, 1)).toMatchObject({
      launchCharge: 1_920_000,
      contractCredit: 26_880_000,
    })
  })

  it('uses distance × complexity shadow arithmetic for equivalent tier rows', () => {
    for (const profile of ['flat-plus-variable', 'proportional'] as const) {
      const neptuneScan = quoteSandboxMissionEconomics(profile, 24_000_000, 3, 1)
      const marsOutpost = quoteSandboxMissionEconomics(profile, 24_000_000, 1, 3)
      expect([neptuneScan.launchCharge, neptuneScan.contractCredit])
        .toEqual([marsOutpost.launchCharge, marsOutpost.contractCredit])
    }
  })
})
