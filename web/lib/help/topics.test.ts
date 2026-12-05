import { describe, expect, it } from 'vitest'
import { VALID_SCREENS } from '@/components/game/GameScreenRouter'
import { acquireHelpOpen, isHelpOpen } from './open-state'
import { getHelpTopic, HELP_TOPICS, MAX_HELP_CARDS, MIN_HELP_CARDS } from './topics'

describe('help topic registry (SSL-432)', () => {
  it('is keyed by real screens only', () => {
    for (const screen of Object.keys(HELP_TOPICS)) expect(VALID_SCREENS.has(screen as never), screen).toBe(true)
  })

  it('keeps every topic to 2 to 4 non-empty cards', () => {
    for (const topic of Object.values(HELP_TOPICS)) {
      expect(topic.cards.length).toBeGreaterThanOrEqual(MIN_HELP_CARDS)
      expect(topic.cards.length).toBeLessThanOrEqual(MAX_HELP_CARDS)
      for (const card of topic.cards) {
        expect(card.title.trim()).not.toBe('')
        expect(card.body.trim()).not.toBe('')
      }
    }
  })

  it('writes no em dashes in help copy', () => {
    expect(JSON.stringify(HELP_TOPICS)).not.toContain('—')
  })

  it('does not expose retired science topics', () => {
    for (const screen of ['instrument-hub', 'tess-discovery', 'asteroid-discovery', 'saturn-storm-search', 'radio-meteors', 'probe-scan', 'probe-watch', 'sky-pointing', 'community-research']) {
      expect(getHelpTopic(screen as never)).toBeUndefined()
    }
    expect(getHelpTopic('flight')?.title).toBe('In flight')
  })
})

describe('help open state (SSL-432)', () => {
  it('counts owners so one release does not unpause another', () => {
    const a = acquireHelpOpen()
    const b = acquireHelpOpen()
    expect(isHelpOpen()).toBe(true)
    a()
    a()
    expect(isHelpOpen()).toBe(true)
    b()
    expect(isHelpOpen()).toBe(false)
  })
})
