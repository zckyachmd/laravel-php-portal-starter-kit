import type { ExportFormat } from '../../../services/api/export-file.ts'
import { ApiResponseError } from '../../../services/api/client.ts'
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
  validTeamId,
  validUserId,
} from '../../access-management/route-state.ts'

import type { LogTargetType } from '../log-advanced-fields.ts'
import type { OperationsLogRecord } from '../../../services/api/generated/operationsLogRecord.ts'
import type { OperationsLogPage } from '../../../services/api/generated/operationsLogPage.ts'
import type { OperationsLogOptions } from '../../../services/api/generated/operationsLogOptions.ts'
import type { OperationsLogSummary } from '../../../services/api/generated/operationsLogSummary.ts'
import type { OperationsEntityDestination } from '../../../services/api/generated/operationsEntityDestination.ts'
import type { OperationsLogDetail } from '../../../services/api/generated/operationsLogDetail.ts'
import type { OperationsAnalytics } from '../../../services/api/generated/operationsAnalytics.ts'
import type { OperationsScopeDescriptor } from '../../../services/api/generated/operationsScopeDescriptor.ts'
import type { OperationsExportStatus } from '../../../services/api/generated/operationsExportStatus.ts'
import type { OperationsExportInput } from '../../../services/api/generated/operationsExportInput.ts'
import type { OperationsExportInputColumnsItem } from '../../../services/api/generated/operationsExportInputColumnsItem.ts'

export type Projection = 'activity' | 'audit'
export type OperationsScope = {
  teamId: string
  teamName: string
  context: 'console' | 'workspace'
} | null
export type Outcome = NonNullable<OperationsLogRecord['outcome']>
export type Option = OperationsLogPage['filters']['modules'][number]
export type ScopeOption = OperationsScopeDescriptor['scopes'][number]
export type ExportColumn = OperationsExportInputColumnsItem
export type LogFilters = {
  search: string
  module?: string
  action?: string
  actor_kind?: 'account' | 'system'
  target_type?: LogTargetType
  event_ref?: string
  changed_key?: string
  outcome?: Outcome
  scope?: string
  from: string
  to: string
  direction: 'asc' | 'desc'
  page: number
  per_page: 20 | 50 | 100
}
export type AnalyticsFilters = Pick<
  LogFilters,
  'module' | 'scope' | 'from' | 'to'
>
export type LogRow = OperationsLogRecord
export type LogPage = OperationsLogPage
export type LogOptions = OperationsLogOptions
export type LogSummary = OperationsLogSummary
export type LogDetail = OperationsLogDetail
export type EntityDestination = OperationsEntityDestination
export type Analytics = OperationsAnalytics
function invalid(): never {
  throw new ApiResponseError('Invalid operations response')
}
const enumValue = <T extends string>(
  value: unknown,
  allowed: readonly T[],
): T =>
  typeof value === 'string' && allowed.includes(value as T)
    ? (value as T)
    : invalid()
const timestamp = (value: unknown) => {
  const v = string(value)
  return Number.isFinite(Date.parse(v)) ? v : invalid()
}
const nullableTime = (value: unknown) =>
  value === null ? null : timestamp(value)
const date = (value: unknown) =>
  /^\d{4}-\d{2}-\d{2}$/.test(string(value)) ? string(value) : invalid()
