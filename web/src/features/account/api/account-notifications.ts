import {
  exportAccept,
  readExportFile,
  downloadExportFile,
  type ExportFile,
} from '../../../services/api/export-file.ts'
import {
  ApiResponseError,
  ApiHttpError,
  ApiTransportError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { AccountNotification } from '@/services/api/generated/accountNotification'
import type { AccountNotificationPage } from '@/services/api/generated/accountNotificationPage'

const types = [
  'account.authenticator_activated',
  'account.recovery_codes_replaced',
  'account.password_changed',
  'account.authenticator_reset_by_admin',
  'account.passkeys_removed_by_admin',
  'account.push_test',
  'account.export_ready',
  'account.news_published',
  'account.chat_message',
] as const
export const exportNoticeFeatures = [
  'logs.activity',
  'logs.audit',
  'teams.activity',
  'teams.audit',
  'announcements.readers',
] as const
export type ExportNoticeFeature = (typeof exportNoticeFeatures)[number]

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function id(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value)
}
function date(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T/.test(value) &&
    Number.isFinite(Date.parse(value))
  )
}
function utcExpiry(value: unknown): value is string {
  return date(value) && /Z$/.test(value)
}
export type PortalAccountNotification = Omit<AccountNotification, 'type'> & {
  type:
    | AccountNotification['type']
    | 'account.news_published'
    | 'account.chat_message'
  download_available?: boolean
  download_expires_at?: string
  export_feature?: ExportNoticeFeature
  export_format?: 'csv' | 'xlsx'
  news_available?: boolean
  news_announcement_id?: string
  news_team_id?: string | null
  news_title?: string
  news_scope_kind?: 'global' | 'teams'
  news_expires_at?: string
  chat_available?: boolean
  chat_conversation_id?: string
  chat_space_id?: string
  chat_space_kind?: 'channel' | 'private_group'
  chat_team_id?: string | null
}
export type PortalAccountNotificationPage = Omit<
  AccountNotificationPage,
  'items'
