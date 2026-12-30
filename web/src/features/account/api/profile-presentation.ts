import type { QueryClient } from '@tanstack/react-query'
import {
  authBoundaryIdentity,
  sessionKey,
  type Session,
} from '../../auth/api/session-state.ts'
import type { AccountProfile } from '@/services/api/generated/accountProfile'

export const accountProfileKey = (id: string) =>
  ['account', id, 'profile'] as const

/**
 * A successful own-profile PATCH returns the persisted presentation, not an
 * authorization receipt. Reconcile just that profile and the presentation
 * fields of the same admitted session; never reset the private query cache or
 * cancel an in-flight authoritative session check.
 */
export async function commitOwnProfilePresentation(
  client: QueryClient,
  submittedSession: Session,
  profile: AccountProfile,
) {
  const submitted = submittedSession.user
  if (
    !submitted ||
    submitted.id !== profile.id ||
    (submittedSession.state !== 'authenticated' &&
      submittedSession.state !== 'team_workspace')
  )
    return false

  const key = accountProfileKey(profile.id)
  await client.cancelQueries({ queryKey: key, exact: true })

  const state = client.getQueryState<Session>(sessionKey)
  const current = state?.data
  if (
    !state ||
    !current?.user ||
    state.status !== 'success' ||
    state.fetchStatus !== 'idle' ||
    state.isInvalidated ||
    authBoundaryIdentity(current) !== authBoundaryIdentity(submittedSession) ||
    current.mfa_required !== submittedSession.mfa_required ||
    current.user.email !== profile.email ||
    current.user.email_verified !== profile.email_verified
  )
    return false

  client.setQueryData(key, profile)
  client.setQueryData<Session>(
    sessionKey,
    {
      ...current,
      user: {
        ...current.user,
        name: profile.name,
        username: profile.username,
        avatar_revision: profile.avatar.custom ? profile.avatar.revision : null,
      },
    },
    // Do not extend the freshness of the last authoritative session check.
    { updatedAt: state.dataUpdatedAt },
  )
  return true
}
