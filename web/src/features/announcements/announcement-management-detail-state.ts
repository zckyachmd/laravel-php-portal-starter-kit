import type { AnnouncementManagementDetail } from './api/announcement-client.ts'
import type {
  AnnouncementContext,
  AnnouncementManagementRow,
} from './announcement-state.ts'

/** Do not render a detail outside the current authoritative management row and scope. */
export function authorizedManagementDetail(
  row: AnnouncementManagementRow | undefined,
  detail: AnnouncementManagementDetail | undefined,
  context: AnnouncementContext,
): AnnouncementManagementDetail | undefined {
  if (
    !row?.capabilities.canDetail ||
    !detail?.capabilities.canDetail ||
    row.id !== detail.id ||
    row.scope_kind !== detail.scope_kind ||
    detail.scope_kind !== detail.draft.scope_kind
  )
    return undefined
  if (context.kind === 'team') {
    if (
      detail.scope_kind !== 'teams' ||
      detail.draft.team_ids.length !== 1 ||
      detail.draft.team_ids[0] !== context.teamId
    )
      return undefined
  } else if (!context.teamsEnabled && detail.scope_kind !== 'global')
    return undefined
  return detail
}
