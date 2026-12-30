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
] as const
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
export type PortalAccountNotification = AccountNotification & {
  download_available?: boolean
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
        typeof item.download_available !== 'boolean')
    )
      throw new ApiResponseError('Invalid notification')
    return {
      id: item.id,
      type,
      created_at: item.created_at,
      read_at: item.read_at,
      ...(type === 'account.export_ready'
        ? { download_available: item.download_available === true }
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

export const ACCOUNT_EXPORT_FILENAME = 'operations-export.csv'
const MAX_EXPORT_BYTES = 8 * 1024 * 1024
/** Fetch only through the authenticated, notification-owned endpoint; a notice never grants access. */
export async function getNotificationExport(
  noticeId: string,
  signal?: AbortSignal,
): Promise<Blob> {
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
        headers: { Accept: 'text/csv' },
      },
    )
  } catch (cause) {
    if (signal?.aborted) throw cause
    throw new ApiTransportError({ cause })
  }
  if (!response.ok) throw new ApiHttpError(response.status)
  assertPortalPrefix(response)
  if (
    response.status !== 200 ||
    response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !==
      'text/csv' ||
    response.headers.get('Content-Disposition') !==
      `attachment; filename="${ACCOUNT_EXPORT_FILENAME}"` ||
    !response.headers.get('Cache-Control')?.includes('no-store')
  )
    throw new ApiResponseError('Unexpected notification export response')
  const reader = response.body?.getReader()
  if (!reader) throw new ApiResponseError('Missing export body')
  const parts: Uint8Array<ArrayBuffer>[] = []
  let bytes = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > MAX_EXPORT_BYTES)
        throw new ApiResponseError('Unexpected export size')
      parts.push(new Uint8Array(chunk.value))
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (bytes === 0) throw new ApiResponseError('Empty export body')
  return new Blob(parts, { type: 'text/csv' })
}
export function downloadNotificationExport(blob: Blob) {
  const url = URL.createObjectURL(blob),
    anchor = document.createElement('a')
  try {
    anchor.href = url
    anchor.download = ACCOUNT_EXPORT_FILENAME
    anchor.style.display = 'none'
    document.body.append(anchor)
    anchor.click()
  } finally {
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
