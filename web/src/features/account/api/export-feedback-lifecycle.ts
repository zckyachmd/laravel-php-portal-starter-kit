import type { ExportJob } from '@/features/operations/api/operations-client'

type Boundary = { identity: string; available: boolean }
export type ExportFeedbackCompletion = {
  identity: string
  outcome: 'ready' | 'failed' | 'error'
}

export function exportFeedbackBoundaryChanged(
  previous: Boundary,
  next: Boundary,
) {
  return (
    previous.identity !== next.identity || previous.available !== next.available
  )
}

/** Only the currently admitted tracked job may produce terminal feedback. */
export function resolveExportFeedbackCompletion(
  boundary: Boundary,
  trackedIdentity: string | undefined,
  state: ExportJob['state'] | undefined,
  failedToCheck: boolean,
): ExportFeedbackCompletion | null {
  if (
    !boundary.available ||
    !boundary.identity ||
    trackedIdentity !== boundary.identity
  )
    return null
  if (state === 'ready' || state === 'failed')
    return { identity: boundary.identity, outcome: state }
  return failedToCheck
    ? { identity: boundary.identity, outcome: 'error' }
    : null
}
