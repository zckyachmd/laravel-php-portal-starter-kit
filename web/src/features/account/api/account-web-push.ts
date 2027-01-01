import { validUserId } from '../../../lib/user-id.ts'
import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { WebPushStatus } from '@/services/api/generated/webPushStatus'
import type { WebPushTestResult } from '@/services/api/generated/webPushTestResult'

const path = '/api/v1/account/web-push' as const
export function decodeWebPushStatus(value: unknown): WebPushStatus {
  const data = value as Partial<WebPushStatus> | null
  if (
    !data ||
    typeof data.account_id !== 'string' ||
    !validUserId(data.account_id) ||
    !Number.isSafeInteger(data.access_revision) ||
    (data.access_revision ?? -1) < 0 ||
    typeof data.available !== 'boolean' ||
    typeof data.subscribed !== 'boolean' ||
    typeof data.renewable !== 'boolean' ||
    (data.subscribed && data.renewable) ||
    (data.available
      ? typeof data.public_key !== 'string' ||
        !/^[A-Za-z0-9_-]{87}$/.test(data.public_key)
      : data.public_key !== null || data.subscribed || data.renewable)
  )
    throw new ApiResponseError('Invalid browser notification capability')
  return {
    account_id: data.account_id,
    access_revision: data.access_revision!,
    available: data.available,
    public_key: data.public_key ?? null,
    subscribed: data.subscribed,
    renewable: data.renewable,
  }
}
export function getWebPushStatus(signal?: AbortSignal) {
  return getJson(path, decodeWebPushStatus, signal, 'no-store')
}
export async function registerWebPush(
  accountId: string,
  subscription: PushSubscription,
  options?: { renewAccessRevision: number; signal?: AbortSignal },
) {
  const value = subscription.toJSON()
  const response = await sessionMutation(
    path,
    'POST',
    {
      account_id: accountId,
      endpoint: value.endpoint,
      keys: { p256dh: value.keys?.p256dh, auth: value.keys?.auth },
      ...(options
        ? { renew_access_revision: options.renewAccessRevision }
        : {}),
    },
    [204],
    options?.signal,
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

export function decodeWebPushTestResult(value: unknown): WebPushTestResult {
  const data = value as Partial<WebPushTestResult> | null
  if (
    !data ||
    typeof data.id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      data.id,
    ) ||
    !['queued', 'provider_accepted', 'unavailable', 'expired'].includes(
      data.status ?? '',
    )
  )
    throw new ApiResponseError('Invalid browser notification test result')
  const reason =
    data.status === 'unavailable' &&
    [
      'registration_unavailable',
      'dns_unavailable',
      'network_unavailable',
      'provider_bad_request',
      'provider_auth_error',
      'provider_rate_limited',
      'provider_client_error',
      'provider_server_error',
      'provider_other_response',
      'configuration_unavailable',
      'preparation_unavailable',
      'unavailable',
    ].includes(data.reason ?? '')
      ? data.reason
      : undefined
  return { id: data.id, status: data.status!, ...(reason ? { reason } : {}) }
}

export async function getWebPushTestResult(id: string, signal?: AbortSignal) {
  const result = await getJson(
    `${path}/test/${encodeURIComponent(id)}`,
    decodeWebPushTestResult,
    signal,
    'no-store',
  )
  if (result.id !== id)
    throw new ApiResponseError('Invalid browser notification test reference')
  return result
}

export async function testWebPush(accountId: string) {
  const response = await sessionMutation(
    `${path}/test`,
    'POST',
    { account_id: accountId },
    [202],
  )
  assertPortalPrefix(response)
  const result = decodeWebPushTestResult(await response.json())
  if (result.status !== 'queued')
    throw new ApiResponseError('Invalid queued notification test')
  return result
}
