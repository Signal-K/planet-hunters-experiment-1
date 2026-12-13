

const PRESET_CLOCK: Record<string, string> = {}

if (typeof window !== 'undefined') {
  const query = new URLSearchParams(window.location.search)
  const at = Date.parse(query.get('at') ?? PRESET_CLOCK[query.get('preset') ?? ''] ?? '')
  const flag = '__landnamDevClock'
  if (Number.isFinite(at) && !(window as unknown as Record<string, unknown>)[flag]) {
    const realNow = Date.now.bind(Date)
    const offset = at - realNow()
    Date.now = () => realNow() + offset
    ;(window as unknown as Record<string, unknown>)[flag] = true
  }
}
export {}
