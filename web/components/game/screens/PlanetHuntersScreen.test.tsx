// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_STATE } from '@/lib/game-state'
import type { Player } from '@/lib/game-types'
import type { TessVerdict, TransitRange } from '@/lib/data'
import { TRAINING_TESS_CANDIDATE, VISUAL_TESS_CANDIDATE } from '@/lib/visual-fixtures'
import { planetHuntersReceiptId, type PlanetHunterSubmitResult } from '@/lib/planet-hunters'
import { researchWeekKey } from '@/lib/research/weekly'
import PlanetHuntersScreen from './PlanetHuntersScreen'

vi.mock('@/components/ui/useHelp', () => ({ useHelp: () => ({ button: null, layer: null, reportAction: () => {}, open: false, show: () => {} }) }))
vi.mock('@/lib/tess-subjects', () => ({
  fetchReviewableTessCandidates: vi.fn(async () => []),
  fetchOwnSubjectClassifications: vi.fn(async () => []),
}))

type ClassifyFn = (subjectId: string, verdict: TessVerdict, ranges?: TransitRange[]) => Promise<PlanetHunterSubmitResult>
type ReconcileFn = () => Promise<void>

const NOW = Date.parse('2026-12-22T12:00:00Z')
const DAY = 86_400_000

let host: HTMLDivElement
const roots: Root[] = []

beforeEach(() => {
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
})

afterEach(async () => {
  for (const root of roots.splice(0)) {
    await act(async () => root.unmount())
  }
  host.remove()
})

function player(patch: Partial<Player> = {}): Player {
  return {
    ...DEFAULT_STATE.player,
    explorationUnlocked: true,
    firstOutpostPlacedAt: NOW - 20 * DAY,
    transitSatelliteLaunchedAt: NOW - DAY,
    deepSpaceTelescopeBuilt: true,
    deepSpaceTelescopeLaunchedAt: NOW - DAY,
    telescopeAim: { transit: { week: researchWeekKey(Date.now()), aim: { ra: 291, dec: 44 } } },
    ...patch,
  }
}

function screenProps(overrides: Record<string, unknown> = {}) {
  const onClassify = vi.fn<ClassifyFn>(async () => ({
    ok: true, status: 'accepted', receiptId: null, message: 'Accepted by the shared science pipeline. Your verdict is recorded for this observation.',
  }))
  const onReconcile = vi.fn<ReconcileFn>(async () => {})
  const onAim = vi.fn()
  const onBack = vi.fn()
  const onOpenProgram = vi.fn()
  return {
    props: {
      player: player(),
      visualCandidate: VISUAL_TESS_CANDIDATE,
      onBack,
      onOpenProgram,
      onClassify,
      onReconcile,
      onAim,
      ...(overrides as object),
    },
    onClassify,
    onReconcile,
    onAim,
    onBack,
    onOpenProgram,
  }
}

async function mount(element: React.ReactElement) {
  const root = createRoot(host)
  roots.push(root)
  await act(async () => { root.render(element) })
  return root
}

const q = (testId: string) => host.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
const text = () => host.textContent ?? ''

async function click(element: Element | null | undefined) {
  expect(element).toBeTruthy()
  await act(async () => { (element as HTMLElement).click() })
}

async function clickAndFlush(element: Element | null | undefined) {
  expect(element).toBeTruthy()
  await act(async () => {
    ;(element as HTMLElement).click()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

async function key(element: Element | null | undefined, keyName: string) {
  expect(element).toBeTruthy()
  await act(async () => {
    ;(element as Element).dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true }))
  })
}

async function markOneDip() {
  const plot = q('planet-hunters-plot')
  expect(plot).toBeTruthy()
  await key(plot, 'Enter')
  await key(plot, 'ArrowRight')
  await key(plot, 'ArrowRight')
  await key(plot, 'Enter')
}

