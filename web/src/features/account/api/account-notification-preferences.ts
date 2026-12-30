import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { AccountNotificationPreferences } from '@/services/api/generated/accountNotificationPreferences'
import type { AccountNotificationPreferencesInput } from '@/services/api/generated/accountNotificationPreferencesInput'

const path = '/api/v1/account/notification-preferences' as const

export function decodeNotificationPreferences(
  value: unknown,
): AccountNotificationPreferences {
  const data = value as Partial<AccountNotificationPreferences> | null
  if (
    !data ||
    typeof data.account_id !== 'string' ||
    !/^\d{1,20}$/.test(data.account_id) ||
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
      !['account_security', 'export_jobs'].includes(category.key) ||
      seen.has(category.key) ||
      !Array.isArray(category.channels)
    )
      throw new ApiResponseError('Invalid notification category')
    seen.add(category.key)
    const channels = new Set<string>()
    for (const channel of category.channels) {
      if (
        !channel ||
        !['in_app', 'browser_push'].includes(channel.key) ||
        channels.has(channel.key) ||
        typeof channel.enabled !== 'boolean' ||
        typeof channel.configurable !== 'boolean' ||
        typeof channel.available !== 'boolean' ||
        (channel.configurable &&
          (category.key !== 'export_jobs' ||
            channel.key !== 'browser_push' ||
            (!channel.available && !channel.enabled))) ||
        (category.key === 'account_security' &&
          channel.key === 'browser_push' &&
          !channel.enabled) ||
        (channel.key === 'in_app' &&
          (!channel.enabled || !channel.available || channel.configurable))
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

function assertAccount(
  data: AccountNotificationPreferences,
  accountId: string,
) {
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

export async function updateNotificationPreferences(
  input: AccountNotificationPreferencesInput,
) {
  const response = await sessionMutation(path, 'PATCH', { ...input }, [200])
  assertPortalPrefix(response)
  return assertAccount(
    decodeNotificationPreferences(await response.json()),
    input.account_id,
  )
}
