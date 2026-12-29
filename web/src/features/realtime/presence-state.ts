import {
  ApiHttpError,
  ApiResponseError,
  assertPortalPrefix,
  retryAfterSeconds,
} from '../../services/api/client.ts'
import { readXsrfToken } from '../../services/api/session-mutation.ts'

export const PRESENCE_REFRESH_MS = 30_000
export const PRESENCE_CHANGE_MS = 150
export type PresenceState = 'online' | 'idle' | 'offline' | 'unknown'

export function decodePresence(value: unknown): PresenceState {
  if (
    value === 'online' ||
    value === 'idle' ||
    value === 'offline' ||
    value === 'unknown'
  )
    return value
  throw new ApiResponseError('Invalid presence state')
}

export function decodePresenceEvent(value: unknown): number | null {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== 2 ||
    !('topic' in value) ||
    !('version' in value) ||
    value.topic !== 'presence' ||
    typeof value.version !== 'number' ||
    !Number.isSafeInteger(value.version) ||
    value.version < 1
  )
    return null
  return value.version
}

/** A presence event carries no user/team identity. Only existing, active, authorized reads are eligible. */
export function presenceQueryMatches(
  key: readonly unknown[],
  accountId: string,
  capabilities: readonly string[],
) {
  if (key[1] !== accountId) return false
  if (key[0] === 'user-admin')
    return (
      capabilities.includes('users.view') &&
      (key[2] === 'directory' || key[2] === 'detail')
    )
  return (
    ((key[0] === 'team-admin' && capabilities.includes('teams.view')) ||
      key[0] === 'team-workspace') &&
    typeof key[2] === 'string' &&
    (key[3] === 'members' || key[3] === 'member-inspector')
  )
}

export async function postPresence(
  clientId: string,
  focused: boolean,
  signal: AbortSignal,
): Promise<boolean> {
  // Channel authorization already established CSRF. This ephemeral signal is not
  // a user mutation and must not keep update/reload or navigation guards busy.
  const token = readXsrfToken(document.cookie)
  if (!token) throw new ApiResponseError('CSRF cookie unavailable')
  const response = await fetch('/api/v1/realtime/presence', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': token,
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({ client_id: clientId, focused }),
  })
  if (response.status !== 200)
    throw new ApiHttpError(
      response.status,
      [],
      retryAfterSeconds(response.headers.get('Retry-After')),
    )
  assertPortalPrefix(response)
  const body: unknown = await response.json()
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !('enabled' in body) ||
    typeof body.enabled !== 'boolean'
  )
    throw new ApiResponseError('Invalid presence response')
  return body.enabled
}
