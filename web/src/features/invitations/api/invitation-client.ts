import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import { validInvitationCode } from './invitation-link.ts'

export type InvitationReview = {
  id: string
  kind: 'personal' | 'join_code'
  scope: 'app' | 'team'
  team_name: string | null
  role_name: string
  version: number
  expires_at: string
}

const record = (input: unknown): input is Record<string, unknown> =>
  typeof input === 'object' && input !== null && !Array.isArray(input)

export function decodeInvitationReview(input: unknown): InvitationReview {
  if (!record(input) || !record(input.invitation))
    throw new ApiResponseError('Invalid invitation review')

  const review = input.invitation
  if (
    (review.kind !== 'personal' && review.kind !== 'join_code') ||
    (review.kind === 'join_code' && review.scope !== 'team') ||
    typeof review.id !== 'string' ||
    !review.id ||
    (review.scope !== 'app' && review.scope !== 'team') ||
    (review.scope === 'app'
      ? review.team_name !== null
      : typeof review.team_name !== 'string' || !review.team_name.trim()) ||
    typeof review.role_name !== 'string' ||
    !review.role_name.trim() ||
    typeof review.version !== 'number' ||
    !Number.isSafeInteger(review.version) ||
    review.version < 1 ||
    review.version >= Number.MAX_SAFE_INTEGER ||
    typeof review.expires_at !== 'string' ||
    !Number.isFinite(Date.parse(review.expires_at))
  )
    throw new ApiResponseError('Invalid invitation review')

  return {
    id: review.id,
    kind: review.kind,
    scope: review.scope,
    team_name: review.team_name as string | null,
    role_name: review.role_name,
    version: review.version,
    expires_at: review.expires_at,
  }
}

export function invitationAvailable(options: unknown): boolean {
  return (
    record(options) &&
    options.invitation_enabled === true &&
    options.invitation_available === true
  )
}

export async function prepareInvitation(code: string) {
  if (!validInvitationCode(code))
    throw new ApiResponseError('Invalid code format')
  const response = await sessionMutation(
    '/api/v1/invitations/prepare',
    'POST',
    { code },
    [204],
  )
  assertPortalPrefix(response)
}

export async function clearInvitation() {
  const response = await sessionMutation(
    '/api/v1/invitations/prepare',
    'DELETE',
    undefined,
    [204],
  )
  assertPortalPrefix(response)
}

export function reviewInvitation(signal?: AbortSignal) {
  return getJson(
    '/api/v1/invitations/review',
    decodeInvitationReview,
    signal,
    'no-store',
  )
}

export async function decideInvitation(
  decision: 'accept' | 'decline',
  version: number,
) {
  if (
    !Number.isSafeInteger(version) ||
    version < 1 ||
    version >= Number.MAX_SAFE_INTEGER
  )
    throw new ApiResponseError('Invalid invitation version')
  const response = await sessionMutation(
    decision === 'accept'
      ? '/api/v1/invitations/accept'
      : '/api/v1/invitations/decline',
    'POST',
    { version },
    [204],
  )
  assertPortalPrefix(response)
}

export async function registerInvited(input: {
  name: string
  email: string
  password: string
  password_confirmation: string
}) {
  const response = await sessionMutation(
    '/api/v1/invitations/register',
    'POST',
    input,
    [201],
  )
  assertPortalPrefix(response)
}