const count = (value: unknown) => (value === null ? null : int(value))
const metric = (value: unknown, maximum = Number.MAX_SAFE_INTEGER) => {
  if (value === null) return null
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= maximum
    ? value
    : invalid()
}
function option(value: unknown): Option {
  const v = record(value)
  return { key: string(v.key), label: string(v.label) }
}
function scopeOption(value: unknown, allowTeam = false): ScopeOption {
  const v = record(value)
  const id = string(v.id)
  if (
    id !== 'app' &&
    id !== 'all' &&
    !(allowTeam && id === 'team') &&
    !validTeamId(id)
  )
    invalid()
  return { id, label: string(v.label) }
}
function assertScope(row: LogRow, scope: OperationsScope, selected?: string) {
  if (scope && (row.scope.kind !== 'team' || row.scope.id !== scope.teamId))
    invalid()
  if (
    !scope &&
    selected &&
    selected !== 'all' &&
    (selected === 'app'
      ? row.scope.kind !== 'app'
      : selected === 'team'
        ? row.scope.kind !== 'team'
        : row.scope.id !== selected)
  )
    invalid()
}
export function decodeLogRow(value: unknown): LogRow {
  const v = record(value),
    actor = record(v.actor),
    target = record(v.target),
    scope = record(v.scope)
  const kind = enumValue(scope.kind, ['app', 'team'] as const)
  const id = nullableString(scope.id)
  if ((kind === 'app' && id !== null) || (kind === 'team' && !validTeamId(id)))
    invalid()
  return {
    id: string(v.id),
    can_detail: bool(v.can_detail),
    time: timestamp(v.time),
    module: string(v.module),
    action: string(v.action),
    action_label: string(v.action_label),
    target: { type: string(target.type), label: string(target.label) },
    actor: {
      kind: enumValue(actor.kind, ['account', 'system'] as const),
      label: string(actor.label),
    },
    scope: { kind, id, label: string(scope.label) },
    outcome:
      v.outcome === null
        ? null
        : enumValue(v.outcome, [
            'succeeded',
            'failed',
            'queued',
            'cancelled',
          ] as const),
  }
}
function decodeLogSummary(
  value: unknown,
  kind: Projection,
  scope: OperationsScope,
): LogSummary | null {
  if (scope) return value === null ? null : invalid()
  const v = record(value)
  const total = int(v.total)
  if (kind === 'activity') {
    if (v.scopes !== null) invalid()
    const o = record(v.outcomes)
    const outcomes = {
      succeeded: int(o.succeeded),
      failed: int(o.failed),
      queued: int(o.queued),
      cancelled: int(o.cancelled),
    }
    if (Object.values(outcomes).reduce((sum, n) => sum + n, 0) !== total)
      invalid()
    return { total, outcomes, scopes: null }
  }
  if (v.outcomes !== null) invalid()
  const s = record(v.scopes)
  const scopes = { app: int(s.app), team: int(s.team) }
  if (scopes.app + scopes.team !== total) invalid()
  return { total, outcomes: null, scopes }
}

export function decodeLogs(
  value: unknown,
  scope: OperationsScope = null,
  selected?: string,
  kind: Projection = 'audit',
): LogPage {
  const v = record(value),
    f = record(v.filters)
  const data = list(v.data, decodeLogRow),
    current_page = int(v.current_page),
    last_page = int(v.last_page),
    per_page = int(v.per_page),
    total = int(v.total)
  if (
    current_page < 1 ||
    last_page < 1 ||
    current_page > last_page ||
    ![20, 50, 100].includes(per_page) ||
    data.length > per_page ||
    data.length > total ||
    new Set(data.map((row) => row.id)).size !== data.length
  )
    invalid()
  if (selected === 'team' && (scope || kind !== 'audit')) invalid()
  data.forEach((row) => {
    assertScope(row, scope, selected)
    if ((kind === 'audit') !== (row.outcome === null)) invalid()
  })
  const scopes = list(f.scopes, (o) =>
    scopeOption(o, !scope && kind === 'audit'),
  )
  if (scope && scopes.some((o) => o.id !== scope.teamId)) invalid()
  const summary = decodeLogSummary(v.summary, kind, scope)
  if (summary?.scopes?.team && !scopes.some((o) => o.id === 'team')) invalid()
  return {
    data,
    current_page,
    last_page,
    per_page,
    total,
    can_export: bool(v.can_export),
    summary,
    filters: {
      modules: list(f.modules, option),
      actions: list(f.actions, option),
      outcomes: list(f.outcomes, option),
      scopes,
    },
  }
}
export function decodeEntityDestination(
  value: unknown,
  scope: OperationsScope,
  eventScope: LogRow['scope'],
): EntityDestination | null {
  if (value === null) return null
  const v = record(value)
  if (v.kind === 'user') {
    if (
      scope?.context === 'workspace' ||
      !validUserId(v.user_id) ||
      Object.keys(v).length !== 2
    )
      invalid()
    return { kind: 'user', user_id: v.user_id }
  }
  if (v.kind === 'team') {
    if (
      !validTeamId(v.team_id) ||
      Object.keys(v).length !== 3 ||
      (v.context !== 'app' && v.context !== 'workspace') ||
      (scope &&
        (v.context !== (scope.context === 'console' ? 'app' : 'workspace') ||
          scope.teamId !== v.team_id)) ||
      (!scope && v.context !== 'app') ||
      eventScope.kind !== 'team' ||
      eventScope.id !== v.team_id
    )
      invalid()
    return { kind: 'team', team_id: v.team_id, context: v.context }
  }
  if (v.kind === 'team_member') {
    if (
      !validTeamId(v.team_id) ||
      !validTeamId(v.membership_id) ||
      Object.keys(v).length !== 4 ||
      (v.context !== 'app' && v.context !== 'workspace') ||
      (scope &&
        (scope.teamId !== v.team_id ||
          v.context !== (scope.context === 'console' ? 'app' : 'workspace'))) ||
      (!scope && v.context !== 'app') ||
      eventScope.kind !== 'team' ||
      eventScope.id !== v.team_id
    )
      invalid()
    return {
      kind: 'team_member',
      team_id: v.team_id,
      membership_id: v.membership_id,
      context: v.context,
    }
  }
  return invalid()
}

