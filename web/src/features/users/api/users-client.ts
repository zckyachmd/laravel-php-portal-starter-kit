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
} from '../../access-management/api/access-client.ts'
import {
  decodePresence,
  decodePresenceLastSeen,
} from '../../realtime/presence-state.ts'
import { ApiResponseError } from '../../../services/api/client.ts'
import type { UserSummary } from '@/services/api/generated/userSummary'
import type { UserDetailResult } from '@/services/api/generated/userDetailResult'
export type { UserSummary }
export type UserDetail = UserDetailResult
export type UserQuery = {
  q: string
  status: 'all' | 'active' | 'inactive'
  role_id?: string
  sort: 'name' | 'last_sign_in' | 'created_at'
  direction: 'asc' | 'desc'
  page: number
  per_page: number
}
export function decodeUserSummary(value: unknown): UserSummary {
  const r = record(value)
  if (!validUserId(r.id)) throw new ApiResponseError('Invalid account identity')
  if (r.status !== 'active' && r.status !== 'inactive')
    throw new ApiResponseError('Invalid account status')
  const presence = decodePresence(r.presence)
  return {
    id: r.id,
    name: string(r.name),
    username: string(r.username),
    email: string(r.email),
    email_verified: bool(r.email_verified),
    status: r.status,
    last_sign_in_at: nullableString(r.last_sign_in_at),
    created_at: nullableString(r.created_at ?? null),
    presence,
    presence_last_seen_at: decodePresenceLastSeen(
      r.presence_last_seen_at,
      presence,
    ),
    access_revision: int(r.access_revision),
    app_roles: list(r.app_roles, (x) => {
      const role = record(x)
      return {
        id: string(role.id),
        name: string(role.name),
        protected: bool(role.protected),
      }
    }),
    team_count: r.team_count === null ? null : int(r.team_count),
    can_manage: bool(r.can_manage),
    can_assign: bool(r.can_assign),
    can_reset_totp: bool(r.can_reset_totp),
    can_remove_passkeys: bool(r.can_remove_passkeys),
  }
}
export function decodeUserDetail(value: unknown): UserDetail {
  const r = record(value),
    u = record(r.user),
    security = record(u.security)
  return {
    user: {
      ...decodeUserSummary(u),
      memberships: list(u.memberships, (x) => {
        const team = record(x)
        return {
          id: string(team.id),
          name: string(team.name),
          team_admin: bool(team.team_admin),
        }
      }),
      security: {
        mfa_enrolled: bool(security.mfa_enrolled),
        passkey_count: int(security.passkey_count),
      },
    },
    can_manage: bool(r.can_manage),
    can_assign: bool(r.can_assign),
    can_reset_totp: bool(r.can_reset_totp),
    can_remove_passkeys: bool(r.can_remove_passkeys),
    assignable_app_roles: list(r.assignable_app_roles, (x) => {
      const role = record(x)
      return { id: string(role.id), name: string(role.name) }
    }),
  }
}
export function decodeUsers(value: unknown) {
  const r = record(value),
    meta = record(r.meta),
    stats = record(r.stats)
  const items = list(r.data, decodeUserSummary),
    current_page = int(meta.current_page),
    per_page = int(meta.per_page),
    total = int(meta.total),
    last_page = int(meta.last_page)
  if (
    !current_page ||
    !per_page ||
    !last_page ||
    current_page > last_page ||
    items.length > per_page ||
    items.length > total
  )
    throw new ApiResponseError('Invalid user pagination')
  const active = int(stats.active),
    inactive = int(stats.inactive),
    all = int(stats.total)
  if (active + inactive !== all)
    throw new ApiResponseError('Invalid user statistics')
  return {
    items,
    page: current_page,
    per_page,
    total,
    last_page,
    stats: { total: all, active, inactive },
    can_manage: bool(r.can_manage),
    can_assign: bool(r.can_assign),
    can_recover_security: bool(r.can_recover_security),
    teams_enabled: bool(r.teams_enabled),
    role_filters: list(r.role_filters, (x) => {
      const role = record(x)
      return { id: string(role.id), name: string(role.name) }
    }),
    role_filters_truncated: bool(r.role_filters_truncated),
  }
}
const userPath = (id: string): `/api/v1/users/${string}` =>
  `/api/v1/users/${accessSegment(id)}`
export function getUsers(query: UserQuery, signal?: AbortSignal) {
  return accessGet(accessPath('/api/v1/users', query), decodeUsers, signal)
}
export function getUser(id: string, signal?: AbortSignal) {
  return accessGet(userPath(id), decodeUserDetail, signal)
}
export function saveAppRoles(
  id: string,
  input: { version: number; role_ids: string[] },
) {
  return accessMutate(
    `${userPath(id)}/app-roles`,
    'PATCH',
    input,
    decodeUserDetail,
    [200],
  )
}
export function updateUserStatus(
  id: string,
  input: { version: number; active: boolean; reason: string },
) {
  return accessMutate(
    `${userPath(id)}/status`,
    'PATCH',
    input,
    decodeUserDetail,
    [200],
  )
}
export function revokeUserSessions(
  id: string,
  input: { version: number; reason: string },
) {
  return accessMutate(
    `${userPath(id)}/revoke-sessions`,
    'POST',
    input,
    decodeUserDetail,
    [200],
  )
}

export type { UserDirectoryExportInput } from '@/services/api/generated/userDirectoryExportInput'

export function recoverUserSecurity(
  id: string,
  action: 'reset-totp' | 'remove-passkeys',
  input: { version: number; reason: string; current_password: string },
) {
  return accessMutate(
    `${userPath(id)}/${action === 'reset-totp' ? 'reset-authenticator' : 'remove-passkeys'}`,
    'POST',
    input,
    decodeUserDetail,
    [200],
  )
}
