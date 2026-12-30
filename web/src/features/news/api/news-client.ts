import { ApiResponseError } from '../../../services/api/client.ts'
import {
  accessGet,
  accessPath,
  bool,
  list,
  record,
  string,
} from '../../access-management/api/access-client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { NewsReaderItem, NewsReaderDetail } from '../news-state.ts'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function newsId(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value)
}
function identifier(value: unknown) {
  if (!newsId(value))
    throw new ApiResponseError('Invalid announcement identifier')
  return value
}
function bounded(value: unknown, max: number, min = 0) {
  const result = string(value)
  const size = Array.from(result).length
  if (size < min || size > max)
    throw new ApiResponseError('Invalid announcement text')
  return result
}
function date(value: unknown) {
  const result = string(value)
  if (
    !/^\d{4}-\d{2}-\d{2}T/.test(result) ||
    !Number.isFinite(Date.parse(result))
  )
    throw new ApiResponseError('Invalid announcement timestamp')
  return result
}
export function decodeNewsItem(value: unknown): NewsReaderItem {
  const row = record(value),
    scope = record(row.scope)
  if (scope.kind !== 'global' && scope.kind !== 'team')
    throw new ApiResponseError('Invalid announcement scope')
  return {
    id: identifier(row.id),
    title: bounded(row.title, 120, 1),
    excerpt: bounded(row.excerpt, 240),
    scope:
      scope.kind === 'global'
        ? { kind: 'global' }
        : {
            kind: 'team',
            teamId: identifier(scope.teamId),
            label: bounded(scope.label, 120, 1),
          },
    pinned: bool(row.pinned),
    published_at: date(row.published_at),
    updated_at: date(row.updated_at),
    expires_at: date(row.expires_at),
    actorLabel: row.actorLabel === null ? null : bounded(row.actorLabel, 120),
    canDetail: bool(row.canDetail),
    unread: bool(row.unread),
  }
}
export function decodeNewsList(value: unknown) {
  const rows = list(record(value).data, decodeNewsItem)
  if (rows.length > 50 || new Set(rows.map((r) => r.id)).size !== rows.length)
    throw new ApiResponseError('Invalid announcement list')
  return rows
}
export function decodeNewsDetail(value: unknown): NewsReaderDetail {
  return {
    ...decodeNewsItem(value),
    body_markdown: bounded(record(value).body_markdown, 12000, 1),
  }
}
function path(team?: string): `/api/v1/${string}` {
  return team ? `/api/v1/workspace/${identifier(team)}/news` : '/api/v1/news'
}
export function getNewsList(
  team: string | undefined,
  filters: {
    search?: string
    audience?: 'all' | 'global' | 'team'
    unread?: boolean
  },
  signal?: AbortSignal,
) {
  return accessGet(
    accessPath(path(team), {
      limit: 50,
      search: filters.search,
      audience: filters.audience === 'team' ? 'teams' : filters.audience,
      unread: filters.unread ? 1 : undefined,
    }),
    decodeNewsList,
    signal,
  )
}
export function getNewsDashboard(
  team: string | undefined,
  signal?: AbortSignal,
) {
  return accessGet(`${path(team)}/dashboard`, decodeNewsList, signal)
}
export function getNewsDetail(
  team: string | undefined,
  id: string,
  signal?: AbortSignal,
) {
  return accessGet(`${path(team)}/${identifier(id)}`, decodeNewsDetail, signal)
}
export async function markNewsRead(team: string | undefined, ids: string[]) {
  if (!ids.length || ids.length > 50)
    throw new ApiResponseError('Invalid announcement selection')
  await sessionMutation(
    `${path(team)}/read`,
    'POST',
    { ids: ids.map(identifier) },
    [204],
  )
}

