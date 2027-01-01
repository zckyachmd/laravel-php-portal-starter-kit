import { ApiResponseError } from '../../../services/api/client.ts'
import {
  accessGet,
  accessSegment,
  bool,
  int,
  record,
  string,
} from '../../access-management/api/access-client.ts'
import { validTeamId } from '../../access-management/route-state.ts'
import type { DashboardSummary } from '../../../services/api/generated/dashboardSummary.ts'
import type { WorkspaceDashboardSummary } from '../../../services/api/generated/workspaceDashboardSummary.ts'

function exact(value: unknown, keys: readonly string[]) {
  const r = record(value)
  if (Object.keys(r).length !== keys.length || keys.some((key) => !(key in r)))
    throw new ApiResponseError('Invalid dashboard projection')
  return r
}
function nullableCount(value: unknown) {
  return value === null ? null : int(value)
}
function counts(value: unknown) {
  const r = exact(value, ['total', 'active'])
  const total = int(r.total),
    active = int(r.active)
  if (active > total) throw new ApiResponseError('Invalid dashboard counts')
  return { total, active }
}
export function decodeDashboardSummary(value: unknown): DashboardSummary {
  const r = exact(value, [
    'accounts',
    'teams',
    'pending_invitations',
    'can_review_requests',
  ])
  const accounts =
    r.accounts === null
      ? null
      : (() => {
          const raw = exact(r.accounts, ['total', 'active', 'online'])
          const base = counts({ total: raw.total, active: raw.active })
          const online = nullableCount(raw.online)
          if (online !== null && online > base.active)
            throw new ApiResponseError('Invalid dashboard presence')
          return { ...base, online }
        })()
  const pending_invitations = nullableCount(r.pending_invitations)
  const can_review_requests = bool(r.can_review_requests)
  if (!accounts && (pending_invitations !== null || can_review_requests))
    throw new ApiResponseError('Invalid dashboard account authority')
  return {
    accounts,
    teams: r.teams === null ? null : counts(r.teams),
    pending_invitations,
    can_review_requests,
  }
}
export function decodeWorkspaceDashboardSummary(
  value: unknown,
  teamId: string,
): WorkspaceDashboardSummary {
  const r = exact(value, ['team_id', 'members', 'online'])
  const actual = string(r.team_id),
    members = int(r.members),
    online = nullableCount(r.online)
  if (
    !validTeamId(teamId) ||
    actual !== teamId ||
    (online !== null && online > members)
  )
    throw new ApiResponseError('Invalid scoped dashboard projection')
  return { team_id: actual, members, online }
}
export function getDashboardSummary(signal?: AbortSignal) {
  return accessGet('/api/v1/dashboard/summary', decodeDashboardSummary, signal)
}
export function getWorkspaceDashboardSummary(
  teamId: string,
  signal?: AbortSignal,
) {
  if (!validTeamId(teamId)) throw new ApiResponseError('Invalid dashboard team')
  return accessGet(
    `/api/v1/workspace/${accessSegment(teamId)}/dashboard/summary`,
    (v) => decodeWorkspaceDashboardSummary(v, teamId),
    signal,
  )
}
export const dashboardSummaryKey = (id: string, identity: string) =>
  ['dashboard', id, 'console', 'summary', identity] as const
export const workspaceDashboardSummaryKey = (
  id: string,
  teamId: string,
  identity: string,
) => ['team-workspace', id, teamId, 'dashboard-summary', identity] as const
