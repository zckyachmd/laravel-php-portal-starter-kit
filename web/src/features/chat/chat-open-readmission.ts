type Window = {
  kind: string
  id: string
  participantId?: string | null
  epoch: number
  requiresReadmission: boolean
  refreshOnOpen?: boolean
}

/** Only a deliberate directory click may use this non-authoritative hint. */
export function shouldRefreshDirectOnOpen(
  row: Window,
  failedKey: string | null,
) {
  return (
    row.kind === 'direct' &&
    row.requiresReadmission &&
    row.refreshOnOpen === true &&
    failedKey !== `${row.id}:${row.epoch}`
  )
}

/** A receipt alone is insufficient to present a room; verify the fresh exact directory window. */
export function isRefreshedDirectWindow(previous: Window, current: Window) {
  return (
    previous.kind === 'direct' &&
    current.kind === 'direct' &&
    current.id === previous.id &&
    typeof previous.participantId === 'string' &&
    current.participantId === previous.participantId &&
    current.epoch === previous.epoch + 1 &&
    !current.requiresReadmission
  )
}
