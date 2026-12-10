#!/usr/bin/env node

// Test-only economics and pacing report. Uses no network or production data.
// Run: node web/scripts/landnam-sandbox-report.mjs [distanceFactor] [complexityFactor]
const distanceFactor = Number(process.argv[2] ?? 1)
const complexityFactor = Number(process.argv[3] ?? 1)
if (!Number.isFinite(distanceFactor) || distanceFactor <= 0 || !Number.isFinite(complexityFactor) || complexityFactor <= 0) {
  throw new Error('distanceFactor and complexityFactor must be finite positive numbers')
}

const rows = [
  { scenario: 'close scan', target: 'Moon', distanceUnits: 1, complexityUnits: 1, status: 'existing ui-location-scan stage preset; inspect satellite scan panel' },
  { scenario: 'rover deployment', target: 'Moon', distanceUnits: 1, complexityUnits: 2, status: 'existing rover contract on Mission Board; crafting stays required' },
  { scenario: 'first outpost', target: 'Moon', distanceUnits: 1, complexityUnits: 3, status: 'not end-to-end playable; construction flow absent' },
  { scenario: 'delivery not ready', target: 'Moon', distanceUnits: 1, complexityUnits: 2, status: 'manifest preset only; delivery prerequisite gate not implemented' },
  { scenario: 'delivery ready', target: 'Moon', distanceUnits: 1, complexityUnits: 2, status: 'descriptor only; no settlement state seeded and no progression unlock' },
  { scenario: 'Neptune economics', target: 'Neptune', distanceUnits: 30, complexityUnits: 6, status: 'economics-only row; no playable route' },
]

let remainingShadowUnits = 1000
const reportRows = rows.map(row => {
  const adjustedDistance = row.distanceUnits * distanceFactor
  const adjustedComplexity = row.complexityUnits * complexityFactor
  const progressionCost = adjustedDistance * adjustedComplexity
  remainingShadowUnits -= progressionCost
  return { ...row, adjustedDistance, adjustedComplexity, progressionCost, shadowProgressionBalance: remainingShadowUnits }
})
console.log(JSON.stringify({ generatedAt: new Date().toISOString(), source: 'static assumptions only; normalized pacing units, not game francs or production data', factors: { distanceFactor, complexityFactor }, startingShadowProgressionBalance: 1000, rows: reportRows }, null, 2))
