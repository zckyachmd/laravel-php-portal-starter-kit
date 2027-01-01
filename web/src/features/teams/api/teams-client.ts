import {
  decodePresence,
  decodePresenceLastSeen,
} from '../../realtime/presence-state.ts'
import { normalizedTeamIcon } from '../../../components/shared/team-icon-state.ts'
import {
  accessGet,
  accessMutate,
  accessPath,
  accessSegment,
  bool,
  int,
  list,
  nullableString,
  page,
  record,
  string,
} from '../../access-management/api/access-client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import {
  ApiResponseError,
  assertPortalPrefix,
} from '../../../services/api/client.ts'
import type { TeamSummary } from '@/services/api/generated/teamSummary'
import type { TeamDetail as GeneratedTeamDetail } from '@/services/api/generated/teamDetail'
import type { TeamMember as GeneratedTeamMember } from '@/services/api/generated/teamMember'
import type { TeamMemberInspector } from '@/services/api/generated/teamMemberInspector'
import {
  validTeamId,
  validUserId,
} from '../../access-management/route-state.ts'
import type { TeamRole } from '@/services/api/generated/teamRole'
import type { TeamMutationResult } from '@/services/api/generated/teamMutationResult'
import type { TeamsPage } from '@/services/api/generated/teamsPage'
import type { TeamRoleOption } from '@/services/api/generated/teamRoleOption'
import type { TeamRolesPage } from '@/services/api/generated/teamRolesPage'
import type { TeamCandidate as GeneratedTeamCandidate } from '@/services/api/generated/teamCandidate'
export type { TeamSummary, TeamRole, TeamMemberInspector }
export type TeamDetail = GeneratedTeamDetail
export type TeamMember = GeneratedTeamMember & {
  console_access: boolean
  workspace_eligible: boolean
  can_reset_email: boolean
}
export type TeamCandidate = GeneratedTeamCandidate & {
  console_access: boolean
  workspace_eligible: boolean
}
export type TeamQuery = {
  search: string
  status: 'active' | 'archived' | 'all'
  sort: 'name' | 'members' | 'effective_admins' | 'created'
  direction: 'asc' | 'desc'
  page: number
}
export function decodeTeam(value: unknown): TeamSummary {
  const r = record(value)
  return {
    id: string(r.id),
    name: string(r.name),
    ...(Object.hasOwn(r, 'icon') ? { icon: normalizedTeamIcon(r.icon) } : {}),
    description: nullableString(r.description),
    active: bool(r.active),
    access_requests_open: bool(r.access_requests_open),
    version: int(r.version),
    members: r.members === null ? null : int(r.members),
    effective_admins:
      r.effective_admins === null ? null : int(r.effective_admins),
    created_at: nullableString(r.created_at),
    updated_at: nullableString(r.updated_at),
  }
}
export function decodeTeamDetail(value: unknown): TeamDetail {
  const r = record(value),
    caps = record(r.capabilities)
  const capabilities = {
    view: bool(caps.view),
    manage: bool(caps.manage),
    view_members: bool(caps.view_members),
    manage_members: bool(caps.manage_members),
    manage_admins: bool(caps.manage_admins),
    view_roles: bool(caps.view_roles),
    manage_roles: bool(caps.manage_roles),
    manage_invitations: bool(caps.manage_invitations),
    manage_join_codes: bool(caps.manage_join_codes),
    manage_requests: bool(caps.manage_requests),
    view_activity: bool(caps.view_activity),
    view_audit: bool(caps.view_audit),
    request_reset_email: bool(caps.request_reset_email),
  }
  return {
    ...decodeTeam(r),
    capabilities,
  }
}
export function decodeTeamMutation(value: unknown): TeamMutationResult {
  const r = record(value)
  if (Object.keys(r).length === 2 && 'id' in r && 'version' in r)
    return { id: string(r.id), version: int(r.version) }
  return decodeTeamDetail(value)
}
function decodeMemberProjection(
  r: Record<string, unknown>,
): Omit<TeamMemberInspector, 'team_id'> {
  if (!validTeamId(r.id) || !validUserId(r.user_id))
    throw new ApiResponseError('Invalid team member identity')
  const presence = decodePresence(r.presence)
  const lastSeen = decodePresenceLastSeen(r.presence_last_seen_at, presence)
  const effective = bool(r.effective)
  if (!effective && lastSeen !== null)
    throw new ApiResponseError('Invalid scoped presence timestamp')
  return {
    id: r.id,
    user_id: r.user_id,
    name: string(r.name),
    username: string(r.username),
    active: bool(r.active),
    team_admin: bool(r.team_admin),
    effective,
    workspace_eligible: bool(r.workspace_eligible),
    email_verified: bool(r.email_verified),
    presence,
    presence_last_seen_at: lastSeen,
    roles: list(r.roles, (x) => {
      const role = record(x)
      return {
        id: string(role.id),
        name: string(role.name),
        active: bool(role.active),
      }
    }),
    created_at: nullableString(r.created_at),
    updated_at: nullableString(r.updated_at),
  }
}
export function decodeMember(value: unknown): TeamMember {
  const r = record(value)
  return {
    ...decodeMemberProjection(r),
    console_access: bool(r.console_access),
    can_reset_email: bool(r.can_reset_email),
  }
}
const scopedMemberFields = new Set([
  'team_id',
  'id',
  'user_id',
  'name',
  'username',
  'active',
  'team_admin',
  'effective',
  'roles',
  'created_at',
  'updated_at',
  'workspace_eligible',
  'email_verified',
  'presence',
  'presence_last_seen_at',
])
export function decodeMemberInspector(
  value: unknown,
  teamId: string,
  membershipId: string,
): TeamMemberInspector {
  const r = record(value)
  if (
    !validTeamId(teamId) ||
    !validTeamId(membershipId) ||
    r.team_id !== teamId ||
    r.id !== membershipId ||
    Object.keys(r).some((key) => !scopedMemberFields.has(key))
  )
    throw new ApiResponseError('Invalid scoped member response')
  return { team_id: teamId, ...decodeMemberProjection(r) }
}
export type TeamApiScope = 'console' | 'workspace'
export const teamQueryPrefix = (scope: TeamApiScope) =>
  scope === 'workspace' ? 'team-workspace' : 'team-admin'