export function decodeLogDetail(
  value: unknown,
  kind: Projection,
  scope: OperationsScope,
  expected: string,
  selected?: string,
): LogDetail {
  const v = record(value),
    row = decodeLogRow(v)
  if (row.id !== expected || !row.can_detail) invalid()
  assertScope(row, scope, selected)
  const available = bool(v.details_available)
  // Activity may not surface audit fields even if a malformed response includes them.
  const changes =
    kind === 'audit' && available
      ? list(v.changes, (x) => {
          const c = record(x)
          return {
            field: string(c.field),
            before: nullableString(c.before),
            after: nullableString(c.after),
          }
        })
      : []
  let references: LogDetail['references'] = null
  if (kind === 'audit' && v.references !== null) {
    const r = record(v.references)
    references = { event_id: string(r.event_id), version: count(r.version) }
    if (references.event_id !== row.id) invalid()
  }
  const actorDestination = decodeEntityDestination(
    v.actor_destination,
    scope,
    row.scope,
  )
  if (actorDestination?.kind === 'team') invalid()
  return {
    ...row,
    changes,
    references,
    details_available: available && kind === 'audit',
    actor_destination: actorDestination,
    target_destination: decodeEntityDestination(
      v.target_destination,
      scope,
      row.scope,
    ),
  }
}
export function decodeAnalytics(
  value: unknown,
  scope: OperationsScope = null,
): Analytics {
  const v = record(value),
    s = record(v.summary),
    f = record(v.filters)
  const collection_status = enumValue(v.collection_status, [
    'disabled',
    'collecting',
    'no_samples',
    'unavailable',
  ] as const)
  const summary = {
    actions: count(s.actions),
    active_accounts: count(s.active_accounts),
    p95_ms: metric(s.p95_ms),
    error_rate: metric(s.error_rate, 100),
    eligible_requests: count(s.eligible_requests),
  }
  // Suppressed cohorts must never become a displayable small count.
  if (summary.active_accounts !== null && summary.active_accounts < 5) invalid()
  const trend = list(v.trend, (x) => {
    const p = record(x)
    return {
      date: date(p.date),
      actions: int(p.actions),
      eligible_requests: int(p.eligible_requests),
    }
  })
  const modules = list(v.modules, (x) => {
    const p = record(x)
    return {
      ...option(p),
      actions: count(p.actions),
      share: metric(p.share, 100),
      p95_ms: metric(p.p95_ms),
      error_rate: metric(p.error_rate, 100),
      eligible_requests: count(p.eligible_requests),
    }
  })
  const health = list(v.health, (x) => {
    const p = record(x)
    return {
      service: string(p.service),
      status: enumValue(p.status, [
        'available',
        'healthy',
        'degraded',
        'not_configured',
        'unavailable',
      ] as const),
      checked_at: nullableTime(p.checked_at),
    }
  })
  const scopes = list(f.scopes, (o) => scopeOption(o))
  if (scope && (health.length || scopes.some((o) => o.id !== scope.teamId)))
    invalid()
  const operating = collection_status === 'collecting'
  return {
    collection_status,
    from: date(v.from),
    to: date(v.to),
    timezone: string(v.timezone),
    updated_at: nullableTime(v.updated_at),
    summary: operating
      ? summary
      : {
          actions: null,
          active_accounts: null,
          p95_ms: null,
          error_rate: null,
          eligible_requests: null,
        },
    trend: operating ? trend : [],
    modules: operating ? modules : [],
    health,
    filters: { modules: list(f.modules, option), scopes },
    operation_breakdown: operating
      ? list(v.operation_breakdown, (x) => {
          const p = record(x)
          return {
            ...option(p),
            actions: int(p.actions),
            share: metric(p.share, 100),
          }
        })
      : [],
    request_categories: operating
      ? list(v.request_categories, (x) => {
          const p = record(x)
          return {
            ...option(p),
            p95_ms: metric(p.p95_ms),
            error_rate: metric(p.error_rate, 100),
            eligible_requests: int(p.eligible_requests),
          }
        })
      : [],
  }
}
function base(scope: OperationsScope): `/api/v1/${string}` {
  if (scope && !validTeamId(scope.teamId)) invalid()
  return scope
    ? `/api/v1/${scope.context === 'console' ? 'teams' : 'workspace'}/${accessSegment(scope.teamId)}/operations`
    : '/api/v1/operations'
}
function logPath(
  scope: OperationsScope,
  kind: Projection,
): `/api/v1/${string}` {
  return `${base(scope)}/logs/${kind}`
}
export const operationsKey = (accountId: string, scope: OperationsScope) =>
  [
    'operations',
    accountId,
    scope ? scope.context + ':' + scope.teamId : 'console',
  ] as const