import { accessMutate, int } from '../../access-management/api/access-client.ts'
import {
  validNewsPolicy,
  type NewsPolicy,
  type NewsPolicyCapabilities,
  type NewsDeliveryPolicy,
} from '../news-state.ts'
export type NewsSettingsProjection = {
  policy: NewsPolicy
  capabilities: NewsPolicyCapabilities
  delivery: NewsDeliveryPolicy
  deploymentAvailable: boolean
}
export function decodeNewsSettings(value: unknown): NewsSettingsProjection {
  const raw = record(value),
    capabilities = record(raw.capabilities),
    delivery = record(raw.delivery)
  const policy = {
    version: int(raw.version),
    enabled: bool(raw.enabled),
    default_expiry_days: int(raw.default_expiry_days),
    archive_retention_days: int(raw.archive_retention_days),
    push_enabled: bool(raw.push_enabled),
    email_enabled: bool(raw.email_enabled),
  }
  if (
    !validNewsPolicy(policy) ||
    policy.email_enabled ||
    !['available', 'unavailable'].includes(String(delivery.push)) ||
    delivery.email !== 'off'
  )
    throw new ApiResponseError('Invalid Announcement settings')
  return {
    policy,
    capabilities: {
      canView: bool(capabilities.canView),
      canManage: bool(capabilities.canManage),
      canActivate: bool(capabilities.canActivate),
    },
    delivery: {
      push: delivery.push as 'available' | 'unavailable',
      email: 'off',
    },
    deploymentAvailable: bool(raw.deployment_available),
  }
}
const settingsPath = '/api/v1/settings/modules/news' as const
export function getNewsSettings(signal?: AbortSignal) {
  return accessGet(settingsPath, decodeNewsSettings, signal)
}
const settingsInput = (policy: NewsPolicy) => ({
  version: policy.version,
  default_expiry_days: policy.default_expiry_days,
  archive_retention_days: policy.archive_retention_days,
  push_enabled: policy.push_enabled,
})
export function reviewNewsSettings(policy: NewsPolicy) {
  return accessMutate(
    `${settingsPath}/review`,
    'POST',
    settingsInput(policy),
    (value) => {
      const r = record(value),
        token = string(r.token)
      if (
        token.length !== 64 ||
        r.version !== policy.version ||
        r.default_expiry_days !== policy.default_expiry_days ||
        r.archive_retention_days !== policy.archive_retention_days ||
        r.push_enabled !== policy.push_enabled
      )
        throw new ApiResponseError('Announcement settings review changed')
      return token
    },
    [200],
  )
}
export function commitNewsSettings(policy: NewsPolicy, token: string) {
  return accessMutate(
    `${settingsPath}/commit`,
    'POST',
    { ...settingsInput(policy), review_token: token },
    decodeNewsSettings,
    [200],
  )
}