const teamPath = (
  id: string,
  scope: TeamApiScope = 'console',
): `/api/v1/${string}` =>
  `/api/v1/${scope === 'workspace' ? 'workspace' : 'teams'}/${accessSegment(id)}`
export function getTeams(query: TeamQuery, signal?: AbortSignal) {
  return accessGet(
    accessPath('/api/v1/teams', query),
    (v): TeamsPage => {
      const r = record(v),
        c = record(r.counts)
      return {
        ...page(v, decodeTeam),
        counts: {
          total: int(c.total),
          active: int(c.active),
          archived: int(c.archived),
        },
      }
    },
    signal,
  )
}

export function getTeam(
  id: string,
  signal?: AbortSignal,
  scope: TeamApiScope = 'console',
) {
  return accessGet(
    teamPath(id, scope),
    (value) => {
      const team = decodeTeamDetail(value)
      if (
        scope === 'workspace' &&
        (team.id !== id ||
          !team.active ||
          !team.capabilities.view ||
          team.capabilities.manage ||
          (team.capabilities.manage_admins &&
            !team.capabilities.manage_members) ||
          team.capabilities.manage_roles ||
          team.capabilities.request_reset_email)
      )
        throw new ApiResponseError('Invalid scoped team response')
      return team
    },
    signal,
  )
}
export function getTeamMemberInspector(
  teamId: string,
  membershipId: string,
  signal?: AbortSignal,
  scope: TeamApiScope = 'console',
) {
  if (!validTeamId(teamId) || !validTeamId(membershipId))
    throw new ApiResponseError('Invalid scoped membership')
  return accessGet(
    `${teamPath(teamId, scope)}/members/${accessSegment(membershipId)}`,
    (value) => decodeMemberInspector(value, teamId, membershipId),
    signal,
  )
}
export function getTeamMembers(
  id: string,
  query: { search: string; status: string; page: number; role_id?: string },
  signal?: AbortSignal,
  scope: TeamApiScope = 'console',
) {
  return accessGet(
    accessPath(`${teamPath(id, scope)}/members`, query),
    (v) => page(v, decodeMember),
    signal,
  )
}
export function createTeam(input: {
  name: string
  description: string
  initial_admin_user_id: string
  icon?: string | null
  access_requests_open?: boolean
}) {
  return accessMutate('/api/v1/teams', 'POST', input, decodeTeamDetail, [201])
}
export function updateTeam(
  id: string,
  input: {
    version: number
    name: string
    description: string
    icon?: string | null
    access_requests_open?: boolean
  },
) {
  return accessMutate(teamPath(id), 'PATCH', input, decodeTeamDetail, [200])
}
export function setTeamState(
  id: string,
  action: 'archive' | 'restore',
  input: { version: number; reason: string },
) {
  return accessMutate(
    `${teamPath(id)}/${action}`,
    'POST',
    input,
    decodeTeamDetail,
    [200],
  )
}
export function assignTeamMember(
  id: string,
  input: {
    version: number
    user_id: string
    recipient_username?: string
    role_ids: string[]
    team_admin?: boolean
  },
  scope: TeamApiScope = 'console',
) {
  if (scope === 'workspace' && !input.recipient_username)
    throw new ApiResponseError('Invalid scoped assignment')
  return accessMutate(
    `${teamPath(id, scope)}/members`,
    'POST',
    input,
    decodeTeamMutation,
    [200, 201],
  )
}
export function updateTeamMember(
  id: string,
  membership: string,
  input: { version: number; role_ids: string[]; team_admin?: boolean },
  scope: TeamApiScope = 'console',
) {
  return accessMutate(
    `${teamPath(id, scope)}/members/${accessSegment(membership)}`,
    'PATCH',
    input,
    decodeTeamMutation,
    [200],
  )
}
export function removeTeamMember(
  id: string,
  membership: string,
  input: { version: number; reason: string },
  scope: TeamApiScope = 'console',
) {
  return accessMutate(
    `${teamPath(id, scope)}/members/${accessSegment(membership)}/remove`,
    'POST',
    input,
    decodeTeamMutation,
    [200],
  )
}

