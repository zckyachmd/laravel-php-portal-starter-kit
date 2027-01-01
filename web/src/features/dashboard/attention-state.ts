export type DashboardAttentionState =
  'hidden' | 'loading' | 'actionable' | 'clear' | 'queue' | 'unavailable'

export function dashboardAttentionState({
  invitationsAuthorized,
  requestsAuthorized,
  invitationCount,
  requestQueueAvailable,
  loading,
}: {
  invitationsAuthorized: boolean
  requestsAuthorized: boolean
  invitationCount: number | null | undefined
  requestQueueAvailable: boolean | undefined
  loading: boolean
}): DashboardAttentionState {
  const requestsRelevant = requestsAuthorized && requestQueueAvailable !== false
  if (!invitationsAuthorized && !requestsRelevant) return 'hidden'
  if (loading) return 'loading'
  if (invitationsAuthorized && invitationCount != null && invitationCount > 0)
    return 'actionable'
  if (
    (invitationsAuthorized && invitationCount == null) ||
    (requestsRelevant && requestQueueAvailable === undefined)
  )
    return 'unavailable'
  if (requestsRelevant && requestQueueAvailable) return 'queue'
  return 'clear'
}