> & { items: PortalAccountNotification[] }
export function decodeAccountNotifications(
  value: unknown,
): PortalAccountNotificationPage {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ApiResponseError('Invalid notifications')
  const data = value as Record<string, unknown>
  if (
    !Array.isArray(data.items) ||
    data.items.length > 20 ||
    typeof data.unread_count !== 'number' ||
    !Number.isSafeInteger(data.unread_count) ||
    data.unread_count < 0 ||
    !(data.next_cursor === null || id(data.next_cursor))
  )
    throw new ApiResponseError('Invalid notification page')
  const items: PortalAccountNotification[] = data.items.map((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new ApiResponseError('Invalid notification')
    const item = value as Record<string, unknown>
    const type = types.find((type) => type === item.type)
    if (
      !id(item.id) ||
      !type ||
      !date(item.created_at) ||
      !(item.read_at === null || date(item.read_at)) ||
      (type === 'account.export_ready' &&
        item.download_available !== undefined &&
        typeof item.download_available !== 'boolean') ||
      (type === 'account.export_ready' &&
        item.download_expires_at !== undefined &&
        !utcExpiry(item.download_expires_at)) ||
      ((item.export_feature !== undefined ||
        item.export_format !== undefined) &&
        (type !== 'account.export_ready' ||
          item.download_available !== true ||
          !utcExpiry(item.download_expires_at) ||
          !exportNoticeFeatures.some(
            (feature) => feature === item.export_feature,
          ) ||
          (item.export_format !== 'csv' && item.export_format !== 'xlsx'))) ||
      (item.news_scope_kind !== undefined &&
        (type !== 'account.news_published' ||
          item.news_available !== true ||
          (item.news_scope_kind !== 'global' &&
            item.news_scope_kind !== 'teams'))) ||
      (type === 'account.news_published' &&
        (typeof item.news_available !== 'boolean' ||
          (item.news_available &&
            (!id(item.news_announcement_id) ||
              !(item.news_team_id === null || id(item.news_team_id)) ||
              (item.news_expires_at !== undefined &&
                !utcExpiry(item.news_expires_at)) ||
              (item.news_title !== undefined &&
                (typeof item.news_title !== 'string' ||
                  item.news_title.trim() === '' ||
                  Array.from(item.news_title).length > 120 ||
                  /[\p{Cc}\p{Cf}]/u.test(item.news_title) ||
                  !utcExpiry(item.news_expires_at))))) ||
          (!item.news_available &&
            (item.news_announcement_id !== undefined ||
              item.news_team_id !== undefined ||
              item.news_title !== undefined ||
              item.news_expires_at !== undefined)))) ||
      (type === 'account.chat_message' &&
        (typeof item.chat_available !== 'boolean' ||
          (item.chat_available &&
            !(
              (id(item.chat_conversation_id) &&
                item.chat_space_id === undefined &&
                item.chat_space_kind === undefined &&
                (item.chat_team_id === null || id(item.chat_team_id))) ||
              (id(item.chat_space_id) &&
                item.chat_conversation_id === undefined &&
                (item.chat_space_kind === 'channel' ||
                  item.chat_space_kind === 'private_group') &&
                id(item.chat_team_id))
            )) ||
          (!item.chat_available &&
            (item.chat_conversation_id !== undefined ||
              item.chat_space_id !== undefined ||
              item.chat_space_kind !== undefined ||
              item.chat_team_id !== undefined))))
    )
      throw new ApiResponseError('Invalid notification')
    return {
      id: item.id,
      type,
      created_at: item.created_at,
      read_at: item.read_at,
      ...(type === 'account.export_ready'
        ? {
            download_available: item.download_available === true,
            ...(item.export_feature !== undefined &&
            item.download_available === true
              ? {
                  export_feature: item.export_feature as ExportNoticeFeature,
                  export_format: item.export_format as 'csv' | 'xlsx',
                }
              : {}),
            ...(utcExpiry(item.download_expires_at)
              ? { download_expires_at: item.download_expires_at }
              : {}),
          }
        : {}),
      ...(type === 'account.news_published'
        ? item.news_available === true
          ? {
              news_available: true,
              news_announcement_id: item.news_announcement_id as string,
              news_team_id: item.news_team_id as string | null,
              ...(item.news_scope_kind === 'global' ||
              item.news_scope_kind === 'teams'
                ? { news_scope_kind: item.news_scope_kind }
                : {}),
              ...(typeof item.news_title === 'string'
                ? { news_title: item.news_title }
                : {}),
              ...(utcExpiry(item.news_expires_at)
                ? { news_expires_at: item.news_expires_at }
                : {}),
            }
          : { news_available: false }
        : {}),
      ...(type === 'account.chat_message'
        ? item.chat_available === true
          ? {
              chat_available: true,
              ...(id(item.chat_conversation_id)
                ? { chat_conversation_id: item.chat_conversation_id }
                : {
                    chat_space_id: item.chat_space_id as string,
                    chat_space_kind: item.chat_space_kind as
                      'channel' | 'private_group',
                  }),
              chat_team_id: item.chat_team_id as string | null,
            }
          : { chat_available: false }
        : {}),
    }
  })
  if (
    new Set(items.map((item) => item.id)).size !== items.length ||
    (data.next_cursor !== null && items.at(-1)?.id !== data.next_cursor)
  )
    throw new ApiResponseError('Invalid notification cursor')
  return {
    items,
    unread_count: data.unread_count,
    next_cursor: data.next_cursor,
  }
}
export function getAccountNotifications(
  unread: boolean,
  cursor: string | null,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ filter: unread ? 'unread' : 'all' })
  if (cursor) params.set('cursor', cursor)
  return getJson(
    `/api/v1/account/notifications?${params.toString()}`,
    decodeAccountNotifications,
    signal,
    'no-store',
  )
}
export async function markAccountNotificationsRead(noticeId?: string) {
  if (noticeId !== undefined && !id(noticeId))
    throw new ApiResponseError('Invalid notification reference')
  const path = noticeId
    ? '/api/v1/account/notifications/' + encodeURIComponent(noticeId) + '/read'
    : '/api/v1/account/notifications/read-all'
  assertPortalPrefix(
    await sessionMutation(
      path as `/api/v1/${string}`,
      'POST',
      undefined,
      [204],
    ),
  )
}

/** Fetch only through the authenticated, notification-owned endpoint; a notice never grants access. */
export async function getNotificationExport(
  noticeId: string,
  signal?: AbortSignal,
): Promise<ExportFile> {
  if (!id(noticeId))
    throw new ApiResponseError('Invalid notification reference')
  let response: Response
  try {
    response = await fetch(
      `/api/v1/account/notifications/${encodeURIComponent(noticeId)}/download`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
        headers: { Accept: exportAccept },
      },
    )
  } catch (cause) {
    if (signal?.aborted) throw cause
    throw new ApiTransportError({ cause })
  }
  if (!response.ok) throw new ApiHttpError(response.status)
  return readExportFile(response, [
    'logs-activity',
    'logs-audit',
    'teams-activity',
    'teams-audit',
    'announcements-readers',
  ])
}
export const downloadNotificationExport = downloadExportFile