export type TeamEvent = {
  id: string
  action: string
  version: number
  created_at: string | null
  actor_user_id?: string
}
export function decodeCandidate(value: unknown): TeamCandidate {
  const r = record(value)
  return {
    id: string(r.id),
    name: string(r.name),
    username: string(r.username),
    console_access: bool(r.console_access),
    workspace_eligible: bool(r.workspace_eligible),
  }
}
export function decodeTeamRole(value: unknown): TeamRole {
  const r = record(value)
  return {
    id: string(r.id),
    name: string(r.name),
    description: nullableString(r.description),
    active: bool(r.active),
    permissions: list(r.permissions, string),
    members: r.members === null ? null : int(r.members),
    created_at: nullableString(r.created_at),
    updated_at: nullableString(r.updated_at),
    can_assign: bool(r.can_assign),
    can_invite: bool(r.can_invite),
    can_approve: bool(r.can_approve),
    version: int(r.version),
  }
}
export function decodeTeamEvent(value: unknown): TeamEvent {
  const r = record(value)
  return {
    id: string(r.id),
    action: string(r.action),
    version: int(r.version),
    created_at: nullableString(r.created_at),
    ...(typeof r.actor_user_id === 'string'
      ? { actor_user_id: r.actor_user_id }
      : {}),
  }
}
export function getTeamCandidates(
  team: string | null,
  query: { search: string; page: number },
  signal?: AbortSignal,
  scope: TeamApiScope = 'console',
) {
  if (scope === 'workspace' && !team)
    throw new ApiResponseError('Workspace context required')
  return accessGet(
    accessPath(
      team ? `${teamPath(team, scope)}/candidates` : '/api/v1/teams/candidates',
      query,
    ),
    (v) => page(v, decodeCandidate),
    signal,
  )
}
export type DirectoryTeamRole =
  import('@/services/api/generated/teamRoleDirectoryItem').TeamRoleDirectoryItem

