import { ApiResponseError } from '../../../services/api/client.ts'
import {
  accessGet,
  accessPath,
  bool,
  list,
  record,
  string,
} from '../../access-management/api/access-client.ts'
import type { ExportFormat } from '../../../services/api/export-file.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { AnnouncementScheduleInput } from '../announcement-schedule-state.ts'
import type {
  AnnouncementReaderItem,
  AnnouncementReaderDetail,
} from '../announcement-state.ts'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function isAnnouncementId(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value)
}
function identifier(value: unknown) {
  if (!isAnnouncementId(value))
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
function nullablePin(value: unknown) {
  if (value === null) return null
  const result = date(value)
  if (!/T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(result))
    throw new ApiResponseError('Invalid pin timestamp')
  return result
}
function readerGeneration(value: unknown): 1 {
  if (value !== 1)
    throw new ApiResponseError('Invalid reader publish generation')
  return value
}
export function decodeAnnouncementItem(value: unknown): AnnouncementReaderItem {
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
    ...(Object.hasOwn(row, 'pinned_until')
      ? { pinned_until: nullablePin(row.pinned_until) }
      : {}),
    published_at: date(row.published_at),
    updated_at: date(row.updated_at),
    expires_at: date(row.expires_at),
    actorLabel: row.actorLabel === null ? null : bounded(row.actorLabel, 120),
    ...(Object.hasOwn(row, 'reader_count')
      ? {
          reader_count:
            row.reader_count === null ? null : int(row.reader_count),
        }
      : {}),
    ...(Object.hasOwn(row, 'publish_generation')
      ? { publish_generation: readerGeneration(row.publish_generation) }
      : {}),
    canDetail: bool(row.canDetail),
    unread: bool(row.unread),
  }
}
export function decodeAnnouncementList(value: unknown) {
  const rows = list(record(value).data, decodeAnnouncementItem)
  if (rows.length > 50 || new Set(rows.map((r) => r.id)).size !== rows.length)
    throw new ApiResponseError('Invalid announcement list')
  return rows
}
export function decodeAnnouncementDetail(
  value: unknown,
): AnnouncementReaderDetail {
  return {
    ...decodeAnnouncementItem(value),
    body_markdown: bounded(record(value).body_markdown, 12000, 1),
  }
}
function path(team?: string): `/api/v1/${string}` {
  return team ? `/api/v1/workspace/${identifier(team)}/news` : '/api/v1/news'
}
export function getAnnouncementList(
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
    decodeAnnouncementList,
    signal,
  )
}
export function getAnnouncementDashboard(
  team: string | undefined,
  signal?: AbortSignal,
) {
  return accessGet(`${path(team)}/dashboard`, decodeAnnouncementList, signal)
}
export function getAnnouncementDetail(
  team: string | undefined,
  id: string,
  signal?: AbortSignal,
) {
  return accessGet(
    `${path(team)}/${identifier(id)}`,
    decodeAnnouncementDetail,
    signal,
  )
}
export async function recordAnnouncementReadReceipt(
  team: string | undefined,
  id: string,
  publishGeneration: 1,
  signal?: AbortSignal,
) {
  await sessionMutation(
    `${path(team)}/${identifier(id)}/read-receipt`,
    'POST',
    { publish_generation: readerGeneration(publishGeneration) },
    [204],
    signal,
  )
}
export async function markAnnouncementRead(
  team: string | undefined,
  ids: string[],
) {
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
  validAnnouncementPolicy,
  type AnnouncementPolicy,
  type AnnouncementPolicyCapabilities,
  type AnnouncementDeliveryPolicy,
  type AnnouncementEmailReason,
} from '../announcement-state.ts'
export type AnnouncementSettingsProjection = {
  policy: AnnouncementPolicy
  capabilities: AnnouncementPolicyCapabilities
  delivery: AnnouncementDeliveryPolicy
  deploymentAvailable: boolean
}
export function decodeAnnouncementSettings(
  value: unknown,
): AnnouncementSettingsProjection {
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
    !validAnnouncementPolicy(policy) ||
    !['available', 'unavailable'].includes(String(delivery.push)) ||
    !['available', 'unavailable', 'off'].includes(String(delivery.email))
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
      email: delivery.email as AnnouncementDeliveryPolicy['email'],
    },
    deploymentAvailable: bool(raw.deployment_available),
  }
}
const settingsPath = '/api/v1/settings/modules/news' as const
export function getAnnouncementSettings(signal?: AbortSignal) {
  return accessGet(settingsPath, decodeAnnouncementSettings, signal)
}
const settingsInput = (policy: AnnouncementPolicy) => ({
  version: policy.version,
  default_expiry_days: policy.default_expiry_days,
  archive_retention_days: policy.archive_retention_days,
  push_enabled: policy.push_enabled,
  email_enabled: policy.email_enabled,
})
export function reviewAnnouncementSettings(policy: AnnouncementPolicy) {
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
        r.push_enabled !== policy.push_enabled ||
        (Object.hasOwn(r, 'email_enabled')
          ? r.email_enabled !== policy.email_enabled
          : policy.email_enabled)
      )
        throw new ApiResponseError('Announcement settings review changed')
      return token
    },
    [200],
  )
}
export function commitAnnouncementSettings(
  policy: AnnouncementPolicy,
  token: string,
) {
  return accessMutate(
    `${settingsPath}/commit`,
    'POST',
    { ...settingsInput(policy), review_token: token },
    decodeAnnouncementSettings,
    [200],
  )
}

