export type MissionBoardTab = 'contracts' | 'program' | 'events' | 'free'

let pending: MissionBoardTab | null = null
let pendingEvent: string | null = null
let pendingMineral: string | null = null
let pendingSite: { targetId: string; runId: string | null } | null = null
let pendingWorkshopStation: 'lander' | null = null
let pendingScan: string | null = null
let lastTab: MissionBoardTab | null = null

/** The tab the player last used. Coming back to the board (Back from a launch review, a remount) keeps it instead of snapping to Contracts. */
export function rememberMissionBoardTab(tab: MissionBoardTab): void {
  lastTab = tab
}


export function pendingMissionBoardMineral(): string | null {
  return pendingMineral
}

/**
 * Open the board on one body: the Free run tab with that site and run picked, or the Contracts tab showing only the
 * offers there (the probe readout's "Targeted run" and "Contracts" buttons).
 */
export function requestMissionBoardSite(tab: 'free' | 'contracts', targetId: string, runId: string | null = null): void {
  pending = tab
  pendingEvent = null
  pendingMineral = null
  pendingSite = { targetId, runId }
  pendingScan = null
}

export function pendingMissionBoardSite(): { targetId: string; runId: string | null } | null {
  return pendingSite
}

/** Return from the board's lander gate to the exact Workshop station. */
export function requestWorkshopStation(station: 'lander'): void {
  pendingWorkshopStation = station
}

export function consumeWorkshopStation(): 'lander' | null {
  const station = pendingWorkshopStation
  pendingWorkshopStation = null
  return station
}

/** Open the board directly on the orbital scan for one body. */
export function requestMissionBoardScan(targetId: string): void {
  requestMissionBoardSite('free', targetId)
  pendingScan = targetId
}

export function pendingMissionBoardScan(): string | null {
  return pendingScan
}

/** Next Mission Board open lands on this tab (Program from the telescope prompt, for example). */
export function requestMissionBoardTab(tab: MissionBoardTab): void {
  pending = tab
  pendingMineral = null
  pendingSite = null
  pendingScan = null
  if (tab !== 'events') pendingEvent = null
}

/** Open the Mission Board on one specific event card. */
export function requestMissionBoardEvent(eventId: string): void {
  pending = 'events'
  pendingEvent = eventId
  pendingMineral = null
  pendingSite = null
  pendingScan = null
}

/** Read during render without consuming: React Strict Mode may mount the board twice. */
export function pendingMissionBoardTab(): MissionBoardTab | null {
  return pending
}

export function pendingMissionBoardEvent(): string | null {
  return pendingEvent
}

/** Consume only after the visible board has committed. */
export function clearMissionBoardTab(): void {
  pending = null
  pendingSite = null
  pendingScan = null
  pendingEvent = null
  pendingMineral = null
}
