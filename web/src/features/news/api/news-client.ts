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
    throw new ApiResponseError('Invalid News settings')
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
        throw new ApiResponseError('News settings review changed')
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
