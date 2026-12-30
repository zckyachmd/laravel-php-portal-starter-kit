import {
  getJson,
  ApiResponseError,
  assertPortalPrefix,
} from '@/services/api/client'
import { sessionMutation } from '@/services/api/session-mutation'
import { decodeAddonDescriptor } from '@/features/modules/addon-registry-contract'

export const chatLimits = {
  message_max_characters: [256, 8000],
  account_messages_per_minute: [5, 60],
  conversation_messages_per_minute: [3, 30],
  edit_window_minutes: [0, 60],
  retention_days: [7, 365],
} as const
export const chatFlags = [
  'author_delete_enabled',
  'markdown_enabled',
  'links_enabled',
] as const
export type ChatPolicy = Record<keyof typeof chatLimits, number> &
  Record<(typeof chatFlags)[number], boolean>
const invalid = (): never => {
  throw new ApiResponseError('Invalid Chat settings response')
}
function decodePolicy(value: unknown): ChatPolicy {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return invalid()
  const row = value as Record<string, unknown>
  if (Object.keys(row).length !== 8) return invalid()
  for (const [key, [min, max]] of Object.entries(chatLimits))
    if (
      typeof row[key] !== 'number' ||
      !Number.isInteger(row[key]) ||
      (row[key] as number) < min ||
      (row[key] as number) > max
    )
      return invalid()
  for (const key of chatFlags)
    if (typeof row[key] !== 'boolean') return invalid()
  if (
    (row.conversation_messages_per_minute as number) >
    (row.account_messages_per_minute as number)
  )
    return invalid()
  return row as ChatPolicy
}
export function decodeChatSettings(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return invalid()
  const row = value as Record<string, unknown>,
    descriptor = decodeAddonDescriptor(row.descriptor)
  if (
    !descriptor ||
    descriptor.key !== 'chat' ||
    !descriptor.can_view_settings ||
    descriptor.policy_version === null ||
    typeof row.can_manage !== 'boolean'
  )
    return invalid()
  return {
    descriptor,
    policy: decodePolicy(row.policy),
    canManage: row.can_manage,
  }
}
export const getChatSettings = (signal?: AbortSignal) =>
  getJson(
    '/api/v1/settings/modules/chat',
    decodeChatSettings,
    signal,
    'no-store',
  )
export async function reviewChatSettings(version: number, policy: ChatPolicy) {
  const response = await sessionMutation(
    '/api/v1/settings/modules/chat/review',
    'POST',
    { version, policy },
    [200],
  )
  assertPortalPrefix(response)
  const row = await response.json()
  if (
    !row ||
    typeof row.token !== 'string' ||
    row.token.length !== 64 ||
    row.version !== version
  )
    return invalid()
  const reviewed = decodePolicy(row.policy)
  if (
    Object.keys(policy).some(
      (key) =>
        policy[key as keyof ChatPolicy] !== reviewed[key as keyof ChatPolicy],
    )
  )
    return invalid()
  return row.token as string
}
export async function commitChatSettings(
  version: number,
  policy: ChatPolicy,
  token: string,
) {
  const response = await sessionMutation(
    '/api/v1/settings/modules/chat/commit',
    'POST',
    { version, policy, review_token: token },
    [200],
  )
  assertPortalPrefix(response)
  return decodeChatSettings(await response.json())
}
