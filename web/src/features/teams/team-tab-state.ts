import { validTeamId } from '../access-management/route-state.ts'
import {
  validateTeamDirectoryContext,
  validateTeamMemberSearch,
} from '../access-management/directory-filter-state.ts'
import { validateTeamOfferSearch } from '../access-management/team-offer-filter-state.ts'
import { validateScopedAnalyticsSearch } from '../operations/analytics-route-state.ts'
import { validateScopedLogsSearch } from '../operations/logs-route-state.ts'
const tabs = [
  'overview',
  'details',
  'members',
  'roles',
  'invitations',
  'requests',
  'activity',
  'audit',
  'analytics',
] as const
export type TeamTab = (typeof tabs)[number]
type TeamTabSearch = { tab?: TeamTab; member?: string } & Partial<
  ReturnType<typeof validateTeamMemberSearch>
> &
  Partial<ReturnType<typeof validateTeamDirectoryContext>> &
  Partial<ReturnType<typeof validateScopedAnalyticsSearch>> &
  Partial<ReturnType<typeof validateScopedLogsSearch>> &
  Partial<ReturnType<typeof validateTeamOfferSearch>>
export function validateTeamTabSearch(
  search: Record<string, unknown>,
): TeamTabSearch {
  const tab =
    typeof search.tab === 'string' && tabs.some((tab) => tab === search.tab)
      ? (search.tab as TeamTab)
      : undefined
  if (search.tab !== undefined && !tab) return {}
  const filters = {
    ...validateTeamMemberSearch(search),
    ...validateTeamDirectoryContext(search),
    ...validateScopedAnalyticsSearch(search),
    ...validateScopedLogsSearch(search),
    ...validateTeamOfferSearch(search),
  }
  return {
    ...Object.fromEntries(
      Object.entries(filters).filter(([, value]) => value !== undefined),
    ),
    ...(tab ? { tab } : {}),
    ...(tab === 'members' && validTeamId(search.member)
      ? { member: search.member }
      : {}),
  }
}
export function resolveTeamTab(
  requested: TeamTab | undefined,
  allowed: readonly string[],
) {
  return requested && allowed.includes(requested) ? requested : allowed[0]
}
