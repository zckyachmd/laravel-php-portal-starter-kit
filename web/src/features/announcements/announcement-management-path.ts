/** Frontend route shape only; stable ID and exact scope authorization are checked at the page/API boundary. */
export type AnnouncementManagementMode = 'index' | 'create' | 'edit'
export function announcementManagementRouteKind(
  path: string,
): AnnouncementManagementMode | undefined {
  const match =
    /^(?:\/workspace\/[^/]+)?\/announcements\/manage(?:\/(.+))?$/.exec(path)
  if (!match) return undefined
  const tail = match[1]
  if (!tail) return 'index'
  if (tail === 'create') return 'create'
  if (/^[^/]+\/edit$/.test(tail)) return 'edit'
  return undefined
}
