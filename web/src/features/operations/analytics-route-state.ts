import { validTeamId } from '../access-management/route-state.ts'
import { dateOffset, dateWindowValid } from './operations-format.ts'
import type { AnalyticsFilters, ScopeOption } from './api/operations-client.ts'

// Code-owned Analytics module IDs match the Operations event catalogue.
export const analyticsModuleLabels = {
  users: 'Users',
  teams: 'Teams',
  roles: 'Roles',
  modules: 'Modules',
  settings: 'Settings',
  account: 'Account',
  authentication: 'Authentication',
  logs: 'Logs',
  analytics: 'Analytics',
} as const
type AnalyticsModule = keyof typeof analyticsModuleLabels
function module(value: unknown): AnalyticsModule | undefined {
  return typeof value === 'string' &&
    Object.hasOwn(analyticsModuleLabels, value)
    ? (value as AnalyticsModule)
    : undefined
}
function date(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : undefined
}
export function validateAnalyticsSearch(input: Record<string, unknown>) {
  return {
    from: date(input.from),
    to: date(input.to),
    module: module(input.module),
    scope:
      input.scope === 'app' || input.scope === 'all' || validTeamId(input.scope)
        ? input.scope
        : undefined,
  }
}
export function validateScopedAnalyticsSearch(input: Record<string, unknown>) {
  return {
    analyticsFrom: date(input.analyticsFrom),
    analyticsTo: date(input.analyticsTo),
    analyticsModule: module(input.analyticsModule),
  }
}
export function hasAnalyticsScopeChoice(
  scopes: readonly ScopeOption[],
): boolean {
  return scopes.some((scope) => scope.id !== 'app' && scope.id !== 'all')
}
export function analyticsFiltersFromSearch(
  input: Record<string, unknown>,
  today: string,
  scopes: readonly ScopeOption[],
  teamScoped: boolean,
): AnalyticsFilters {
  const requested = validateAnalyticsSearch(
    teamScoped
      ? {
          from: input.analyticsFrom,
          to: input.analyticsTo,
          module: input.analyticsModule,
        }
      : input,
  )
  const range = { from: requested.from ?? '', to: requested.to ?? '' }
  const validRange = dateWindowValid(range, 90, today)
    ? range
    : { from: dateOffset(today, -6), to: today }
  const defaultScope = hasAnalyticsScopeChoice(scopes) ? 'all' : 'app'
  // A stale explicit scope may no longer be authorized. Never silently broaden it.
  const scope =
    requested.scope === undefined
      ? defaultScope
      : requested.scope === 'all'
        ? defaultScope
        : scopes.some((s) => s.id === requested.scope)
          ? requested.scope
          : 'app'
  return {
    ...validRange,
    module: requested.module,
    scope: teamScoped ? undefined : scope,
  }
}
