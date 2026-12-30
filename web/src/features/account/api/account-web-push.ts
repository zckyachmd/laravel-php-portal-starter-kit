import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { WebPushStatus } from '@/services/api/generated/webPushStatus'

const path = '/api/v1/account/web-push' as const
export function decodeWebPushStatus(value: unknown): WebPushStatus {
  const data = value as Partial<WebPushStatus> | null
  if (
    !data ||
    typeof data.account_id !== 'string' ||
    !/^\d{1,20}$/.test(data.account_id) ||
    typeof data.available !== 'boolean' ||
    typeof data.subscribed !== 'boolean' ||
    (data.available
      ? typeof data.public_key !== 'string' ||
        !/^[A-Za-z0-9_-]{87}$/.test(data.public_key)
      : data.public_key !== null || data.subscribed)
  )
    throw new ApiResponseError('Invalid browser notification capability')
  return {
    account_id: data.account_id,
    available: data.available,
    public_key: data.public_key ?? null,
    subscribed: data.subscribed,
  }
}
export function getWebPushStatus(signal?: AbortSignal) {
  return getJson(path, decodeWebPushStatus, signal, 'no-store')
}
export async function registerWebPush(
  accountId: string,
  subscription: PushSubscription,
) {
  const value = subscription.toJSON()
  const response = await sessionMutation(
    path,
    'POST',
    {
      account_id: accountId,
      endpoint: value.endpoint,
      keys: { p256dh: value.keys?.p256dh, auth: value.keys?.auth },
    },
    [204],
  )
  assertPortalPrefix(response)
}
export async function unregisterWebPush(accountId: string) {
  const response = await sessionMutation(
    path,
    'DELETE',
    { account_id: accountId },
    [204],
  )
  assertPortalPrefix(response)
}

export async function testWebPush(accountId: string) {
  const response = await sessionMutation(
    `${path}/test`,
    'POST',
    { account_id: accountId },
    [202],
  )
  assertPortalPrefix(response)
}
