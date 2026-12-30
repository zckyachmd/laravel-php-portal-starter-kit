import { validTeamId } from '../access-management/route-state.ts'
const tabs = [
  'overview',
  'members',
  'roles',
  'invitations',
  'requests',
  'activity',
  'audit',
  'analytics',
] as const
export type TeamTab = (typeof tabs)[number]
export function validateTeamTabSearch(search: Record<string, unknown>): {
  tab?: TeamTab
  member?: string
} {
  return typeof search.tab === 'string' &&
    tabs.some((tab) => tab === search.tab)
    ? {
        tab: search.tab as TeamTab,
        ...(search.tab === 'members' && validTeamId(search.member)
          ? { member: search.member }
          : {}),
      }
    : {}
}
export function resolveTeamTab(
  requested: TeamTab | undefined,
  allowed: readonly string[],
) {
  return requested && allowed.includes(requested) ? requested : allowed[0]
}
