import { validUserId } from '../../../lib/user-id.ts'
import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { AccessRequestCreateInput } from '@/services/api/generated/accessRequestCreateInput'
import type { AccessRequestCancelInput } from '@/services/api/generated/accessRequestCancelInput'
import type { AccessRequestRecord } from '@/services/api/generated/accessRequestRecord'
import type { AccessRequestResult } from '@/services/api/generated/accessRequestResult'
import type { AccessRequestTargets } from '@/services/api/generated/accessRequestTargets'

const states = ['pending', 'approved', 'rejected', 'cancelled', 'superseded']
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function nonempty(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}
function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

export function decodeOwnAccessRequest(
  value: unknown,
  userId: string,
): AccessRequestResult {
  if (!validUserId(userId) || !record(value) || !('request' in value))
    throw new ApiResponseError('Invalid access request response')
  if (value.request === null) return { request: null }
  const item = value.request
  if (
    !record(item) ||
    !nonempty(item.id) ||
    !uuid.test(item.id) ||
    item.user_id !== userId ||
    (item.scope !== 'app' && item.scope !== 'team') ||
    !nullableString(item.team_id) ||
    !nullableString(item.team_name) ||
    (item.scope === 'app' &&
      (item.team_id !== null || item.team_name !== null)) ||
    (item.scope === 'team' &&
      (!nonempty(item.team_id) ||
        !uuid.test(item.team_id) ||
        !nonempty(item.team_name))) ||
    typeof item.state !== 'string' ||
    !states.includes(item.state) ||
    !nullableString(item.role_id) ||
    !nullableString(item.role_name) ||
    (item.state === 'approved'
      ? !nonempty(item.role_id)
      : item.role_id !== null || item.role_name !== null) ||
    !nullableString(item.request_reason) ||
    typeof item.version !== 'number' ||
    !Number.isSafeInteger(item.version) ||
    item.version < 1 ||
    item.version > 9007199254740990 ||
    !nonempty(item.created_at) ||
    !Number.isFinite(Date.parse(item.created_at)) ||
    'review_reason' in item ||
    'user_email' in item ||
    'user_name' in item
  )
    throw new ApiResponseError('Invalid access request record')

  return { request: item as unknown as AccessRequestRecord }
}

export function decodeAccessRequestTargets(
  value: unknown,
): AccessRequestTargets {
  if (
    !record(value) ||
    (value.scope !== 'app' && value.scope !== 'team') ||
    !Array.isArray(value.teams) ||
    value.teams.length > 100 ||
    (value.scope === 'app' && value.teams.length !== 0) ||
    !value.teams.every(
      (team) =>
        record(team) &&
        nonempty(team.id) &&
        uuid.test(team.id) &&
        nonempty(team.name),
    ) ||
    new Set(value.teams.map((team) => team.id)).size !== value.teams.length
  )
    throw new ApiResponseError('Invalid request targets')
  return value as unknown as AccessRequestTargets
}

export function getOwnAccessRequest(userId: string, signal?: AbortSignal) {
  return getJson(
    '/api/v1/access/request',
    (value) => decodeOwnAccessRequest(value, userId),
    signal,
    'no-store',
  )
}

export function getAccessRequestTargets(signal?: AbortSignal) {
  return getJson(
    '/api/v1/access/request/targets',
    decodeAccessRequestTargets,
    signal,
    'no-store',
  )
}

async function readMutation(response: Response, userId: string) {
  assertPortalPrefix(response)
  if (
    response.headers
      .get('Content-Type')
      ?.split(';')[0]
      ?.trim()
      .toLowerCase() !== 'application/json'
  )
    throw new ApiResponseError('Expected access request JSON')
  const data = decodeOwnAccessRequest(await response.json(), userId)
  if (data.request === null)
    throw new ApiResponseError('Missing access request result')
  return data
}

export async function createAccessRequest(
  userId: string,
  input: AccessRequestCreateInput,
) {
  const result = await readMutation(
    await sessionMutation(
      '/api/v1/access/request',
      'POST',
      { ...input },
      [201],
    ),
    userId,
  )
  if (result.request?.state !== 'pending')
    throw new ApiResponseError('Unexpected submitted request state')
  return result
}

export async function cancelAccessRequest(
  userId: string,
  id: string,
  input: AccessRequestCancelInput,
) {
  if (!uuid.test(id))
    throw new ApiResponseError('Invalid access request identifier')
  const result = await readMutation(
    await sessionMutation(
      `/api/v1/access/request/${id}`,
      'DELETE',
      { ...input },
      [200],
    ),
    userId,
  )
  if (result.request?.id !== id || result.request?.state !== 'cancelled')
    throw new ApiResponseError('Unexpected cancelled request state')
  return result
}
