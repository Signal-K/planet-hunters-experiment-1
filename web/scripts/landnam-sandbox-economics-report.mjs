import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import ts from 'typescript'

const referenceCredit = Number(process.argv[2] ?? 24_000_000)
if (!Number.isFinite(referenceCredit) || referenceCredit <= 0) {
  console.error('Usage: node web/scripts/landnam-sandbox-economics-report.mjs [reference-contract-credit]')
  process.exit(2)
}

const source = await readFile(resolve('web/lib/sandboxMissionEconomics.ts'), 'utf8')
const compiled = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
const { quoteSandboxMissionEconomics } = await import(moduleUrl)
const rows = []
for (const distanceTier of [1, 2, 3]) {
  for (const complexityTier of [1, 2, 3]) {
    const product = distanceTier * complexityTier
    for (const profileId of ['flat-plus-variable', 'proportional']) {
      const quote = quoteSandboxMissionEconomics(profileId, referenceCredit, distanceTier, complexityTier)
      rows.push({
        distanceTier,
        complexityTier,
        product,
        profile: profileId,
        launchCharge: quote.launchCharge,
        clientCredit: quote.contractCredit,
        netAfterCharge: quote.contractCredit - quote.launchCharge,
        netChangeVsReference: quote.contractCredit - quote.launchCharge - referenceCredit,
        shadowOnly: distanceTier === 3 || complexityTier === 3,
      })
    }
  }
}
console.log(JSON.stringify({
  referenceCredit,
  units: 'francs are scenario values; no production tuning',
  equality: 'distance 3 × scan 1 equals distance 1 × outpost 3 under both formulas',
  rows,
}, null, 2))
