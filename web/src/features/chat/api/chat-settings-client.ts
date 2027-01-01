import {
  getJson,
  ApiResponseError,
  assertPortalPrefix,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import { decodeAddonDescriptor } from '../../modules/addon-registry-contract.ts'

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
  'push_allowed',
] as const
export type ChatPolicy = Record<keyof typeof chatLimits, number> &
  Record<(typeof chatFlags)[number], boolean>

export const chatSpaceLimits = {
  channel_max_participants: [2, 200],
  team_max_channels: [1, 100],
  max_private_groups: [1, 50],
  invitation_expiry_days: [1, 30],
} as const
export const chatSpaceFlags = [
  'team_channels_enabled',
  'private_groups_enabled',
  'space_message_notifications',
] as const
export type ChatSpacesPolicy = Record<keyof typeof chatSpaceLimits, number> &
  Record<(typeof chatSpaceFlags)[number], boolean>
const invalid = (): never => {
  throw new ApiResponseError('Invalid Chat settings response')
}
function decodePolicy(value: unknown): ChatPolicy {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return invalid()
  const row = value as Record<string, unknown>
  if (Object.keys(row).length !== 9) return invalid()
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
function decodeSpacesPolicy(value: unknown): ChatSpacesPolicy | null {
  if (value === null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return invalid()
  const row = value as Record<string, unknown>
  if (Object.keys(row).length !== 7) return invalid()
  for (const [key, [min, max]] of Object.entries(chatSpaceLimits))
    if (
      typeof row[key] !== 'number' ||
      !Number.isInteger(row[key]) ||
      (row[key] as number) < min ||
      (row[key] as number) > max
    )
      return invalid()
  for (const key of chatSpaceFlags)
    if (typeof row[key] !== 'boolean') return invalid()
  return row as ChatSpacesPolicy
}

export function chatPoliciesMatch(a: ChatPolicy, b: ChatPolicy) {
  return Object.keys(a).every(
    (key) => a[key as keyof ChatPolicy] === b[key as keyof ChatPolicy],
  )
}

export function chatSpacesPoliciesMatch(
  a: ChatSpacesPolicy | null,
  b: ChatSpacesPolicy | null,
) {
  if (!a || !b) return a === b
  return Object.keys(a).every(
    (key) =>
      a[key as keyof ChatSpacesPolicy] === b[key as keyof ChatSpacesPolicy],
  )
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
    spacesPolicy: decodeSpacesPolicy(row.spaces_policy),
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
export function decodeChatSettingsReview(
  value: unknown,
  version: number,
  policy: ChatPolicy,
  spacesPolicy: ChatSpacesPolicy | null,
): string {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return invalid()
  const row = value as Record<string, unknown>
  if (
    typeof row.token !== 'string' ||
    row.token.length !== 64 ||
    row.version !== version ||
    !chatPoliciesMatch(policy, decodePolicy(row.policy)) ||
    !chatSpacesPoliciesMatch(
      spacesPolicy,
      decodeSpacesPolicy(row.spaces_policy),
    )
  )
    return invalid()
  return row.token
}

export function chatSettingsInput(
  version: number,
  policy: ChatPolicy,
  spacesPolicy: ChatSpacesPolicy | null,
) {
  return {
    version,
    policy,
    ...(spacesPolicy === null ? {} : { spaces_policy: spacesPolicy }),
  }
}

export async function reviewChatSettings(
  version: number,
  policy: ChatPolicy,
  spacesPolicy: ChatSpacesPolicy | null,
) {
  const response = await sessionMutation(
    '/api/v1/settings/modules/chat/review',
    'POST',
    chatSettingsInput(version, policy, spacesPolicy),
    [200],
  )
  assertPortalPrefix(response)
  return decodeChatSettingsReview(
    await response.json(),
    version,
    policy,
    spacesPolicy,
  )
}

export async function commitChatSettings(
  version: number,
  policy: ChatPolicy,
  spacesPolicy: ChatSpacesPolicy | null,
  token: string,
) {
  const response = await sessionMutation(
    '/api/v1/settings/modules/chat/commit',
    'POST',
    {
      ...chatSettingsInput(version, policy, spacesPolicy),
      review_token: token,
    },
    [200],
  )
  assertPortalPrefix(response)
  return decodeChatSettings(await response.json())
}
