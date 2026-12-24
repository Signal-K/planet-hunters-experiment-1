// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { LocalClientMiningPanel } from './LocalClientMiningPanel'
import { DEFAULT_STATE } from '@/lib/game-state'
import { idleClientAction, settleIdleClients, adoptFieldRover } from '@/lib/systems/IdleClientMining'
import type { GameState } from '@/lib/game-types'

describe('local mining player controls', () => {
  it('reuses the built-site rover, fits the drill, scans, sends, and shows the real returned receipt', async () => {
    vi.useFakeTimers()
    const now = Date.parse('2026-12-24T10:00:00Z')
    vi.setSystemTime(now)
    const siteId = 'solar:mars:prime'
    let state: GameState = {...structuredClone(DEFAULT_STATE),player:{...structuredClone(DEFAULT_STATE.player),
      francs:500000, missionsDone:5, chartedBodies:{mars:{chartedAt:1,researchXpAwarded:5}},
      landedSites:{mars:{landedAt:1,zone:'prime'}}, outposts:{[siteId]:{targetId:'mars',zone:'prime',builtAt:1}},
      miningSettlements:{}, idleClientSites:{}
    }}
    const div = document.createElement('div')
    const root = createRoot(div)
    const render = async () => { await act(async()=>root.render(<LocalClientMiningPanel siteId={siteId} player={state.player} onAction={async(site,action)=>{
      state = action==='station' ? adoptFieldRover(state,site,{id:site,structures:[{type:'habitat'}],rover:{stats:{cargoCapacity:10}}},Date.now()) : idleClientAction(state,site,action,Date.now())
    }}/>)) }
    const click = async (testId:string) => {
      const button = div.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement
      expect(button).toBeTruthy()
      expect(button.disabled).toBe(false)
      await act(async()=>button.click())
      await render()
    }
    try {
      await render()
      expect(div.textContent).toContain('6 Uranium')
      await click('idle-client-adopt-rover')
      expect(div.textContent).toContain('Fit T1 mining drill')
      await click('idle-client-upgrade')
      expect(div.textContent).toContain('Upgrade to T2 drill')
      await click('idle-client-upgrade')
      await click('idle-client-scan')
      expect(div.textContent).toContain('Deposit located')
      await click('idle-client-dispatch')
      expect(div.textContent).toContain('automatically')
      expect(div.querySelector('[data-testid="idle-client-dispatch"]')).toBeNull()
      const due = now + 45*60000
      vi.setSystemTime(due)
      state = settleIdleClients(state,due)
      await render()
      expect(div.textContent).toContain('Delivered 6 Uranium')
      expect(state.player.francs).toBe(2150000)
      expect(state.player.missionsDone).toBe(6)
    } finally { await act(async()=>root.unmount());vi.useRealTimers() }
  })
})
