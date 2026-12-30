import { validTeamId } from '../access-management/route-state.ts'
import type {
  LogFilters,
  LogOptions,
  Outcome,
  Projection,
} from './api/operations-client.ts'
import { dateOffset, dateWindowValid } from './operations-format.ts'

export type LogsSearch = {
  tab?: Projection
  search?: string
  module?: string
  action?: string
  outcome?: Outcome
  scope?: string
  from?: string
  to?: string
  direction?: 'asc' | 'desc'
  page?: number
  per_page?: 20 | 50 | 100
  columns?: string[]
}

export const logOutcomes = [
  'succeeded',
  'failed',
  'queued',
  'cancelled',
] as const
const optionalColumns = {
  activity: ['target', 'module', 'outcome'],
  audit: ['actor', 'target', 'module', 'scope'],
}
const knownColumns = new Set([
  ...optionalColumns.activity,
  ...optionalColumns.audit,
])
function boundedKey(value: unknown) {
  return typeof value === 'string' &&
    value.length <= 100 &&
    /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/.test(value)
    ? value
    : undefined
}
function day(value: unknown) {
  return typeof value === 'string' &&
    dateWindowValid({ from: value, to: value }, 1, value)
    ? value
    : undefined
}
function pageNumber(value: unknown) {
  const n =
    typeof value === 'string' && /^[1-9]\d{0,4}$/.test(value)
      ? Number(value)
      : value
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 10000
    ? n
    : undefined
}
function searchText(value: unknown) {
  const text =
    (typeof value === 'number' && Number.isSafeInteger(value)) ||
    typeof value === 'boolean'
      ? String(value)
      : value
  return typeof text === 'string' && [...text].length <= 100
    ? text || undefined
    : undefined
}
export function validateLogsSearch(input: Record<string, unknown>): LogsSearch {
  const tab =
    input.tab === 'activity' || input.tab === 'audit' ? input.tab : undefined
  const scope =
    input.scope === 'app' ||
    input.scope === 'all' ||
    input.scope === 'team' ||
    validTeamId(input.scope)
      ? input.scope
      : undefined
  const page = pageNumber(input.page)
  const per_page = pageNumber(input.per_page)
  const columns = Array.isArray(input.columns)
    ? input.columns
    : typeof input.columns === 'string'
      ? input.columns.split(',')
      : []
  const hidden = [
    ...new Set(
      columns.filter(
        (c): c is string => typeof c === 'string' && knownColumns.has(c),
      ),
    ),
  ]
  return {
    tab,
    search: searchText(input.search),
    module: boundedKey(input.module),
    action: boundedKey(input.action),
    outcome: logOutcomes.find((o) => o === input.outcome),
    scope,
    from: day(input.from),
    to: day(input.to),
    direction:
      input.direction === 'asc' || input.direction === 'desc'
        ? input.direction
        : undefined,
    page,
    per_page:
      per_page === 20 || per_page === 50 || per_page === 100
        ? per_page
        : undefined,
    columns: hidden.length ? hidden : undefined,
  }
}
export function logDefaults(
  today: string,
  historyDays: number,
  scope: string | undefined,
): LogFilters {
  return {
    search: '',
    direction: 'desc',
    page: 1,
    per_page: 20,
    scope,
    from: dateOffset(today, -Math.min(6, historyDays - 1)),
    to: today,
  }
}
export function logsSearchFromFilters(
  kind: Projection,
  filters: LogFilters,
  hidden: string[],
): LogsSearch {
  return validateLogsSearch({
    tab: kind,
    ...filters,
    action: kind === 'audit' ? filters.action : undefined,
    outcome: kind === 'activity' ? filters.outcome : undefined,
    columns: optionalColumns[kind].filter((id) => hidden.includes(id)),
  })
}
export function resolveLogsSearch(
  search: LogsSearch,
  kind: Projection,
  options: LogOptions,
  today: string,
) {
  const scope = 'all'
  const defaults = logDefaults(today, options.history_days, scope)
  const range =
    search.from &&
    search.to &&
    dateWindowValid(
      { from: search.from, to: search.to },
      options.history_days,
      today,
    )
      ? { from: search.from, to: search.to }
      : { from: defaults.from, to: defaults.to }
  const filters: LogFilters = {
    ...defaults,
    ...range,
    search: search.search ?? '',
    module: options.modules.some((m) => m.key === search.module)
      ? search.module
      : undefined,
    action:
      kind === 'audit' && options.actions.some((a) => a.key === search.action)
        ? search.action
        : undefined,
    outcome: kind === 'activity' ? search.outcome : undefined,
    scope:
      search.scope === 'all' ||
      options.scopes.some((s) => s.id === search.scope)
        ? search.scope
        : scope,
    direction: search.direction ?? defaults.direction,
    page: search.page ?? defaults.page,
    per_page: search.per_page ?? defaults.per_page,
  }
  const columns = optionalColumns[kind].filter((c) =>
    search.columns?.includes(c),
  )
  return {
    filters,
    columns,
    route: logsSearchFromFilters(kind, filters, columns),
    defaults,
  }
}

/** Aggregate counters ignore pagination, ordering and only their own active facet. */
export function logSummaryKey(kind: Projection, filters: LogFilters) {
  return JSON.stringify({
    search: filters.search,
    module: filters.module,
    action: filters.action,
    from: filters.from,
    to: filters.to,
    scope: kind === 'activity' ? filters.scope : undefined,
    outcome: kind === 'audit' ? filters.outcome : undefined,
  })
}