import type {
  NewsManagementRow,
  NewsDraft,
  NewsStatus,
  NewsReview,
  NewsTeamOption,
} from '../news-state.ts'
function status(value: unknown): NewsStatus {
  if (
    value !== 'draft' &&
    value !== 'published' &&
    value !== 'expired' &&
    value !== 'archived'
  )
    throw new ApiResponseError('Invalid announcement status')
  return value
}
function scopeKind(value: unknown): 'global' | 'teams' {
  if (value !== 'global' && value !== 'teams')
    throw new ApiResponseError('Invalid announcement audience')
  return value
}
function version(value: unknown) {
  const n = int(value)
  if (n < 1 || n >= Number.MAX_SAFE_INTEGER)
    throw new ApiResponseError('Invalid announcement version')
  return n
}
function generation(value: unknown): 0 | 1 {
  if (value !== 0 && value !== 1)
    throw new ApiResponseError('Invalid publish generation')
  return value
}
const nullableDate = (value: unknown) => (value === null ? null : date(value))
function expiry(value: unknown) {
  const n = int(value)
  if (n < 1 || n > 365) throw new ApiResponseError('Invalid expiry')
  return n
}
export function decodeNewsManagementRow(value: unknown): NewsManagementRow {
  const r = record(value),
    c = record(r.capabilities)
  return {
    id: identifier(r.id),
    title: bounded(r.title, 120, 1),
    status: status(r.status),
    scope_kind: scopeKind(r.scope_kind),
    audienceLabel: bounded(r.audienceLabel, 8000),
    updated_at: date(r.updated_at),
    published_at: nullableDate(r.published_at),
    archived_at: nullableDate(r.archived_at),
    expires_at: nullableDate(r.expires_at),
    revision: version(r.revision),
    publish_generation: generation(r.publish_generation),
    expiry_days: expiry(r.expiry_days),
    updatedAfterPublish: bool(r.updatedAfterPublish),
    capabilities: {
      canDetail: bool(c.canDetail),
      canEdit: bool(c.canEdit),
      canPublish: bool(c.canPublish),
      canArchive: bool(c.canArchive),
      canViewDelivery: bool(c.canViewDelivery),
    },
  }
}
export type NewsManagementDetail = NewsManagementRow & { draft: NewsDraft }
export function decodeNewsManagementDetail(
  value: unknown,
): NewsManagementDetail {
  const r = record(value),
    row = decodeNewsManagementRow(r),
    ids = list(r.team_ids, identifier)
  if (
    ids.length > 50 ||
    new Set(ids).size !== ids.length ||
    (row.scope_kind === 'global' ? ids.length !== 0 : ids.length === 0)
  )
    throw new ApiResponseError('Invalid announcement audience')
  return {
    ...row,
    draft: {
      title: row.title,
      scope_kind: row.scope_kind,
      team_ids: row.scope_kind === 'global' ? [] : ids,
      pinned: bool(r.pinned),
      expiry_days: row.expiry_days,
      body_markdown: bounded(r.body_markdown, 12000, 1),
    } as NewsDraft,
  }
}
export function getNewsManagement(
  team: string | undefined,
  filters: { search: string; status: string; audience: string; page: number },
  signal?: AbortSignal,
) {
  return accessGet(
    accessPath(`${path(team)}/manage`, { ...filters, page_size: 20 }),
    (value) => {
      const r = record(value),
        data = list(r.data, decodeNewsManagementRow),
        total = int(r.total),
        page = version(r.page),
        pageSize = int(r.page_size)
      if (
        pageSize !== 20 ||
        data.length > pageSize ||
        data.length > total ||
        new Set(data.map((row) => row.id)).size !== data.length
      )
        throw new ApiResponseError('Invalid management data')
      return {
        data,
        total,
        page,
        pageSize,
        policyVersion: version(r.policy_version),
      }
    },
    signal,
  )
}
export function getNewsManagementDetail(
  team: string | undefined,
  id: string,
  signal?: AbortSignal,
) {
  return accessGet(
    `${path(team)}/manage/${identifier(id)}`,
    decodeNewsManagementDetail,
    signal,
  )
}
export function getNewsOptions(
  team: string | undefined,
  signal?: AbortSignal,
  filter?: { search: string; page: number; selected: readonly string[] },
) {
  return accessGet(
    accessPath(`${path(team)}/manage/options`, {
      search: filter?.search,
      page: filter?.page,
      selected: filter?.selected.map(identifier).join(','),
    }),
    (value) => {
      const r = record(value)
      const decodeTeam = (value: unknown) => {
        const row = record(value)
        return {
          id: identifier(row.id),
          name: bounded(row.name, 120, 1),
          active: bool(row.active),
        } satisfies NewsTeamOption
      }
      const teams = list(r.data, decodeTeam),
        selected = list(r.selected, decodeTeam),
        page = version(r.page)
      if (
        teams.length > 50 ||
        selected.length > 50 ||
        new Set(teams.map((t) => t.id)).size !== teams.length ||
        new Set(selected.map((t) => t.id)).size !== selected.length ||
        selected.some((t) => !filter?.selected.includes(t.id)) ||
        (r.own_team_id ?? undefined) !== team ||
        page !== (filter?.page ?? 1)
      )
        throw new ApiResponseError('Invalid announcement options')
      return {
        teams,
        selected,
        page,
        hasMore: bool(r.has_more),
        teamsEnabled: bool(r.teams_enabled),
        policyVersion: version(r.policy_version),
        defaultExpiry: expiry(r.default_expiry_days),
        canCreate: bool(r.can_create),
        canPublish: bool(r.can_publish),
      }
    },
    signal,
  )
}
function decodeNewsMutation(value: unknown) {
  const r = record(value)
  return {
    id: identifier(r.id),
    revision: version(r.revision),
    status: status(r.status),
    publish_generation: generation(r.publish_generation),
  }
}
export function saveNewsDraft(
  team: string | undefined,
  draft: NewsDraft,
  policyVersion: number,
  existing?: { id: string; revision: number },
) {
  return accessMutate(
    existing
      ? `${path(team)}/manage/${identifier(existing.id)}`
      : `${path(team)}/manage`,
    existing ? 'PATCH' : 'POST',
    {
      ...draft,
      policy_version: policyVersion,
      ...(existing ? { revision: existing.revision } : {}),
    },
    decodeNewsMutation,
    existing ? [200] : [201],
  )
}
export type NewsMutationKind = 'publish' | 'archive'
export type NewsCommitReview = NewsReview & {
  token: string
  policyVersion: number
  action: NewsMutationKind
}
export function reviewNewsMutation(
  team: string | undefined,
  row: Pick<NewsManagementRow, 'id' | 'revision'>,
  policyVersion: number,
  action: NewsMutationKind,
) {
  return accessMutate(
    `${path(team)}/manage/${identifier(row.id)}/${action}/review`,
    'POST',
    { revision: row.revision, policy_version: policyVersion },
    (value) => {
      const r = record(value),
        delivery = record(r.delivery),
        token = string(r.token)
      if (
        r.id !== row.id ||
        r.revision !== row.revision ||
        r.policy_version !== policyVersion ||
        token.length !== 64 ||
        !['available', 'unavailable'].includes(String(delivery.push)) ||
        delivery.email !== 'off'
      )
        throw new ApiResponseError('Announcement review changed')
      return {
        id: row.id,
        revision: row.revision,
        policyVersion,
        action,
        token,
        publish_generation: generation(r.publish_generation),
        title: bounded(r.title, 120, 1),
        audienceLabel: bounded(r.audienceLabel, 8000),
        eligibleAccounts:
          r.eligibleAccounts === null ? null : int(r.eligibleAccounts),
        expiresAt: nullableDate(r.expiresAt),
        delivery: {
          push: delivery.push as 'available' | 'unavailable',
          email: 'off',
        },
      } satisfies NewsCommitReview
    },
    [200],
  )
}
export function commitNewsMutation(
  team: string | undefined,
  review: NewsCommitReview,
) {
  return accessMutate(
    `${path(team)}/manage/${identifier(review.id)}/${review.action}/commit`,
    'POST',
    {
      revision: review.revision,
      policy_version: review.policyVersion,
      review_token: review.token,
    },
    decodeNewsMutation,
    [200],
  )
}

export function getNewsDelivery(
  team: string | undefined,
  id: string,
  signal?: AbortSignal,
) {
  return accessGet(
    `${path(team)}/manage/${identifier(id)}/delivery`,
    (value) => {
      const r = record(value)
      const result = {
        eligible: int(r.eligible),
        inboxCreated: int(r.inboxCreated),
        accepted: int(r.accepted),
        failed: int(r.failed),
        skipped: int(r.skipped),
        unknown: int(r.unknown),
        pending: int(r.pending),
        queued: int(r.queued),
      }
      if (
        result.inboxCreated > result.eligible ||
        result.accepted +
          result.failed +
          result.skipped +
          result.unknown +
          result.pending +
          result.queued !==
          result.eligible
      )
        throw new ApiResponseError('Invalid delivery totals')
      return result
    },
    signal,
  )
}
