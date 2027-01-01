import { validUserId } from '../../../lib/user-id.ts'
import {
  accessGet,
  accessMutate,
  accessPath,
  accessSegment,
  bool,
  int,
  list,
  nullableString,
  record,
  string,
} from './access-client.ts'
import {
  ApiHttpError,
  ApiResponseError,
  assertPortalPrefix,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'

export const invitationStates = [
  'pending',
  'accepted',
  'declined',
  'revoked',
  'expired',
  'invalidated',
  'superseded',
] as const
export type InvitationState = (typeof invitationStates)[number]
export type InvitationMethod = 'email_link' | 'manual_code'
export type InvitationDelivery = 'not_sent' | 'queued' | 'sent' | 'failed'
export type InvitationLifetime = 24 | 72 | 168
export type InvitationRecord = {
  id: string
  scope: 'app' | 'team'
  team_id: string | null
  team_name: string | null
  recipient_kind: 'registered' | 'new_account'
  recipient_id: string | null
  recipient_name: string | null
  recipient_email: string
  role_id: string
  role_name: string
  state: InvitationState
  delivery_method: InvitationMethod
  delivery_state: InvitationDelivery
  version: number
  created_at: string
  expires_at: string
  sent_at: string | null
  can_revoke: boolean
  can_rotate: boolean
}
export type InvitationRecipient = { id: string; name: string; email: string }
export type InvitationRole = {
  id: string
  name: string
  definition_version: number
}
export type InvitationQuery = {
  search?: string
  state?: InvitationState | 'all'
  sort?: 'recipient' | 'expires'
  direction?: 'asc' | 'desc'
  page?: number
}
export type IssueInvitation = (
  | { recipient_id: string; recipient_kind?: 'registered' }
  | { recipient_kind: 'new_account'; recipient_email: string }
) & {
  role_id: string
  role_definition_version: number
  delivery_method: InvitationMethod
  expires_in_hours: InvitationLifetime
}
export type InvitationReceipt = {
  invitation: InvitationRecord
  manual_code: string | null
}
function fail(): never {
  throw new ApiResponseError('Invalid invitation response')
}
export type InvitationTransport = 'console' | 'workspace'
export function invitationBase(
  teamId: string | null,
  transport: InvitationTransport = 'console',
): `/api/v1/${string}` {
  if (transport === 'workspace') {
    if (teamId === null) return fail()
    return `/api/v1/workspace/${accessSegment(teamId)}/invitations`
  }
  return teamId === null
    ? '/api/v1/users/invitations'
    : `/api/v1/teams/${accessSegment(teamId)}/invitations`
}
export const invitationCacheNamespace = (
  transport: InvitationTransport = 'console',
) =>
  transport === 'workspace' ? 'workspace-invitations' : 'access-invitations'
export function decodeInvitation(
  value: unknown,
  teamId: string | null,
): InvitationRecord {
  const item = record(value)
  const state = string(item.state)
  const method = string(item.delivery_method)
  const delivery = string(item.delivery_state)
  const scope = teamId === null ? 'app' : 'team'
  const version = int(item.version)
  const recipientKind = string(item.recipient_kind)
  const recipientId = nullableString(item.recipient_id)
  const recipientName = nullableString(item.recipient_name)
  if (
    [
      'manual_code',
      'code',
      'token',
      'token_digest',
      'invitation_url',
      'link',
    ].some((key) => Object.hasOwn(item, key)) ||
    (recipientId !== null && !validUserId(recipientId)) ||
    (recipientKind !== 'registered' && recipientKind !== 'new_account') ||
    (recipientKind === 'registered' && (!recipientId || !recipientName)) ||
    (recipientId === null) !== (recipientName === null) ||
    item.scope !== scope ||
    item.team_id !== teamId ||
    !invitationStates.some((candidate) => candidate === state) ||
    (method !== 'manual_code' && method !== 'email_link') ||
    (method === 'manual_code'
      ? delivery !== 'not_sent'
      : !['queued', 'sent', 'failed'].includes(delivery)) ||
    version < 1
  )
    return fail()
  return {
    id: string(item.id),
    scope,
    team_id: teamId,
    team_name: nullableString(item.team_name),
    recipient_kind: recipientKind,
    recipient_id: recipientId,
    recipient_name: recipientName,
    recipient_email: string(item.recipient_email),
    role_id: string(item.role_id),
    role_name: string(item.role_name),
    state: state as InvitationState,
    delivery_method: method,
    delivery_state: delivery as InvitationDelivery,
    version,
    created_at: string(item.created_at),
    expires_at: string(item.expires_at),
    sent_at: nullableString(item.sent_at),
    can_revoke: bool(item.can_revoke),
    can_rotate: bool(item.can_rotate),
  }
}
export function decodeInvitationReceipt(
  value: unknown,
  teamId: string | null,
  expectedMethod: InvitationMethod,
): InvitationReceipt {
  const item = record(value)
  const invitation = decodeInvitation(item.invitation, teamId)
  const code = nullableString(item.manual_code)
  if (
    invitation.state !== 'pending' ||
    invitation.delivery_method !== expectedMethod ||
    (expectedMethod === 'manual_code'
      ? code === null || !/^[A-Za-z0-9_-]{43}$/.test(code)
      : code !== null)
  )
    return fail()
  return { invitation, manual_code: code }
}
export function getInvitations(
  teamId: string | null,
  query: InvitationQuery,
  signal?: AbortSignal,
  transport: InvitationTransport = 'console',
) {
  return accessGet(
    accessPath(invitationBase(teamId, transport), query),
    (value) => {
      const response = record(value)
      const items = list(response.data, (item) =>
        decodeInvitation(item, teamId),
      )
      const page = int(response.current_page)
      const lastPage = int(response.last_page)
      const perPage = int(response.per_page)
      const total = int(response.total)
      if (
        page < 1 ||
        lastPage < page ||
        perPage < 1 ||
        items.length > perPage ||
        items.length > total
      )
        return fail()
      return {
        items,
        page,
        per_page: perPage,
        total,
        can_issue: bool(response.can_issue),
        can_issue_new_account:
          bool(response.can_issue_new_account) && transport === 'console',
        email_available: bool(response.email_available),
      }
    },
    signal,
  )
}
export function exactRecipientEmail(value: string) {
  const email = value.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : ''
}
export function getInvitationRecipients(
  teamId: string | null,
  search: string,
  signal?: AbortSignal,
  transport: InvitationTransport = 'console',
) {
  return accessGet(
    accessPath(`${invitationBase(teamId, transport)}/recipients`, { search }),
    (value) =>
      list(record(value).items, (entry): InvitationRecipient => {
        const item = record(entry)
        if (!validUserId(item.id)) return fail()
        return {
          id: item.id,
          name: string(item.name),
          email: string(item.email),
        }
      }),
    signal,
  )
}
export function decodeInvitationRole(value: unknown): InvitationRole {
  const item = record(value)
  const definition_version = int(item.definition_version)
  if (definition_version < 1) return fail()
  return { id: string(item.id), name: string(item.name), definition_version }
}
export function getInvitationRoles(
  teamId: string | null,
  recipientId: string,
  search: string,
  signal?: AbortSignal,
  transport: InvitationTransport = 'console',
) {
  return accessGet(
    accessPath(`${invitationBase(teamId, transport)}/roles`, {
      recipient_id: recipientId,
      search,
    }),
    (value) => list(record(value).items, decodeInvitationRole),
    signal,
  )
}
export function getNewAccountInvitationRoles(
  teamId: string | null,
  email: string,
  search: string,
  signal?: AbortSignal,
  transport: InvitationTransport = 'console',
) {
  if (transport !== 'console') return fail()
  return accessGet(
    accessPath(`${invitationBase(teamId, transport)}/roles`, {
      recipient_kind: 'new_account',
      recipient_email: email,
      search,
    }),
    (value) => list(record(value).items, decodeInvitationRole),
    signal,
  )
}
/** Never return a raw token in errors, cache, url or diagnostic output. */
async function mutateReceipt(
  path: `/api/v1/${string}`,
  teamId: string | null,
  method: InvitationMethod,
  body: Record<string, unknown>,
  status: number,
) {
  try {
    const response = await sessionMutation(path, 'POST', body, [status])
    assertPortalPrefix(response)
    if (
      response.headers
        .get('Content-Type')
        ?.split(';')[0]
        .trim()
        .toLowerCase() !== 'application/json' ||
      !response.headers
        .get('Cache-Control')
        ?.split(',')
        .some((directive) => directive.trim().toLowerCase() === 'no-store')
    )
      return fail()
    return decodeInvitationReceipt(await response.json(), teamId, method)
  } catch (error) {
    if (error instanceof ApiHttpError) throw error
    throw new ApiResponseError('Invitation result could not be confirmed')
  }
}
export function issueInvitation(
  teamId: string | null,
  input: IssueInvitation,
  transport: InvitationTransport = 'console',
) {
  return mutateReceipt(
    invitationBase(teamId, transport),
    teamId,
    input.delivery_method,
    input,
    201,
  )
}
export function rotateInvitation(
  teamId: string | null,
  invitation: InvitationRecord,
  expires_in_hours: InvitationLifetime,
  transport: InvitationTransport = 'console',
) {
  return mutateReceipt(
    `${invitationBase(teamId, transport)}/${accessSegment(invitation.id)}/rotate`,
    teamId,
    invitation.delivery_method,
    { version: invitation.version, expires_in_hours },
    200,
  )
}
export function revokeInvitation(
  teamId: string | null,
  invitation: InvitationRecord,
  reason: string,
  transport: InvitationTransport = 'console',
) {
  return accessMutate(
    `${invitationBase(teamId, transport)}/${accessSegment(invitation.id)}/revoke`,
    'POST',
    { version: invitation.version, reason },
    (value) => decodeInvitation(record(value).invitation, teamId),
    [200],
  )
}
