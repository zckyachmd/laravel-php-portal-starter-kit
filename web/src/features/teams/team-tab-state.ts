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
} {
  return typeof search.tab === 'string' &&
    tabs.some((tab) => tab === search.tab)
    ? { tab: search.tab as TeamTab }
    : {}
}
export function resolveTeamTab(
  requested: TeamTab | undefined,
  allowed: readonly string[],
) {
  return requested && allowed.includes(requested) ? requested : allowed[0]
}
