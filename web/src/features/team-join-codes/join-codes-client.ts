import {
  accessGet,
  accessMutate,
  accessPath,
  accessSegment,
  bool,
  int,
  list,
  record,
  string,
} from '../access-management/api/access-client.ts'
import { ApiResponseError } from '../../services/api/client.ts'
import { validInvitationCode } from '../invitations/api/invitation-link.ts'
import {
  joinRuleTypes,
  validateJoinEligibility,
  type JoinCondition,
  type JoinEligibility,
  type JoinRuleGroup,
  type MatchMode,
} from './eligibility.ts'
import type { InvitationTransport } from '../access-management/api/invitations-client.ts'

export const joinCodeStates = [
  'active',
  'exhausted',
  'expired',
  'revoked',
  'invalidated',
] as const
export type JoinCodeState = (typeof joinCodeStates)[number]
export type JoinCodeRecord = {
  id: string
  name: string
  team_id: string
  role_id: string
  role_name: string
  role_definition_version: number
  expires_at: string
  join_limit: number
  used_count: number
  remaining: number
  state: JoinCodeState
  version: number
  eligibility: JoinEligibility
  can_rotate: boolean
  can_revoke: boolean
}
export type JoinCodeRole = { id: string; name: string; version: number }
export type JoinCodeQuery = {
  search: string
  state: JoinCodeState | 'all'
  sort: 'name' | 'expires'
  direction: 'asc' | 'desc'
  page: number
}
export type CreateJoinCode = {
  name: string
  role_id: string
  role_definition_version: number
  expires_at: string
  join_limit: number
  eligibility: JoinEligibility
}
export type JoinCodeReceipt = { join_code: JoinCodeRecord; manual_code: string }
const invalid = (): never => {
  throw new ApiResponseError('Invalid team join code response')
}
const identifier = (v: unknown) => {
  const value = string(v)
  if (!value.trim() || value.length > 128) invalid()
  return value
}
const positive = (v: unknown) => {
  const value = int(v)
  if (value < 1 || value >= Number.MAX_SAFE_INTEGER) invalid()
  return value
}
const timestamp = (v: unknown) => {
  const value = string(v)
  if (!Number.isFinite(Date.parse(value))) invalid()
  return value
}
function matchMode(v: unknown): MatchMode {
  if (v === 'all' || v === 'any') return v
  return invalid()
}
function decodeCondition(value: unknown): JoinCondition {
  const v = record(value),
    type = string(v.type),
    text = string(v.value)
  if (!joinRuleTypes.some((t) => t === type)) return invalid()
  if (type === 'domain')
    return { type, value: text, include_subdomains: bool(v.include_subdomains) }
  return { type: type as Exclude<JoinCondition['type'], 'domain'>, value: text }
}
function decodeGroup(value: unknown): JoinRuleGroup {
  const v = record(value)
  return {
    match: matchMode(v.match),
    conditions: list(v.conditions, decodeCondition),
  }
}
export function decodeJoinCode(value: unknown, teamId: string): JoinCodeRecord {
  const v = record(value)
  if (string(v.team_id) !== teamId) return invalid()
  const state = string(v.state),
    join_limit = positive(v.join_limit),
    used_count = int(v.used_count),
    remaining = int(v.remaining)
  if (
    !joinCodeStates.some((s) => s === state) ||
    join_limit > 100 ||
    used_count > join_limit ||
    remaining !== join_limit - used_count
  )
    return invalid()
  const e = record(v.eligibility),
    eligibility = { ...decodeGroup(e), groups: list(e.groups, decodeGroup) }
  if (validateJoinEligibility(eligibility, join_limit)) return invalid()
  const can_rotate = bool(v.can_rotate),
    can_revoke = bool(v.can_revoke)
  if ((can_rotate && state !== 'active') || (can_revoke && state === 'revoked'))
    return invalid()
  return {
    id: identifier(v.id),
    name: string(v.name),
    team_id: teamId,
    role_id: identifier(v.role_id),
    role_name: string(v.role_name),
    role_definition_version: positive(v.role_definition_version),
    expires_at: timestamp(v.expires_at),
    join_limit,
    used_count,
    remaining,
    state: state as JoinCodeState,
    version: positive(v.version),
    eligibility,
    can_rotate,
    can_revoke,
  }
}
export function decodeJoinCodePage(value: unknown, teamId: string) {
  const v = record(value),
    items = list(v.data, (item) => decodeJoinCode(item, teamId)),
    page = positive(v.current_page),
    lastPage = positive(v.last_page),
    per_page = positive(v.per_page),
    total = int(v.total)
  if (
    items.length > per_page ||
    items.length > total ||
    page > lastPage ||
    new Set(items.map((item) => item.id)).size !== items.length
  )
    return invalid()
  return { items, page, per_page, total, can_create: bool(v.can_create) }
}
const base = (
  teamId: string,
  transport: InvitationTransport,
): `/api/v1/${string}` =>
  `/api/v1/${transport === 'workspace' ? 'workspace' : 'teams'}/${accessSegment(teamId)}/join-codes`
export const joinCodesKey = (
  accountId: string,
  teamId: string,
  transport: InvitationTransport,
) => ['team-join-codes', accountId, transport, teamId] as const
export function getJoinCodes(
  teamId: string,
  transport: InvitationTransport,
  query: JoinCodeQuery,
  signal?: AbortSignal,
) {
  return accessGet(
    accessPath(base(teamId, transport), query),
    (value) => decodeJoinCodePage(value, teamId),
    signal,
  )
}
export function getJoinCodeRoles(
  teamId: string,
  transport: InvitationTransport,
  search: string,
  signal?: AbortSignal,
) {
  return accessGet(
    accessPath(`${base(teamId, transport)}/roles`, { search }),
    (value) => {
      const items = list(record(value).items, (item) => {
        const r = record(item)
        return {
          id: identifier(r.id),
          name: string(r.name),
          version: positive(r.version),
        }
      })
      if (new Set(items.map((r) => r.id)).size !== items.length)
        return invalid()
      return items
    },
    signal,
  )
}
function receipt(value: unknown, teamId: string): JoinCodeReceipt {
  const v = record(value),
    manual_code = string(v.manual_code)
  if (!validInvitationCode(manual_code)) return invalid()
  return { join_code: decodeJoinCode(v.join_code, teamId), manual_code }
}
export function createJoinCode(
  teamId: string,
  transport: InvitationTransport,
  input: CreateJoinCode,
) {
  return accessMutate(
    base(teamId, transport),
    'POST',
    input,
    (value) => receipt(value, teamId),
    [201],
  )
}
export function rotateJoinCode(
  teamId: string,
  transport: InvitationTransport,
  code: JoinCodeRecord,
) {
  return accessMutate(
    `${base(teamId, transport)}/${accessSegment(code.id)}/rotate`,
    'POST',
    { version: code.version },
    (value) => receipt(value, teamId),
    [200, 201],
  )
}
export function revokeJoinCode(
  teamId: string,
  transport: InvitationTransport,
  code: JoinCodeRecord,
  reason: string,
) {
  return accessMutate(
    `${base(teamId, transport)}/${accessSegment(code.id)}/revoke`,
    'POST',
    { version: code.version, reason },
    (value) => decodeJoinCode(record(value).join_code, teamId),
    [200],
  )
}