describe('PlanetHuntersScreen', () => {
  it('locks the mission until an outpost is operating', async () => {
    const { props, onOpenProgram } = screenProps({
      player: { ...DEFAULT_STATE.player, tessClassifications: {} },
      visualCandidate: undefined,
    })
    await mount(<PlanetHuntersScreen {...props} />)
    expect(q('planet-hunters-locked')).toBeTruthy()
    expect(q('planet-hunters-scene')?.getAttribute('data-scene-mode')).toBe('locked')
    expect(text()).toContain('Build an outpost first')
    await click(q('planet-hunters-open-board'))
    expect(onOpenProgram).toHaveBeenCalledTimes(1)
  })

  it('offers the telescope launch once an outpost exists and no telescope is owned', async () => {
    const { props, onOpenProgram } = screenProps({
      player: player({ transitSatelliteLaunchedAt: null, deepSpaceTelescopeBuilt: false, deepSpaceTelescopeLaunchedAt: null }),
      visualCandidate: undefined,
    })
    await mount(<PlanetHuntersScreen {...props} />)
    expect(q('planet-hunters-launch')).toBeTruthy()
    expect(q('planet-hunters-scene')?.getAttribute('data-scene-mode')).toBe('launch')
    expect(text()).toContain('Put the Planet Hunters telescope in Earth orbit')
    await click(q('planet-hunters-plan-launch'))
    expect(onOpenProgram).toHaveBeenCalledTimes(1)
  })

  it('asks for a weekly sky patch and sends the chosen patch when the scope has no aim yet', async () => {
    const { props, onAim } = screenProps({
      player: player({ telescopeAim: undefined }),
    })
    await mount(<PlanetHuntersScreen {...props} />)
    expect(q('planet-hunters-aim-picker')).toBeTruthy()
    expect(text()).toContain('Point the telescope')
    expect(q('planet-hunters-observation')).toBeFalsy()
    expect(q('planet-hunters-verdict-planet')).toBeFalsy()
    await click(q('planet-hunters-aim-cygnus'))
    expect(onAim).toHaveBeenCalledWith({ ra: 291, dec: 44 })
  })

  it('shows the survey viewport with scanned and unscanned sectors and lets the player pick an unscanned one', async () => {
    const { props, onAim } = screenProps({
      player: player({
        telescopeAim: undefined,
        skyMap: { '3_7': { week: researchWeekKey(Date.now() - 8 * DAY), instrument: 'transit' } },
      }),
    })
    await mount(<PlanetHuntersScreen {...props} />)
    expect(q('planet-hunters-aim-viewport')).toBeTruthy()
    expect(q('planet-hunters-aim-coverage')?.textContent).toContain('1/10 scanned')
    expect(q('planet-hunters-aim-fields')?.textContent).toBe('1/288 fields')
    expect(q('planet-hunters-aim-scan')?.textContent).toContain('9 new fields of 9')
    expect(q('planet-hunters-aim-pleiades')?.getAttribute('data-scanned')).toBe('true')
    expect(q('planet-hunters-aim-pleiades')?.textContent).toContain('Scanned')
    expect(q('planet-hunters-aim-orion')?.getAttribute('data-scanned')).toBe('false')
    expect(q('planet-hunters-aim-orion')?.textContent).toContain('Open')
    expect(text()).toContain('9 unscanned')
    expect(q('planet-hunters-screen')?.getAttribute('data-chooser')).toBe('true')
    await click(q('planet-hunters-aim-orion'))
    expect(onAim).toHaveBeenCalledWith({ ra: 83.8, dec: -5.4 })
  })

  it('moves the survey pointer with focus and arrow keys and shows the pointed sector readout', async () => {
    const { props, onAim } = screenProps({
      player: player({
        telescopeAim: undefined,
        skyMap: { '3_7': { week: researchWeekKey(Date.now() - 8 * DAY), instrument: 'transit' } },
      }),
    })
    await mount(<PlanetHuntersScreen {...props} />)
    const pointer = () => q('planet-hunters-aim-pointer')?.textContent ?? ''
    expect(pointer()).toContain('Andromeda')
    expect(pointer()).toContain('Open')
    expect(pointer()).toContain('9 new fields of 9')
    const andromeda = q('planet-hunters-aim-andromeda')
    await act(async () => { andromeda!.focus() })
    expect(andromeda?.getAttribute('data-hot')).toBe('true')
    await key(andromeda, 'ArrowRight')
    const polaris = q('planet-hunters-aim-polaris')
    expect(document.activeElement).toBe(polaris)
    expect(polaris?.getAttribute('data-hot')).toBe('true')
    expect(pointer()).toContain('North celestial pole')
    await click(polaris)
    expect(onAim).toHaveBeenCalledWith({ ra: 37.95, dec: 89.3 })
    const pleiades = q('planet-hunters-aim-pleiades')
    await act(async () => { pleiades!.focus() })
    expect(pointer()).toContain('Pleiades')
    expect(pointer()).toContain('Scanned')
    expect(pointer()).toContain('8 new fields of 9')
  })

  it('explains that live observations need an account for guests and offers a labelled practice route', async () => {
    const { props, onAim, onClassify } = screenProps({ visualCandidate: undefined })
    await mount(<PlanetHuntersScreen {...props} />)
    // No shared account in this environment: the feed comes back empty and the guest explanation replaces a blank screen.
    expect(q('planet-hunters-empty')?.getAttribute('data-guest')).toBe('true')
    expect(q('planet-hunters-empty')?.textContent).toContain('Sign in to review live TESS observations')
    expect(q('planet-hunters-empty')?.textContent).toContain('never earns science credit')
    expect(q('planet-hunters-plot')).toBeFalsy()
    onAim.mockClear()
    await click(q('planet-hunters-practice-start'))
    expect(onAim).not.toHaveBeenCalled()
    expect(q('planet-hunters-practice-banner')?.textContent).toContain('simulated light curve')
    expect(q('planet-hunters-observation')).toBeTruthy()
    expect(q('planet-hunters-plot')).toBeTruthy()
    expect(q('planet-hunters-plot')?.getAttribute('viewBox')).toMatch(/^0 0 800 300$/)
    expect(q('planet-hunters-aim-picker')).toBeFalsy()
    expect(onClassify).not.toHaveBeenCalled()
  })

  it('keeps the viewport and the contextual rail separate: the prompt and verdict keys live in the rail', async () => {
    const { props } = screenProps()
    await mount(<PlanetHuntersScreen {...props} />)
    // No redundant title chrome: only the back key and PH-1 state sit outside the stage.
    expect(text()).not.toContain('Planet Hunters')
    expect(q('planet-hunters-back')?.textContent).toBe('‹ Base')
    const viewport = q('planet-hunters-viewport')
    expect(viewport?.querySelector('[data-testid="planet-hunters-observation"]')).toBeTruthy()
    expect(viewport?.querySelector('[data-testid="planet-hunters-plot"]')).toBeTruthy()
    expect(viewport?.textContent).not.toContain('Look for a repeating dip')
    expect(viewport?.querySelector('[data-testid="planet-hunters-verdict-planet"]')).toBeFalsy()
    expect(q('planet-hunters-verdict-planet')).toBeTruthy()
    expect(text()).toContain('Look for a repeating dip')
    expect(q('planet-hunters-plot')?.getAttribute('data-narrow')).toBe('false')
  })

  it('asks for a sky patch again when the saved aim is from an earlier week', async () => {
    const { props } = screenProps({
      player: player({ telescopeAim: { transit: { week: researchWeekKey(Date.now() - 8 * DAY), aim: { ra: 291, dec: 44 } } } }),
    })
    await mount(<PlanetHuntersScreen {...props} />)
    expect(q('planet-hunters-aim-picker')).toBeTruthy()
    expect(q('planet-hunters-observation')).toBeFalsy()
  })

  it('shows the chosen sky patch in the scope header and in the week tab', async () => {
    const { props } = screenProps()
    await mount(<PlanetHuntersScreen {...props} />)
    expect(q('planet-hunters-aim')?.textContent).toBe('Cygnus field')
    expect(q('planet-hunters-scene')?.getAttribute('data-scene-mode')).toBe('active')
    expect(q('planet-hunters-screen')?.getAttribute('data-chooser')).toBe('false')
    await click(q('ph-tab-week'))
    expect(q('ph-week-sky')?.textContent).toContain('Cygnus field')
    expect(q('ph-week-sky')?.textContent).toContain('19h 24m')
    expect(q('ph-week-sky')?.textContent).toContain('+44°')
    expect(q('ph-week-sky')?.textContent).toContain('Telescope pointed')
    expect(q('ph-week-scan')?.textContent).toContain('9 sky fields')
    expect(q('ph-week-scan')?.textContent).toContain('of 288 fields mapped')
  })

  it('requires a marked dip for Possible planet, then submits one rounded range and shows the receipt', async () => {
    const { props, onClassify } = screenProps()
    await mount(<PlanetHuntersScreen {...props} />)
    expect(q('planet-hunters-scene')?.getAttribute('data-scene-mode')).toBe('active')
    expect(q('planet-hunters-observation')).toBeTruthy()
    expect(q('planet-hunters-plot')).toBeTruthy()
    expect((q('planet-hunters-verdict-planet') as HTMLButtonElement).disabled).toBe(true)
    expect(q('planet-hunters-verdict-hint')?.textContent).toContain('Mark at least one dip')

    await markOneDip()
    expect(q('planet-hunters-mark-count')?.textContent).toContain('1 dip marked')
    expect((q('planet-hunters-verdict-planet') as HTMLButtonElement).disabled).toBe(false)

    await click(q('planet-hunters-verdict-planet'))
    expect(q('planet-hunters-confirm')?.textContent).toContain('Possible planet')
    expect(q('planet-hunters-confirm')?.textContent).toContain('cannot change it after submitting')
    await clickAndFlush(q('planet-hunters-confirm-submit'))
    expect(onClassify).toHaveBeenCalledTimes(1)
    expect(onClassify.mock.calls[0][0]).toBe(VISUAL_TESS_CANDIDATE.id)
    expect(onClassify.mock.calls[0][1]).toBe('planet')
    const submittedRanges = onClassify.mock.calls[0][2] ?? []
    expect(submittedRanges).toHaveLength(1)
    expect(submittedRanges[0].x2).toBeGreaterThan(submittedRanges[0].x1)
    expect(q('planet-hunters-result')?.getAttribute('data-status')).toBe('accepted')
    expect(q('planet-hunters-result')?.textContent).toContain('Accepted by the shared science pipeline')
    expect(q('planet-hunters-result')?.textContent).toContain('A candidate is not a confirmed exoplanet')
  })

  it('allows No transit and Unsure without marks and supports clearing marks', async () => {
    const { props } = screenProps()
    await mount(<PlanetHuntersScreen {...props} />)
    await markOneDip()
    expect((q('planet-hunters-verdict-not-planet') as HTMLButtonElement).disabled).toBe(false)
    await click(q('planet-hunters-clear-marks'))
    expect(q('planet-hunters-mark-count')?.textContent).toContain('No dips marked yet')

    await click(q('planet-hunters-verdict-not-planet'))
    expect(q('planet-hunters-confirm')?.textContent).toContain('No transit')
    await click(q('planet-hunters-confirm-cancel'))
    await click(q('planet-hunters-verdict-unsure'))
    expect(q('planet-hunters-confirm')?.textContent).toContain('Unsure')
  })

  it('labels practice as simulated, uses the training id and withholds science credit', async () => {
    const { props, onClassify, onOpenProgram } = screenProps({
      player: player({ transitSatelliteLaunchedAt: null, deepSpaceTelescopeBuilt: false, deepSpaceTelescopeLaunchedAt: null }),
      visualCandidate: undefined,
    })
    onClassify.mockResolvedValueOnce({
      ok: true, status: 'practice', receiptId: null, message: 'Practice saved on this device only. No science credit was recorded.',
    })
    await mount(<PlanetHuntersScreen {...props} />)
    await click(q('planet-hunters-practice-start'))
    expect(onOpenProgram).not.toHaveBeenCalled()
    expect(q('planet-hunters-scene')?.getAttribute('data-scene-mode')).toBe('practice')
    expect(q('planet-hunters-practice-banner')?.textContent).toContain('Practice · no science credit')
    expect(q('planet-hunters-practice-banner')?.textContent).toContain('simulated light curve')
    await markOneDip()
    await click(q('planet-hunters-verdict-planet'))
    await clickAndFlush(q('planet-hunters-confirm-submit'))
    expect(onClassify.mock.calls[0][0]).toBe(TRAINING_TESS_CANDIDATE.id)
    expect(q('planet-hunters-result')?.getAttribute('data-status')).toBe('practice')
    expect(q('planet-hunters-result')?.textContent).toContain('Practice · no science credit')
    expect(q('planet-hunters-result')?.textContent).toContain('never writes to the shared pipeline')
  })

  it('shows previous classifications including legacy work and each receipt status', async () => {
    const acceptedAt = Math.max(Date.parse('2026-12-21T00:00:00Z') + 60_000, NOW - 3_600_000)
    const acceptedId = 'accepted-subject'
    const pendingId = 'pending-subject'
    const { props } = screenProps({
      player: player({
        tessClassifications: {
          'legacy-subject': { subjectId: 'legacy-subject', verdict: 'not_planet', ranges: [], submittedAt: NOW - 40 * DAY },
          [acceptedId]: { subjectId: acceptedId, verdict: 'planet', ranges: [{ x1: 0.7, x2: 0.82 }], submittedAt: acceptedAt },
          [pendingId]: { subjectId: pendingId, verdict: 'unsure', ranges: [], submittedAt: acceptedAt + 1000 },
          [TRAINING_TESS_CANDIDATE.id]: { subjectId: TRAINING_TESS_CANDIDATE.id, verdict: 'not_planet', ranges: [], submittedAt: acceptedAt + 2000 },
        },
        researchRecords: {
          [planetHuntersReceiptId(acceptedId)]: {
            receiptId: planetHuntersReceiptId(acceptedId), missionId: 'planet-hunters', missionVersion: 1, track: 'science',
            completedAt: acceptedAt, weekKey: researchWeekKey(acceptedAt), status: 'accepted', subjectId: acceptedId, verdict: 'planet',
          },
          [planetHuntersReceiptId(pendingId)]: {
            receiptId: planetHuntersReceiptId(pendingId), missionId: 'planet-hunters', missionVersion: 1, track: 'science',
            completedAt: acceptedAt + 1000, weekKey: researchWeekKey(acceptedAt), status: 'pending', subjectId: pendingId, verdict: 'unsure',
          },
        },
      }),
    })
    await mount(<PlanetHuntersScreen {...props} />)
    await click(q('ph-tab-history'))
    expect(q('planet-hunters-history-count')?.textContent).toBe('4')
    expect(text()).toContain('Legacy classification preserved')
    expect(q(`ph-history-status-${acceptedId}`)?.textContent).toBe('Accepted by the shared pipeline')
    expect(q(`ph-history-status-${pendingId}`)?.textContent).toBe('Pending confirmation')
    expect(q(`ph-history-status-${TRAINING_TESS_CANDIDATE.id}`)?.textContent).toBe('Practice · no science credit')
    expect(q('ph-history-legacy-subject')?.textContent).toContain('Legacy record · preserved')
    expect(q('ph-history-legacy-subject')?.textContent).toContain('No transit')
    // Newest verdict is listed first; legacy work stays at the end.
    const listText = q('planet-hunters-history-list')?.textContent ?? ''
    expect(listText.indexOf(TRAINING_TESS_CANDIDATE.toi)).toBeLessThan(listText.indexOf('legacy-subject'))
  })

  it('offers consensus review in the logbook and Ask for review only on real classifications', async () => {
    const { props } = screenProps({
      player: player({
        tessClassifications: {
          'subject-real': { subjectId: 'subject-real', verdict: 'not_planet', ranges: [], submittedAt: NOW - DAY },
          [TRAINING_TESS_CANDIDATE.id]: { subjectId: TRAINING_TESS_CANDIDATE.id, verdict: 'not_planet', ranges: [], submittedAt: NOW },
        },
      }),
    })
    await mount(<PlanetHuntersScreen {...props} />)
    await click(q('ph-tab-history'))
    expect(q('ph-consensus')?.textContent).toContain('Review other players')
    expect(q('ph-consensus-signed-out')?.textContent).toContain('Sign in and go online')
    expect(q('ph-consensus-ask-subject-real')).toBeTruthy()
    expect(q(`ph-consensus-ask-${TRAINING_TESS_CANDIDATE.id}`)).toBeFalsy()
  })

  it('shows weekly counters, gated reward, pilot mission and previous weeks', async () => {
    const acceptedAt = Math.max(Date.parse('2026-12-21T00:00:00Z') + 60_000, NOW - 3_600_000)
    const pastWeekAt = NOW - 8 * DAY
    const { props } = screenProps({
      player: player({
        researchRecords: {
          [planetHuntersReceiptId('sub-1')]: {
            receiptId: planetHuntersReceiptId('sub-1'), missionId: 'planet-hunters', missionVersion: 1, track: 'science',
            completedAt: acceptedAt, weekKey: researchWeekKey(acceptedAt), status: 'accepted', title: 'Planet Hunters', subjectId: 'sub-1', verdict: 'planet',
          },
          'past:site-survey': {
            receiptId: 'past:site-survey', missionId: 'site-survey', missionVersion: 1, track: 'game',
            completedAt: pastWeekAt, weekKey: researchWeekKey(pastWeekAt), status: 'accepted', title: 'Site survey',
          },
        },
      }),
    })
    await mount(<PlanetHuntersScreen {...props} />)
    await click(q('ph-tab-week'))
    expect(q('ph-week-game-count')?.textContent).toBe('0/2')
    expect(q('ph-week-science-count')?.textContent).toBe('1/2')
    expect(q('ph-week-reward')?.getAttribute('data-status')).toBe('not-qualified')
    expect(q('ph-week-reward')?.textContent).toContain('Quicksilver weekly reward rules are not approved yet')
    expect(q('ph-opportunity-daily-minor-planet')?.textContent).toContain('Pilot · not validated')
    expect(q('ph-opportunity-planet-hunters')?.textContent).toContain('Open')
    expect(q('ph-opportunity-site-survey')?.textContent).toContain('Not open yet')
    const pastKey = `ph-past-week-${researchWeekKey(pastWeekAt)}`
    expect(q(pastKey)?.textContent).toContain('Site survey')
    expect(text()).toContain('Monday 00:00 UTC to Sunday 24:00 UTC')
  })
})
