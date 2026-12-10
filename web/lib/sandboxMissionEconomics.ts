/**
 * Local-only Landnám economy experiment. These formulas are attached only to
 * explicit /game/stage sandbox fixtures; normal mission generation keeps its
 * existing payout and launch costs.
 */
export type SandboxPricingProfileId = 'flat-plus-variable' | 'proportional'

export interface SandboxMissionEconomicsQuote {
  profileId: SandboxPricingProfileId
  distanceTier: 1 | 2 | 3
  complexityTier: 1 | 2 | 3
  referencePayout: number
  launchCharge: number
  contractCredit: number
}

export const SANDBOX_PRICING_PROFILES: Record<SandboxPricingProfileId, { label: string; launch: string; credit: string }> = {
  'flat-plus-variable': {
    label: 'Flat + variable',
    launch: '₣75,000 + ₣25,000 × distance × complexity',
    credit: 'Reference credit + ₣250,000 × distance × complexity + 4% × reference credit × distance × complexity',
  },
  proportional: {
    label: 'Proportional',
    launch: '8% × reference credit × distance × complexity',
    credit: 'Reference credit × (1 + 12% × distance × complexity)',
  },
}

export function quoteSandboxMissionEconomics(
  profileId: SandboxPricingProfileId,
  referencePayout: number,
  distanceTier: 1 | 2 | 3,
  complexityTier: 1 | 2 | 3,
): SandboxMissionEconomicsQuote {
  const units = distanceTier * complexityTier
  if (profileId === 'flat-plus-variable') {
    return {
      profileId, distanceTier, complexityTier, referencePayout,
      launchCharge: 75_000 + 25_000 * units,
      contractCredit: Math.round(referencePayout + 250_000 * units + referencePayout * 0.04 * units),
    }
  }
  return {
    profileId, distanceTier, complexityTier, referencePayout,
    launchCharge: Math.round(referencePayout * 0.08 * units),
    contractCredit: Math.round(referencePayout * (1 + 0.12 * units)),
  }
}

/** Pricing is active only on the local launcher’s matching, disposable fixture route. */
export function isSandboxEconomicsRoute(profileId?: SandboxPricingProfileId): boolean {
  if (typeof window === 'undefined' || process.env.NODE_ENV === 'production') return false
  if (window.location.pathname !== '/game/stage') return false
  const params = new URLSearchParams(window.location.search)
  const profile = params.get('preset')?.replace(/^sandbox:sandbox-economy-/, '')
  return params.get('localSave') === '1'
    && (profile === 'flat' || profile === 'proportional')
    && (!profileId || (profileId === 'flat-plus-variable' ? profile === 'flat' : profile === 'proportional'))
}
