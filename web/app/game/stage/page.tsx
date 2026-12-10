import { redirect } from 'next/navigation'
import { isDevLauncherEnabled } from '@/lib/devAccess'
import StageClient from './StageClient'
import StageGallery from './StageGallery'

// Isolated stage (dev/staging only). `/game/stage?preset=KEY` mounts ONE screen
// from fixture state, with no Flight Plan, auth gate, tickers, sync or chrome,
// so a scene/mechanic can be checked on its own without playing the loop.
//   preset=sandbox:<entry>[:<base64url setup>] strips campaign context and layers a setup over a fixture.
//   &hud=1 and &shower=1 opt back into sandbox-hidden chrome or the Orionids event.
//   &localSave=1 enables a disposable per-preset browser-local save; &reset=1 discards it and restarts the fixture.
//   &playtest=1 starts from an untouched local profile and saves only in this browser.
//   &time, &season, &sky, &menu, &building, &launchscene and &click are scene switches used by Things.
// With neither preset nor playtest it lists every fixture.
export default async function StagePage({ searchParams }: { searchParams: Promise<{ preset?: string; playtest?: string }> }) {
  if (!isDevLauncherEnabled()) redirect('/game')
  const { preset, playtest } = await searchParams
  if (preset || playtest === '1') return <StageClient />
  return <StageGallery />
}
