import type { PortalAccountNotification } from './account-notifications.ts'
import { validTeamId } from '../../access-management/route-state.ts'
import { notificationContent } from './notification-content.ts'
export type NotificationAction =
  | 'download'
  | 'security'
  | 'acknowledge'
  | 'announcement'
  | 'chat'
  | 'unavailable'
/** Registered semantic action plus current source authorization; payload never supplies a destination URL. */
export function notificationAction(
  notice: Pick<
    PortalAccountNotification,
    'type' | 'download_available' | 'chat_available' | 'news_available'
  >,
  admitted: boolean,
): NotificationAction {
  if (!admitted) return 'unavailable'
  const action = notificationContent(notice.type, (english) => english).action
  if (action === 'download' && notice.download_available !== true)
    return 'unavailable'
  if (action === 'chat' && notice.chat_available !== true) return 'unavailable'
  if (action === 'announcement' && notice.news_available !== true)
    return 'unavailable'
  return action
}

export type ChatNoticeTarget = {
  scope: string
  conversation: string
  teamId: string | null
  kind?: 'channel' | 'private_group'
}
export type ChatNoticeContext =
  { kind: 'console' } | { kind: 'team'; teamId: string | undefined }
export type ChatNoticeQuickOpen = (target: ChatNoticeTarget) => boolean
export function chatNoticeTarget(
  notice: Pick<
    PortalAccountNotification,
    | 'type'
    | 'chat_available'
    | 'chat_conversation_id'
    | 'chat_team_id'
    | 'chat_space_id'
    | 'chat_space_kind'
  >,
  session:
    | { state: string; chat_access?: { application: boolean; teams: string[] } }
    | undefined,
  context: ChatNoticeContext,
  admitted: boolean,
): ChatNoticeTarget | null {
  const direct =
    validTeamId(notice.chat_conversation_id) &&
    notice.chat_space_id === undefined &&
    notice.chat_space_kind === undefined
  const space =
    validTeamId(notice.chat_space_id) &&
    notice.chat_conversation_id === undefined &&
    (notice.chat_space_kind === 'channel' ||
      notice.chat_space_kind === 'private_group') &&
    validTeamId(notice.chat_team_id)
  const target = direct
    ? notice.chat_conversation_id
    : space
      ? notice.chat_space_id
      : undefined
  if (
    !admitted ||
    notice.type !== 'account.chat_message' ||
    notice.chat_available !== true ||
    !validTeamId(target) ||
    !session ||
    !['authenticated', 'team_workspace'].includes(session.state)
  )
    return null
  if (
    direct &&
    notice.chat_team_id === null &&
    context.kind === 'console' &&
    session.state === 'authenticated' &&
    session.chat_access?.application === true
  )
    return {
      scope: 'app',
      conversation: target,
      teamId: null,
    }
  if (
    validTeamId(notice.chat_team_id) &&
    context.kind === 'team' &&
    context.teamId === notice.chat_team_id &&
    session.chat_access?.teams.includes(notice.chat_team_id)
  )
    return {
      scope: notice.chat_team_id,
      conversation: target,
      teamId: notice.chat_team_id,
      ...(space ? { kind: notice.chat_space_kind } : {}),
    }
  return null
}

/** A fulfilled navigation promise may still be blocked; only the exact admitted destination acknowledges. */
export function notificationRouteOpened(
  expectedPath: string,
  expectedSearch: Record<string, unknown>,
  actual: { pathname: string; search: unknown },
): boolean {
  if (actual.pathname.replace(/\/$/, '') !== expectedPath.replace(/\/$/, ''))
    return false
  const search =
    actual.search !== null && typeof actual.search === 'object'
      ? (actual.search as Record<string, unknown>)
      : {}
  return Object.entries(expectedSearch).every(
    ([key, value]) => search[key] === value,
  )
}
