export const OPEN_ORIONIDS_READING_EVENT = 'landnam:open-orionids-reading'

export interface OrionidsReadingDetail {
  /** Runs once the player passes the check, e.g. to open the event itself. */
  onPass?: () => void
}