import type {
  AnnouncementManagementRow,
  AnnouncementDraft,
  AnnouncementStatus,
  AnnouncementReview,
  AnnouncementTeamOption,
} from '../announcement-state.ts'
function status(value: unknown): AnnouncementStatus {
  if (
    value !== 'draft' &&
    value !== 'scheduled' &&
    value !== 'schedule_failed' &&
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
export function decodeAnnouncementManagementRow(
  value: unknown,
): AnnouncementManagementRow {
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
    ...(Object.hasOwn(r, 'scheduled_at')
      ? {
          scheduled_at:
            r.scheduled_at === null
              ? null
              : exactReaderTimestamp(r.scheduled_at),
        }
      : {}),
    ...(Object.hasOwn(r, 'scheduled_timezone')
      ? {
          scheduled_timezone:
            r.scheduled_timezone === null
              ? null
              : exactTimezone(r.scheduled_timezone),
        }
      : {}),
    ...(Object.hasOwn(r, 'schedule_failure')
      ? { schedule_failure: scheduleFailure(r.schedule_failure) }
      : {}),
    ...(Object.hasOwn(r, 'reader_count')
      ? { reader_count: r.reader_count === null ? null : int(r.reader_count) }
      : {}),
    capabilities: {
      canDetail: bool(c.canDetail),
      canEdit: bool(c.canEdit),
      canPublish: bool(c.canPublish),
      canArchive: bool(c.canArchive),
      canViewDelivery: bool(c.canViewDelivery),
      ...(Object.hasOwn(c, 'canSchedule')
        ? { canSchedule: bool(c.canSchedule) }
        : {}),
      ...(Object.hasOwn(c, 'canCancelSchedule')
        ? { canCancelSchedule: bool(c.canCancelSchedule) }
        : {}),
      ...(Object.hasOwn(c, 'canViewReaders')
        ? { canViewReaders: bool(c.canViewReaders) }
        : {}),
      ...(Object.hasOwn(c, 'canExportReaders')
        ? { canExportReaders: bool(c.canExportReaders) }
        : {}),
    },
  }
}
export type AnnouncementManagementDetail = AnnouncementManagementRow & {
  draft: AnnouncementDraft
}
export function decodeAnnouncementManagementDetail(
  value: unknown,
): AnnouncementManagementDetail {
  const r = record(value),
    row = decodeAnnouncementManagementRow(r),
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
      ...(Object.hasOwn(r, 'pinned_until')
        ? { pinned_until: nullablePin(r.pinned_until) }
        : {}),
      ...(Object.hasOwn(r, 'notify_recipients')
        ? { notify_recipients: bool(r.notify_recipients) }
        : {}),
      ...(Object.hasOwn(r, 'notify_email')
        ? { notify_email: bool(r.notify_email) }
        : {}),
      expiry_days: row.expiry_days,
      body_markdown: bounded(r.body_markdown, 12000, 1),
    } as AnnouncementDraft,
  }
}
export function getAnnouncementManagement(
  team: string | undefined,
  filters: { search: string; status: string; audience: string; page: number },
  signal?: AbortSignal,
) {
  return accessGet(
    accessPath(`${path(team)}/manage`, { ...filters, page_size: 20 }),
    (value) => {
      const r = record(value),
        data = list(r.data, decodeAnnouncementManagementRow),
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
export function getAnnouncementManagementDetail(
  team: string | undefined,
  id: string,
  signal?: AbortSignal,
) {
  return accessGet(
    `${path(team)}/manage/${identifier(id)}`,
    decodeAnnouncementManagementDetail,
    signal,
  )
}
export type AnnouncementReaderReceiptRow = {
  name: string
  first_read_at: string
}
export type AnnouncementReaderReceiptPage = {
  data: AnnouncementReaderReceiptRow[]
  page: number
  page_size: number
  total: number
}
function exactReaderTimestamp(value: unknown) {
  const result = date(value)
  if (!/T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(result))
    throw new ApiResponseError('Invalid announcement reader timestamp')
  return result
}
export function decodeAnnouncementReaders(
  value: unknown,
): AnnouncementReaderReceiptPage {
  const row = record(value)
  const page = int(row.page),
    pageSize = int(row.page_size),
    total = int(row.total)
  const data = list(row.data, (value) => {
    const entry = record(value)
    return {
      name: bounded(entry.name, 120),
      first_read_at: exactReaderTimestamp(entry.first_read_at),
    }
  })
  if (
    page < 1 ||
    pageSize < 1 ||
    pageSize > 50 ||
    data.length > pageSize ||
    data.length > total
  )
    throw new ApiResponseError('Invalid announcement readers page')
  return { data, page, page_size: pageSize, total }
}
export function getAnnouncementReaders(
  team: string | undefined,
  id: string,
  page: number,
  pageSize: number,
  signal?: AbortSignal,
) {
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 50
  )
    throw new ApiResponseError('Invalid announcement readers pagination')
  return accessGet(
    accessPath(`${path(team)}/manage/${identifier(id)}/readers`, {
      page,
      page_size: pageSize,
    }),
    (value) => {
      const result = decodeAnnouncementReaders(value)
      if (result.page !== page || result.page_size !== pageSize)
        throw new ApiResponseError('Unexpected announcement readers page')
      return result
    },
    signal,
  )
}
export type AnnouncementReadersExportJob = {
  id: string
  state: 'queued' | 'ready' | 'failed'
  expires_at: string
  format: ExportFormat
}
export function decodeAnnouncementReadersExport(
  value: unknown,
): AnnouncementReadersExportJob {
  const raw = record(value)
  if (
    (raw.state !== 'queued' &&
      raw.state !== 'ready' &&
      raw.state !== 'failed') ||
    (raw.format !== 'csv' && raw.format !== 'xlsx')
  )
    throw new ApiResponseError('Invalid announcement readers export')
  return {
    id: identifier(raw.id),
    state: raw.state,
    expires_at: exactReaderTimestamp(raw.expires_at),
    format: raw.format,
  }
}
function announcementReadersExportPath(
  team: string | undefined,
  announcementId: string,
) {
  return `${path(team)}/manage/${identifier(announcementId)}/readers/exports` as const
}
export function createAnnouncementReadersExport(
  team: string | undefined,
  announcementId: string,
  format: ExportFormat,
) {
  if (format !== 'csv' && format !== 'xlsx')
    throw new ApiResponseError('Invalid announcement readers export format')
  return accessMutate(
    announcementReadersExportPath(team, announcementId),
    'POST',
    { format },
    (value) => {
      const job = decodeAnnouncementReadersExport(value)
      if (job.format !== format)
        throw new ApiResponseError('Unexpected announcement export format')
      return job
    },
    [202],
  )
}
export function getAnnouncementReadersExport(
  team: string | undefined,
  announcementId: string,
  exportId: string,
  format: ExportFormat,
  signal?: AbortSignal,
) {
  return accessGet(
    `${announcementReadersExportPath(team, announcementId)}/${identifier(exportId)}`,
    (value) => {
      const job = decodeAnnouncementReadersExport(value)
      if (job.id !== exportId || job.format !== format)
        throw new ApiResponseError('Unexpected announcement export identity')
      return job
    },
    signal,
  )
}
export function getAnnouncementOptions(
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
        } satisfies AnnouncementTeamOption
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
        canEmail: Object.hasOwn(r, 'can_email') ? bool(r.can_email) : false,
        canPublish: bool(r.can_publish),
        ...(Object.hasOwn(r, 'can_schedule')
          ? { canSchedule: bool(r.can_schedule) }
          : {}),
      }
    },
    signal,
  )
}
function exactTimezone(value: unknown) {
  const timezone = bounded(value, 120, 1)
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(0)
    return timezone
  } catch {
    throw new ApiResponseError('Invalid announcement schedule timezone')
  }
}
function scheduleFailure(value: unknown): 'review_required' | null {
  if (value !== null && value !== 'review_required')
    throw new ApiResponseError('Invalid schedule failure')
  return value
}
export type AnnouncementScheduleAction = 'schedule' | 'cancel-schedule'
export type AnnouncementScheduleReview = {
  action: AnnouncementScheduleAction
  token: string
  id: string
  revision: number
  policyVersion: number
  scheduledAt: string
  timezone: string
  estimatedAccounts: number | null
  notifyRecipients: boolean
  notifyEmail?: boolean
  estimatedEmailAccounts?: number | null
  emailReason?: AnnouncementEmailReason
  expiresAt: string | null
  input?: AnnouncementScheduleInput
}
export function decodeAnnouncementScheduleReview(
  value: unknown,
  action: AnnouncementScheduleAction,
  row: Pick<AnnouncementManagementRow, 'id' | 'revision'>,
  policyVersion: number,
  input?: AnnouncementScheduleInput,
): AnnouncementScheduleReview {
  const r = record(value)
  const token = bounded(r.token, 64, 64)
  const scheduledAt = exactReaderTimestamp(r.scheduled_at)
  const timezone = exactTimezone(r.scheduled_timezone)
  if (
    r.id !== row.id ||
    r.revision !== row.revision ||
    r.policy_version !== policyVersion ||
    (action === 'schedule' &&
      (!input ||
        Date.parse(scheduledAt) !== Date.parse(input.instant) ||
        timezone !== input.timezone)) ||
    (action === 'cancel-schedule' && input)
  )
    throw new ApiResponseError('Announcement schedule review changed')
  return {
    action,
    token,
    id: row.id,
    revision: row.revision,
    policyVersion,
    scheduledAt,
    timezone,
    estimatedAccounts:
      r.estimated_accounts === null ? null : int(r.estimated_accounts),
    notifyRecipients: bool(r.notify_recipients),
    ...(Object.hasOwn(r, 'notify_email')
      ? {
          notifyEmail: bool(r.notify_email),
          estimatedEmailAccounts:
            r.estimated_email_accounts === null
              ? null
              : int(r.estimated_email_accounts),
          emailReason: emailReason(r.email_reason),
        }
      : {}),
    expiresAt:
      r.expires_at === null ? null : exactReaderTimestamp(r.expires_at),
    input,
  }
}
function scheduleBody(
  row: Pick<AnnouncementManagementRow, 'revision'>,
  policyVersion: number,
  input?: AnnouncementScheduleInput,
) {
  return {
    revision: row.revision,
    policy_version: policyVersion,
    ...(input
      ? { scheduled_at: input.scheduled_at, timezone: input.timezone }
      : {}),
  }
}
export function reviewAnnouncementSchedule(
  team: string | undefined,
  row: Pick<AnnouncementManagementRow, 'id' | 'revision'>,
  policyVersion: number,
  action: AnnouncementScheduleAction,
  input?: AnnouncementScheduleInput,
) {
  if ((action === 'schedule') !== !!input)
    throw new ApiResponseError('Invalid announcement schedule input')
  return accessMutate(
    `${path(team)}/manage/${identifier(row.id)}/${action}/review`,
    'POST',
    scheduleBody(row, policyVersion, input),
    (value) =>
      decodeAnnouncementScheduleReview(
        value,
        action,
        row,
        policyVersion,
        input,
      ),
    [200],
  )
}
export function commitAnnouncementSchedule(
  team: string | undefined,
  review: AnnouncementScheduleReview,
) {
  return accessMutate(
    `${path(team)}/manage/${identifier(review.id)}/${review.action}/commit`,
    'POST',
    {
      ...scheduleBody(review, review.policyVersion, review.input),
      review_token: review.token,
    },
    (value) => {
      const row = decodeAnnouncementMutation(value)
      if (
        row.id !== review.id ||
        row.publish_generation !== 0 ||
        row.status !== (review.action === 'schedule' ? 'scheduled' : 'draft') ||
        row.revision <= review.revision
      )
        throw new ApiResponseError('Announcement schedule commit changed')
      return row
    },
    [200],
  )
}
function decodeAnnouncementMutation(value: unknown) {
  const r = record(value)
  return {
    id: identifier(r.id),
    revision: version(r.revision),
    status: status(r.status),
    publish_generation: generation(r.publish_generation),
  }
}
export function saveAnnouncementDraft(
  team: string | undefined,
  draft: AnnouncementDraft,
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
    decodeAnnouncementMutation,
    existing ? [200] : [201],
  )
}
function emailReason(value: unknown): AnnouncementEmailReason {
  if (
    value !== 'off' &&
    value !== 'publisher_off' &&
    value !== 'policy_off' &&
    value !== 'smtp_unavailable' &&
    value !== 'no_opt_in' &&
    value !== 'eligible'
  )
    throw new ApiResponseError('Invalid Announcement email review')
  return value
}
export type AnnouncementMutationKind = 'publish' | 'archive'
export type AnnouncementCommitReview = AnnouncementReview & {
  token: string
  policyVersion: number
  action: AnnouncementMutationKind
}
export function reviewAnnouncementMutation(
  team: string | undefined,
  row: Pick<AnnouncementManagementRow, 'id' | 'revision'>,
  policyVersion: number,
  action: AnnouncementMutationKind,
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
        !['available', 'unavailable', 'off'].includes(String(delivery.email))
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
        pinned: bool(r.pinned),
        pinnedUntil: nullablePin(r.pinnedUntil),
        notifyRecipients: bool(r.notifyRecipients),
        notificationAccounts:
          r.notificationAccounts === null ? null : int(r.notificationAccounts),
        ...(Object.hasOwn(r, 'notifyEmail')
          ? {
              notifyEmail: bool(r.notifyEmail),
              emailAccounts:
                r.emailAccounts === null ? null : int(r.emailAccounts),
              emailReason: emailReason(r.emailReason),
            }
          : {}),
        delivery: {
          push: delivery.push as 'available' | 'unavailable',
          email: delivery.email as AnnouncementDeliveryPolicy['email'],
        },
      } satisfies AnnouncementCommitReview
    },
    [200],
  )
}
export function commitAnnouncementMutation(
  team: string | undefined,
  review: AnnouncementCommitReview,
) {
  return accessMutate(
    `${path(team)}/manage/${identifier(review.id)}/${review.action}/commit`,
    'POST',
    {
      revision: review.revision,
      policy_version: review.policyVersion,
      review_token: review.token,
    },
    decodeAnnouncementMutation,
    [200],
  )
}

export function getAnnouncementDelivery(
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
