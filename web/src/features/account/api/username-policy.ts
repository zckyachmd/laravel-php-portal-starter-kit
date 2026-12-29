import { ApiResponseError } from '../../../services/api/client.ts'
import type { UsernameProfilePolicy } from '@/services/api/generated/usernameProfilePolicy'
export function decodeUsernamePolicy(value: unknown): UsernameProfilePolicy {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ApiResponseError('Invalid username policy')
  const {
    allow_username_edit,
    username_pattern,
    username_min_length,
    username_max_length,
    username_allowed_separators,
  } = value as Record<string, unknown>
  if (
    typeof allow_username_edit !== 'boolean' ||
    typeof username_min_length !== 'number' ||
    typeof username_max_length !== 'number' ||
    !Number.isInteger(username_min_length) ||
    !Number.isInteger(username_max_length) ||
    username_min_length < 3 ||
    username_max_length > 32 ||
    username_min_length > username_max_length ||
    (username_pattern !== 'standard' &&
      username_pattern !== 'alphanumeric' &&
      username_pattern !== 'underscore' &&
      username_pattern !== 'hyphen' &&
      username_pattern !== 'custom') ||
    !Array.isArray(username_allowed_separators) ||
    username_allowed_separators.length > 3 ||
    new Set(username_allowed_separators).size !==
      username_allowed_separators.length ||
    !username_allowed_separators.every(
      (x) => x === 'dot' || x === 'underscore' || x === 'hyphen',
    )
  )
    throw new ApiResponseError('Invalid username policy')
  return {
    allow_username_edit,
    username_pattern,
    username_min_length,
    username_max_length,
    username_allowed_separators,
  }
}
export function validPolicyUsername(
  value: string,
  policy: UsernameProfilePolicy,
) {
  const normalized = value.toLowerCase()
  const allowed: string[] = policy.username_allowed_separators.map((x) =>
    x === 'dot' ? '.' : x === 'underscore' ? '_' : '-',
  )
  return (
    normalized.length >= policy.username_min_length &&
    normalized.length <= policy.username_max_length &&
    /^[a-z0-9]/.test(normalized) &&
    !/^user-[a-z0-9]{24}$/.test(normalized) &&
    Array.from(normalized).every(
      (x) => /[a-z0-9]/.test(x) || allowed.includes(x),
    )
  )
}

export function profileUsernameLabel(value: string | null | undefined) {
  const username = value?.trim()
  return username && !/^user-[a-z0-9]{24}$/.test(username)
    ? `@${username}`
    : null
}
