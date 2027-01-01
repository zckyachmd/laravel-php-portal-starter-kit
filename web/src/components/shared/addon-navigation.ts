import type { PortalNavGroup, PortalNavItem } from './portal-shell'

type Translation = (en: string, id: string) => string

/** Project only the already-authorized add-ons, without reordering registered navigation. */
export function withCommunicationNavigation(
  groups: readonly PortalNavGroup[],
  items: readonly PortalNavItem[],
  dashboardId: string,
  t: Translation,
): PortalNavGroup[] {
  if (!items.length) return [...groups]
  const existing = groups.find(
    (group) => group.id === 'navigation-group:communication',
  )
  if (existing) {
    const added = new Set(items.map((item) => item.id))
    return groups.map((group) =>
      group === existing
        ? {
            ...group,
            items: [
              ...items,
              ...group.items.filter((item) => !added.has(item.id)),
            ],
          }
        : group,
    )
  }
  const containsDashboard = (entries: readonly PortalNavItem[]): boolean =>
    entries.some(
      (entry) =>
        entry.id === dashboardId ||
        (!!entry.children && containsDashboard(entry.children)),
    )
  const dashboard = groups.findIndex((group) => containsDashboard(group.items))
  const index = dashboard < 0 ? 0 : dashboard + 1
  return [
    ...groups.slice(0, index),
    {
      id: 'navigation-group:communication-addons',
      label: t('Communication', 'Komunikasi'),
      items,
    },
    ...groups.slice(index),
  ]
}

/** Both projections must authorize an exact team before its label is exposed. */
export function eligibleChatWorkspaces<T extends { id: string }>(
  workspaces: readonly T[] | undefined,
  chatTeamIds: readonly string[] | undefined,
): T[] {
  const valid = new Set(chatTeamIds ?? [])
  return (workspaces ?? []).filter((team) => valid.has(team.id))
}
