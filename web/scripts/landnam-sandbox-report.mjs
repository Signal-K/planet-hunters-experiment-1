#!/usr/bin/env node

// Test-only economics and pacing report. Uses no network or production data.
// Run: node web/scripts/landnam-sandbox-report.mjs [distanceFactor] [complexityFactor]
const distanceFactor = Number(process.argv[2] ?? 1)
const complexityFactor = Number(process.argv[3] ?? 1)
if (!Number.isFinite(distanceFactor) || distanceFactor <= 0 || !Number.isFinite(complexityFactor) || complexityFactor <= 0) {
  throw new Error('distanceFactor and complexityFactor must be finite positive numbers')
}

const rows = [
  { scenario: 'close scan', target: 'Moon', distanceUnits: 1, complexityUnits: 1, status: 'existing satellite scan flow; check required for chosen fixture' },
  { scenario: 'rover deployment', target: 'Moon', distanceUnits: 1, complexityUnits: 2, status: 'existing rover mission flow; crafting stays required' },
  { scenario: 'first outpost', target: 'Moon', distanceUnits: 1, complexityUnits: 3, status: 'not end-to-end playable; construction flow absent' },
  { scenario: 'delivery not ready', target: 'Moon', distanceUnits: 1, complexityUnits: 2, status: 'explicit not-ready test preset only' },
  { scenario: 'delivery ready', target: 'Moon', distanceUnits: 1, complexityUnits: 2, status: 'seeded settlement is a test fixture only; no progression unlock' },
  { scenario: 'Neptune economics', target: 'Neptune', distanceUnits: 30, complexityUnits: 6, status: 'economics-only row; no playable route' },
]

console.log(JSON.stringify({ generatedAt: new Date().toISOString(), source: 'static sandbox fixture assumptions', factors: { distanceFactor, complexityFactor }, rows: rows.map(row => ({ ...row, adjustedDistance: row.distanceUnits * distanceFactor, adjustedComplexity: row.complexityUnits * complexityFactor, shadowLedgerUnits: row.distanceUnits * distanceFactor * row.complexityUnits * complexityFactor })) }, null, 2))
