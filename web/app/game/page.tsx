'use client'

import { Suspense, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { pbShared } from '@/lib/pb'
import { returningScreen } from '@/lib/initial-route'
import { GAME_STATE_STORAGE_KEY, gameStateStorageKey } from '@/lib/game-state-storage'
import { canonicalGameRoute } from '@/lib/game-route'
import type { Screen } from '@/lib/game-types'

const STORAGE_KEY = GAME_STATE_STORAGE_KEY

function savedScreen(): Screen {
  try {
    const raw = window.localStorage.getItem(gameStateStorageKey(STORAGE_KEY, pbShared.authStore.record?.id))
    return returningScreen(raw)
  } catch {
    return 'missions'
  }
}

function GameRouteBridge() {
  const router = useRouter()
  const searchParams = useSearchParams()

  useEffect(() => {
    const presetName = searchParams.get('preset')
    const entry = searchParams.get('entry')
    if (entry === 'orionids') window.sessionStorage.setItem('landnam-entry', entry)
    if (searchParams.get('return') === '/minimal/') {
      window.sessionStorage.setItem('landnam-return-to-minimal', '1')
    }
    void (async () => {
      // Preset data is a dev-only chunk. Load it only when a preset URL asks.
      const preset = presetName ? (await import('@/lib/devPresets')).resolvePreset(presetName) : null
      // A saved deep screen (e.g. 'missions') only means something once this
      // device has an active authenticated session — otherwise the auth gate is
      // about to open, and resuming
      // straight into gameplay would sit the URL behind it. See STS-624.
      const canResume = pbShared.authStore.isValid
      const screen = preset?.screen ?? (canResume ? savedScreen() : 'missions')
      const route = canonicalGameRoute({
        screen,
        missionId: preset?.missionId ?? null,
        targetId: preset?.targetId ?? null,
      })
      const params = new URLSearchParams()
      if (presetName) params.set('preset', presetName)
      // Preview art switches are read once during hydration. Keep them on the
      // canonical route; dropping them here leaves the base on the default grade.
      for (const key of ['baseArt', 'biome', 'time', 'season', 'sky'] as const) {
        const value = searchParams.get(key)
        if (value) params.set(key, value)
      }
      // The landing page's "Create account" link opens the gate on Sign Up.
      if (searchParams.get('gate') === 'signup') params.set('gate', 'signup')
      // The emailed password-reset link; the auth gate reads and removes it.
      const resetToken = searchParams.get('reset_token')
      if (resetToken) params.set('reset_token', resetToken)
      if (entry === 'orionids') params.set('entry', 'orionids')
      const qs = params.toString()
      const query = qs ? `?${qs}` : ''
      router.replace(`/game/${route}${query}`)
    })()
  }, [router, searchParams])

  return null
}

export default function GamePage() {
  return (
    <Suspense fallback={null}>
      <GameRouteBridge />
    </Suspense>
  )
}
