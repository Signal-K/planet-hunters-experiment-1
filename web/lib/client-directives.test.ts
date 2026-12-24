import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// TypeScript and Vitest accept this misplaced Next directive. The application
// compiler does not: these routes must explicitly remain client boundaries.
describe('Next client boundaries', () => {
  for (const file of ['MissionBoard.tsx', 'MissionOperationRoutes.tsx', 'screens/HubScreen.tsx']) {
    it(`${file} starts with its client directive`, () => {
      expect(readFileSync(new URL(`../components/game/${file}`, import.meta.url), 'utf8')).toMatch(/^['"]use client['"];?\s/)
    })
  }
})
