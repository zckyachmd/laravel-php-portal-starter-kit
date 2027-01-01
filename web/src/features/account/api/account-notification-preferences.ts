import { validUserId } from '../../../lib/user-id.ts'
import {
  ApiResponseError,
  getJson,
  assertPortalPrefix,
} from '../../../services/api/client.ts'
import type { AccountNotificationPreferences } from '@/services/api/generated/accountNotificationPreferences'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
export type PortalNotificationPreferences = Omit<
  AccountNotificationPreferences,
  'categories'
> & {
  categories: Array<{
    key: 'account_security' | 'export_jobs' | 'announcements' | 'chat'
    channels: Array<{
      key: 'in_app' | 'browser_push' | 'email'
      enabled: boolean
      configurable: boolean
      available: boolean
    }>
  }>
}

const path = '/api/v1/account/notification-preferences' as const

export function decodeNotificationPreferences(
  value: unknown,
): PortalNotificationPreferences {
  const data = value as Partial<PortalNotificationPreferences> | null
  if (
    !data ||
    typeof data.account_id !== 'string' ||
    !validUserId(data.account_id) ||
    typeof data.version !== 'number' ||
    !Number.isSafeInteger(data.version) ||
    data.version < 1 ||
    data.version > 9007199254740990 ||
    !Array.isArray(data.categories) ||
    !data.categories.some((category) => category?.key === 'account_security')
  )
    throw new ApiResponseError('Invalid notification preferences')
  const seen = new Set<string>()
  for (const category of data.categories) {
    if (
      !category ||
      !['account_security', 'export_jobs', 'announcements', 'chat'].includes(
        category.key,
      ) ||
      seen.has(category.key) ||
      !Array.isArray(category.channels)
    )
      throw new ApiResponseError('Invalid notification category')
    seen.add(category.key)
    const channels = new Set<string>()
    for (const channel of category.channels) {
      if (
        !channel ||
        !['in_app', 'browser_push', 'email'].includes(channel.key) ||
        channels.has(channel.key) ||
        typeof channel.enabled !== 'boolean' ||
        typeof channel.configurable !== 'boolean' ||
        typeof channel.available !== 'boolean' ||
        (channel.key === 'email'
          ? category.key !== 'announcements' || !channel.configurable
          : (category.key === 'announcements' || category.key === 'chat') &&
              channel.key === 'browser_push'
            ? !channel.configurable
            : channel.configurable || !channel.enabled) ||
        (channel.key === 'in_app' && !channel.available)
      )
        throw new ApiResponseError('Invalid notification channel')
      channels.add(channel.key)
    }
    if (!channels.has('in_app') || !channels.has('browser_push'))
      throw new ApiResponseError('Missing in-app channel')
  }
  return {
    account_id: data.account_id,
    version: data.version,
    categories: data.categories.map(({ key, channels }) => ({
      key,
      channels: channels.map(({ key, enabled, configurable, available }) => ({
        key,
        enabled,
        configurable,
        available,
      })),
    })),
  }
}

function assertAccount(data: PortalNotificationPreferences, accountId: string) {
  if (data.account_id !== accountId)
    throw new ApiResponseError('Invalid notification preference account')
  return data
}

export async function getNotificationPreferences(
  accountId: string,
  signal?: AbortSignal,
) {
  return assertAccount(
    await getJson(path, decodeNotificationPreferences, signal, 'no-store'),
    accountId,
  )
}

export async function updateOptionalNotificationPreference(
  accountId: string,
  version: number,
  category: 'announcements' | 'chat',
  enabled: boolean,
  channel: 'browser_push' | 'email' = 'browser_push',
) {
  const response = await sessionMutation(
    path,
    'PATCH',
    {
      account_id: accountId,
      version,
      changes: [{ category, channel, enabled }],
    },
    [200],
  )
  assertPortalPrefix(response)
  return assertAccount(
    decodeNotificationPreferences(await response.json()),
    accountId,
  )
}
