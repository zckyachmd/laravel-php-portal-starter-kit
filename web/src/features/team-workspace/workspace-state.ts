import { announcementManagementRouteKind } from '../announcements/announcement-management-path.ts'
import { normalizedTeamIcon } from '../../components/shared/team-icon-state.ts'
import { validTeamId } from '../access-management/route-state.ts'
import { ApiResponseError } from '../../services/api/client.ts'
import {
  accessGet,
  record,
  list,
  string,
  bool,
} from '../access-management/api/access-client.ts'

import type { WorkspaceTeam } from '@/services/api/generated/workspaceTeam'
export type WorkspaceMembership = WorkspaceTeam

function name(value: unknown) {
  const result = string(value)
  if (!result.trim()) throw new ApiResponseError('Invalid workspace name')
  return result
}

function uuid(value: unknown) {
  if (!validTeamId(value))
    throw new ApiResponseError('Invalid workspace identifier')
  return value
}

export function decodeWorkspaceList(value: unknown) {
  const teams = list(record(value).teams, (item): WorkspaceMembership => {
    const v = record(item)
    const roles = list(v.roles, (role) => {
      const r = record(role)
      return { id: uuid(r.id), name: name(r.name) }
    })
    if (new Set(roles.map((r) => r.id)).size !== roles.length)
      throw new ApiResponseError('Duplicate workspace role')
    if (!bool(v.team_admin) && !roles.length)
      throw new ApiResponseError('Ineligible workspace membership')
    return {
      id: uuid(v.id),
      name: name(v.name),
      ...(Object.hasOwn(v, 'icon') ? { icon: normalizedTeamIcon(v.icon) } : {}),
      team_admin: bool(v.team_admin),
      roles,
    }
  })
  if (new Set(teams.map((t) => t.id)).size !== teams.length)
    throw new ApiResponseError('Duplicate workspace')
  return teams
}

export function getWorkspaces(signal?: AbortSignal) {
  return accessGet('/api/v1/workspace', decodeWorkspaceList, signal)
}

// A successful workspace response is the server's marker-gated availability
// proof, even when the current console account has no eligible memberships.
// Pending or failed reads must not expose stale team choices.
export function consoleWorkspaceOptions(result: {
  status: 'pending' | 'error' | 'success'
  data?: readonly WorkspaceMembership[]
}): readonly WorkspaceMembership[] | undefined {
  return result.status === 'success' ? result.data : undefined
}

export const workspaceKey = (id: string) =>
  ['team-workspace', id, 'eligible'] as const
export const isWorkspacePath = (path: string) =>
  /^\/workspace(?:\/[^/]+(?:\/announcements(?:\/manage)?|\/chat)?)?$/.test(
    path,
  ) ||
  (path.startsWith('/workspace/') && !!announcementManagementRouteKind(path))
export function eligibleWorkspace(
  teams: readonly WorkspaceMembership[],
  id: unknown,
) {
  return validTeamId(id) ? teams.find((team) => team.id === id) : undefined
}
