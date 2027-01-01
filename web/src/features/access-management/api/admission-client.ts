import { validUserId } from '../../../lib/user-id.ts'
import {
  accessGet,
  accessMutate,
  accessPath,
  accessSegment,
  int,
  list,
  nullableString,
  record,
  string,
} from './access-client.ts'
import { ApiResponseError } from '../../../services/api/client.ts'
export type AccessRequest = {
  id: string
  user_id: string
  scope: 'app' | 'team'
  team_id: string | null
  team_name: string | null
  state: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'superseded'
  role_id: string | null
  role_name: string | null
  request_reason: string | null
  version: number
  created_at: string
  user_name: string | null
  user_email: string | null
  review_reason: string | null
}
export type AdmissionRole = { id: string; name: string; version: number }
const base = (
  team: string | null,
  kind: 'invitations' | 'access-requests',
  scoped = false,
): `/api/v1/${string}` =>
  team
    ? `/api/v1/${scoped ? 'workspace' : 'teams'}/${accessSegment(team)}/${kind}`
    : `/api/v1/users/${kind}`
export function decodeAccessRequest(value: unknown): AccessRequest {
  const r = record(value),
    state = string(r.state)
  if (
    !validUserId(r.user_id) ||
    (r.scope !== 'app' && r.scope !== 'team') ||
    !['pending', 'approved', 'rejected', 'cancelled', 'superseded'].includes(
      state,
    )
  )
    throw new ApiResponseError('Invalid access request')
  return {
    id: string(r.id),
    user_id: string(r.user_id),
    scope: r.scope,
    team_id: nullableString(r.team_id),
    team_name: nullableString(r.team_name),
    state: state as AccessRequest['state'],
    role_id: nullableString(r.role_id),
    role_name: nullableString(r.role_name),
    request_reason: nullableString(r.request_reason),
    version: int(r.version),
    created_at: string(r.created_at),
    user_name: nullableString(r.user_name),
    user_email: nullableString(r.user_email),
    review_reason: nullableString(r.review_reason),
  }
}
function scopeRequest(
  item: AccessRequest,
  team: string | null,
  scoped: boolean,
) {
  if (scoped && (item.scope !== 'team' || item.team_id !== team))
    throw new ApiResponseError('Invalid scoped access request')
  return item
}
function admissionPage<T>(value: unknown, decode: (value: unknown) => T) {
  const r = record(value),
    items = list(r.data, decode),
    page = int(r.current_page),
    per_page = int(r.per_page),
    total = int(r.total)
  if (
    page < 1 ||
    per_page < 1 ||
    items.length > per_page ||
    items.length > total
  )
    throw new ApiResponseError('Invalid admission pagination')
  return { items, page, per_page, total }
}
export function getAccessRequests(
  team: string | null,
  pageNumber: number,
  signal?: AbortSignal,
  scoped = false,
) {
  if (scoped && !team) throw new ApiResponseError('Workspace context required')
  return accessGet(
    accessPath(base(team, 'access-requests', scoped), { page: pageNumber }),
    (v) =>
      admissionPage(v, (item) =>
        scopeRequest(decodeAccessRequest(item), team, scoped),
      ),
    signal,
  )
}
export type RequestDecision =
  | { version: number; decision: 'reject'; reason: string }
  | {
      version: number
      decision: 'approve'
      role_id: string
      role_version: number
      reason?: string
    }
export function reviewAccessRequest(
  team: string | null,
  id: string,
  input: RequestDecision,
  scoped = false,
) {
  if (scoped && !team) throw new ApiResponseError('Workspace context required')
  return accessMutate(
    `${base(team, 'access-requests', scoped)}/${accessSegment(id)}/review`,
    'POST',
    input,
    (v) => {
      const item = scopeRequest(
        decodeAccessRequest(record(v).request),
        team,
        scoped,
      )
      if (item.id !== id)
        throw new ApiResponseError('Unexpected access request')
      return item
    },
    [200],
  )
}
export function decodeAdmissionRole(value: unknown): AdmissionRole {
  const r = record(value)
  return { id: string(r.id), name: string(r.name), version: int(r.version) }
}

export function getRequestRoles(
  team: string | null,
  request: AccessRequest,
  signal?: AbortSignal,
  scoped = false,
) {
  if (scoped && !team) throw new ApiResponseError('Workspace context required')
  scopeRequest(request, team, scoped)
  return accessGet(
    `${base(team, 'access-requests', scoped)}/${accessSegment(request.id)}/roles`,
    (v) => list(record(v).items, decodeAdmissionRole),
    signal,
  )
}

export function makeRequestDecision(
  version: number,
  decision: 'approve' | 'reject',
  role: AdmissionRole | null,
  reason: string,
): RequestDecision {
  const revision = int(version)
  if (revision === 0) throw new ApiResponseError('Invalid request revision')
  const note = reason.trim()
  if (decision === 'reject') {
    if (!note) throw new ApiResponseError('Reason required')
    return { version: revision, decision, reason: note }
  }
  if (!role || role.version < 1)
    throw new ApiResponseError('Eligible role required')
  return {
    version: revision,
    decision,
    role_id: role.id,
    role_version: role.version,
    ...(note ? { reason: note } : {}),
  }
}