export function getAllTeamRoles(
  query: {
    page: number
    search: string
    status: string
    sort?: 'name'
    direction?: 'asc' | 'desc'
  },
  signal?: AbortSignal,
) {
  return accessGet(
    accessPath('/api/v1/teams/roles', query),
    (value) =>
      page(value, (item): DirectoryTeamRole => {
        const r = record(item)
        if (!validTeamId(r.team_id) || !validTeamId(r.id))
          throw new ApiResponseError('Invalid team role identity')
        const version = int(r.version),
          teamVersion = int(r.team_version)
        if (
          !version ||
          !teamVersion ||
          version >= Number.MAX_SAFE_INTEGER ||
          teamVersion >= Number.MAX_SAFE_INTEGER
        )
          throw new ApiResponseError('Invalid team role version')
        const permissions = list(r.permissions, string)
        if (new Set(permissions).size !== permissions.length)
          throw new ApiResponseError('Invalid team role permissions')
        return {
          id: r.id,
          version,
          name: string(r.name),
          description: nullableString(r.description),
          active: bool(r.active),
          permissions,
          members: r.members === null ? null : int(r.members),
          created_at: nullableString(r.created_at),
          updated_at: nullableString(r.updated_at),
          team_id: r.team_id,
          team_name: string(r.team_name),
          ...(Object.hasOwn(r, 'team_icon')
            ? { team_icon: normalizedTeamIcon(r.team_icon) }
            : {}),
          team_active: bool(r.team_active),
          team_version: teamVersion,
          can_manage: bool(r.can_manage),
        }
      }),
    signal,
  )
}
export function getTeamRoles(
  team: string,
  query: {
    page: number
    search: string
    status: string
    sort?: 'name'
    direction?: 'asc' | 'desc'
  },
  signal?: AbortSignal,
) {
  return accessGet(
    accessPath(`${teamPath(team, 'console')}/roles`, query),
    (v): TeamRolesPage => {
      const r = record(v)
      return {
        ...page(v, decodeTeamRole),
        permission_catalog: list(r.permission_catalog, (x) => {
          const p = record(x)
          return {
            key: string(p.key),
            label_en: string(p.label_en),
            label_id: string(p.label_id),
            requires: list(p.requires, string),
            grantable: bool(p.grantable),
          }
        }),
      }
    },
    signal,
  )
}
export function decodeTeamRoleDetail(
  value: unknown,
  team: string,
  roleId: string,
) {
  if (!validTeamId(team) || !validTeamId(roleId))
    throw new ApiResponseError('Invalid team role identity')
  const r = record(value)
  const role = decodeTeamRole(r.role)
  const teamVersion = int(r.team_version)
  if (
    r.team_id !== team ||
    role.id !== roleId ||
    teamVersion < 1 ||
    role.version < 1 ||
    teamVersion > Number.MAX_SAFE_INTEGER - 1 ||
    role.version > Number.MAX_SAFE_INTEGER - 1
  )
    throw new ApiResponseError('Invalid team role response')
  const permission_catalog = list(r.permission_catalog, (x) => {
    const p = record(x)
    return {
      key: string(p.key),
      label_en: string(p.label_en),
      label_id: string(p.label_id),
      requires: list(p.requires, string),
      grantable: bool(p.grantable),
    }
  })
  const keys = new Set(permission_catalog.map((p) => p.key))
  if (
    keys.size !== permission_catalog.length ||
    permission_catalog.some(
      (p) =>
        new Set(p.requires).size !== p.requires.length ||
        p.requires.some((k) => k === p.key || !keys.has(k)),
    ) ||
    new Set(role.permissions).size !== role.permissions.length
  )
    throw new ApiResponseError('Invalid team role catalogue')
  return { team_id: team, team_version: teamVersion, role, permission_catalog }
}
export function getTeamRole(
  team: string,
  roleId: string,
  signal?: AbortSignal,
) {
  if (!validTeamId(team) || !validTeamId(roleId))
    throw new ApiResponseError('Invalid team role identity')
  return accessGet(
    `${teamPath(team)}/roles/${accessSegment(roleId)}`,
    (value) => decodeTeamRoleDetail(value, team, roleId),
    signal,
  )
}
export function getTeamRoleOptions(
  team: string,
  pageNumber: number,
  signal?: AbortSignal,
  scope: TeamApiScope = 'console',
) {
  return accessGet(
    accessPath(`${teamPath(team, scope)}/role-options`, { page: pageNumber }),
    (value) =>
      page(value, (item): TeamRoleOption => {
        const role = record(item)
        return {
          id: string(role.id),
          name: string(role.name),
          can_assign: bool(role.can_assign),
        }
      }),
    signal,
  )
}
export function getTeamHistory(
  team: string,
  kind: 'activity' | 'audit',
  pageNumber: number,
  signal?: AbortSignal,
  scope: TeamApiScope = 'console',
) {
  return accessGet(
    accessPath(`${teamPath(team, scope)}/${kind}`, { page: pageNumber }),
    (v) => page(v, decodeTeamEvent),
    signal,
  )
}

export function saveTeamRole(
  team: string,
  role: string | null,
  input: {
    version: number
    name: string
    description: string
    permissions: string[]
  },
) {
  return accessMutate(
    role
      ? `${teamPath(team)}/roles/${accessSegment(role)}`
      : `${teamPath(team)}/roles`,
    role ? 'PATCH' : 'POST',
    input,
    decodeTeamMutation,
  )
}
export function changeTeamRoleState(
  team: string,
  role: string,
  action: 'archive' | 'restore',
  input: { version: number; reason: string },
) {
  return accessMutate(
    `${teamPath(team)}/roles/${accessSegment(role)}/${action}`,
    'POST',
    input,
    decodeTeamMutation,
  )
}

export async function requestTeamMemberResetEmail(
  teamId: string,
  userId: string,
): Promise<void> {
  const response = await sessionMutation(
    `${teamPath(teamId)}/members/${accessSegment(userId)}/reset-email`,
    'POST',
    undefined,
    [202],
  )
  assertPortalPrefix(response)
}