export function getLogs(
  scope: OperationsScope,
  kind: Projection,
  filters: LogFilters,
  signal?: AbortSignal,
) {
  return accessGet(
    accessPath(logPath(scope, kind), {
      ...filters,
      scope: scope ? undefined : filters.scope,
      action: filters.action,
      changed_key: kind === 'audit' ? filters.changed_key : undefined,
      outcome: kind === 'activity' ? filters.outcome : undefined,
    }),
    (v) => decodeLogs(v, scope, filters.scope, kind),
    signal,
  )
}
export function getLogDetail(
  scope: OperationsScope,
  kind: Projection,
  row: Pick<LogRow, 'id' | 'scope'>,
  signal?: AbortSignal,
) {
  return accessGet(
    `${logPath(scope, kind)}/event/${accessSegment(row.id)}`,
    (v) => decodeLogDetail(v, kind, scope, row.id, row.scope.id ?? 'app'),
    signal,
  )
}
export function getAnalytics(
  scope: OperationsScope,
  filters: AnalyticsFilters,
  signal?: AbortSignal,
) {
  return accessGet(
    accessPath(`${base(scope)}/analytics`, {
      ...filters,
      scope: scope ? undefined : filters.scope,
    }),
    (v) => decodeAnalytics(v, scope),
    signal,
  )
}
export type ExportJob = OperationsExportStatus
function decodeExport(v: unknown): ExportJob {
  const j = record(v)
  return {
    id: string(j.id),
    state: enumValue(j.state, ['queued', 'ready', 'failed'] as const),
    expires_at: timestamp(j.expires_at),
    format:
      j.format === undefined
        ? 'csv'
        : enumValue(j.format, ['csv', 'xlsx'] as const),
  }
}
function logExportPath(scope: OperationsScope, kind: Projection) {
  // Console Team tabs use the already-authorized global export surface,
  // not workspace membership or an unscoped export request.
  if (scope?.context === 'console') {
    if (!validTeamId(scope.teamId)) invalid()
    return `${logPath(null, kind)}/export` as const
  }
  return `${logPath(scope, kind)}/export` as const
}
export function logExportRequest(
  scope: OperationsScope,
  kind: Projection,
  filters: LogFilters,
  columns: ExportColumn[],
  format: ExportFormat = 'csv',
) {
  if (filters.changed_key) invalid()
  const selected = {
    search: filters.search,
    module: filters.module,
    action: filters.action,
    ...(filters.actor_kind ? { actor_kind: filters.actor_kind } : {}),
    ...(filters.target_type ? { target_type: filters.target_type } : {}),
    ...(filters.event_ref ? { event_ref: filters.event_ref } : {}),
    outcome: kind === 'activity' ? filters.outcome : undefined,
    scope:
      scope?.context === 'console'
        ? scope.teamId
        : scope
          ? undefined
          : filters.scope,
    from: filters.from,
    to: filters.to,
    direction: filters.direction,
  }
  const body: OperationsExportInput & { format?: ExportFormat } = {
    filters: selected,
    columns,
    ...(format === 'xlsx' ? { format } : {}),
  }
  return { path: logExportPath(scope, kind), body }
}
export function createLogExport(
  scope: OperationsScope,
  kind: Projection,
  filters: LogFilters,
  columns: ExportColumn[],
  format: ExportFormat = 'csv',
) {
  const { path, body } = logExportRequest(scope, kind, filters, columns, format)
  return accessMutate(
    path,
    'POST',
    { ...body },
    (value) => {
      const job = decodeExport(value)
      return job.format === format ? job : invalid()
    },
    [202],
  )
}
export function getLogExport(
  scope: OperationsScope,
  kind: Projection,
  id: string,
  signal?: AbortSignal,
  format?: ExportFormat,
) {
  return accessGet(
    `${logExportPath(scope, kind)}/${accessSegment(id)}`,
    (v) => {
      const job = decodeExport(v)
      return job.id === id && (format === undefined || job.format === format)
        ? job
        : invalid()
    },
    signal,
  )
}
export function logExportDownload(
  scope: OperationsScope,
  kind: Projection,
  id: string,
) {
  return `${logExportPath(scope, kind)}/${accessSegment(id)}/download`
}
export type OperationsAccess = OperationsScopeDescriptor
function decodeLogOptions(
  value: unknown,
  permitted: boolean,
  kind: Projection,
  scope: OperationsScope,
): LogOptions | null {
  if (!permitted) return value === null ? null : invalid()
  const v = record(value)
  const history_days = int(v.history_days)
  if (history_days < 1 || history_days > (kind === 'audit' ? 365 : 90))
    invalid()
  const modules = list(v.modules, option),
    actions = list(v.actions, option)
  const scopes = list(v.scopes, (o) =>
    scopeOption(o, !scope && kind === 'audit'),
  )
  if (
    new Set(modules.map((o) => o.key)).size !== modules.length ||
    new Set(actions.map((o) => o.key)).size !== actions.length ||
    new Set(scopes.map((o) => o.id)).size !== scopes.length ||
    scopes.some((o) => o.id === 'all') ||
    (scope
      ? scopes.length !== 1 || scopes[0]?.id !== scope.teamId
      : !scopes.some((o) => o.id === 'app'))
  )
    invalid()
  return { history_days, modules, actions, scopes }
}

export function decodeOperationsAccess(
  value: unknown,
  scope: OperationsScope,
): OperationsAccess {
  const v = record(value),
    scopes = list(v.scopes, (o) => scopeOption(o))
  if (scope && scopes.some((o) => o.id !== scope.teamId)) invalid()
  const can_activity = bool(v.can_activity),
    can_audit = bool(v.can_audit)
  const options = record(v.log_options)
  return {
    scopes,
    can_activity,
    can_audit,
    can_activity_detail: can_activity && bool(v.can_activity_detail),
    can_audit_detail: can_audit && bool(v.can_audit_detail),
    can_analytics: bool(v.can_analytics),
    can_activity_export: can_activity && bool(v.can_activity_export),
    can_audit_export: can_audit && bool(v.can_audit_export),
    log_options: {
      activity: decodeLogOptions(
        options.activity,
        can_activity,
        'activity',
        scope,
      ),
      audit: decodeLogOptions(options.audit, can_audit, 'audit', scope),
    },
  }
}
export function getOperationsAccess(
  scope: OperationsScope,
  signal?: AbortSignal,
) {
  return accessGet(
    `${base(scope)}/logs/scopes`,
    (v) => decodeOperationsAccess(v, scope),
    signal,
  )
}
