'use client'

import { usePushNotifications } from '@/lib/hooks/usePushNotifications'

interface PushOptInProps {
  userId?: string
}

export function PushOptIn({ userId }: PushOptInProps) {
  const { state, loading, subscribe, unsubscribe } = usePushNotifications(userId)

  if (state === 'unsupported') return null

  // A denied browser permission cannot be repaired from inside the game.
  // Rendering a persistent warning over the Hub only competes with mission
  // controls; Settings can explain how to re-enable it later.
  if (state === 'denied') return null

  if (state === 'granted') {
    return (
      <button
        type="button"
        className="ln-btn ln-btn--secondary"
        onClick={unsubscribe}
        disabled={loading}
      >
        {loading ? 'WORKING…' : 'NOTIFICATIONS ON — TAP TO DISABLE'}
      </button>
    )
  }

  return (
    <button
      type="button"
      className="ln-btn ln-btn--primary"
      onClick={subscribe}
      disabled={loading}
    >
      {loading ? 'WORKING…' : 'ENABLE MISSION ALERTS'}
    </button>
  )
}
