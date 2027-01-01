import { validUserId } from '../../../lib/user-id.ts'
import { decodeProfileAvatar } from '../components/avatar-state.ts'
import { decodeUsernamePolicy } from './username-policy.ts'
import { ApiResponseError, getJson } from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { AccountProfile } from '@/services/api/generated/accountProfile'
import type { AccountProfileCover } from '@/services/api/generated/accountProfileCover'
import type { AccountPasswordInput } from '@/services/api/generated/accountPasswordInput'
import type { AccountProfileInput } from '@/services/api/generated/accountProfileInput'
import type { AccountPreferences } from '@/services/api/generated/accountPreferences'
import type { AccountPreferenceInput } from '@/services/api/generated/accountPreferenceInput'
import type { AccountSecurity } from '@/services/api/generated/accountSecurity'
import type { AccountPasskeys } from '@/services/api/generated/accountPasskeys'
import type { AccountSessions } from '@/services/api/generated/accountSessions'

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function nullableTimestamp(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === 'string' && Number.isFinite(Date.parse(value)))
  )
}
function decodeProfileCover(value: unknown): AccountProfileCover {
  if (
    !record(value) ||
    (value.template !== 'slate-contour' &&
      value.template !== 'warm-grid' &&
      value.template !== 'horizon-arc' &&
      value.template !== 'monolith') ||
    typeof value.custom !== 'boolean' ||
    typeof value.upload_available !== 'boolean' ||
    (value.revision !== null &&
      (typeof value.revision !== 'string' ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
          value.revision,
        ))) ||
    (value.custom && value.revision === null) ||
    (value.revision === null && value.template !== 'slate-contour')
  )
    throw new ApiResponseError('Invalid profile cover')
  return {
    template: value.template,
    custom: value.custom,
    revision: value.revision,
    upload_available: value.upload_available,
  }
}
export function decodeProfile(value: unknown): AccountProfile {
  if (
    !record(value) ||
    !validUserId(value.id) ||
    typeof value.name !== 'string' ||
    typeof value.username !== 'string' ||
    !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(value.username) ||
    typeof value.email !== 'string' ||
    typeof value.email_verified !== 'boolean' ||
    (value.pending_email !== null && typeof value.pending_email !== 'string') ||
    !nullableTimestamp(value.pending_email_expires_at) ||
    !nullableTimestamp(value.profile_updated_at) ||
    (value.pending_email === null) !== (value.pending_email_expires_at === null)
  )
    throw new ApiResponseError('Invalid account profile')
  return {
    id: value.id,
    name: value.name,
    username: value.username,
    email: value.email,
    email_verified: value.email_verified,
    pending_email: value.pending_email,
    pending_email_expires_at: value.pending_email_expires_at,
    profile_updated_at: value.profile_updated_at,
    cover: decodeProfileCover(value.cover),
    avatar: decodeProfileAvatar(value.avatar),
    username_policy: decodeUsernamePolicy(value.username_policy),
  }
}
export function validTimezone(value: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}
export function decodePreferences(value: unknown): AccountPreferences {
  const isLocale = (locale: unknown) => locale === 'en' || locale === 'id'
  const isAppearance = (appearance: unknown) =>
    appearance === 'system' || appearance === 'light' || appearance === 'dark'
  if (
    !record(value) ||
    !isLocale(value.locale) ||
    !isAppearance(value.appearance) ||
    typeof value.timezone !== 'string' ||
    !validTimezone(value.timezone) ||
    typeof value.locale_locked !== 'boolean' ||
    typeof value.timezone_locked !== 'boolean' ||
    !isLocale(value.default_locale) ||
    !isAppearance(value.default_appearance) ||
    typeof value.default_timezone !== 'string' ||
    !validTimezone(value.default_timezone) ||
    (value.locale_locked && value.locale !== value.default_locale) ||
    (value.timezone_locked && value.timezone !== value.default_timezone)
  )
    throw new ApiResponseError('Invalid account preferences')
  return {
    locale: value.locale as AccountPreferences['locale'],
    appearance: value.appearance as AccountPreferences['appearance'],
    timezone: value.timezone,
    locale_locked: value.locale_locked,
    timezone_locked: value.timezone_locked,
    default_locale:
      value.default_locale as AccountPreferences['default_locale'],
    default_timezone: value.default_timezone,
    default_appearance:
      value.default_appearance as AccountPreferences['default_appearance'],
  }
}
export function decodeSecurity(value: unknown): AccountSecurity {
  if (
    !record(value) ||
    typeof value.password_enabled !== 'boolean' ||
    typeof value.passkey_factor_required !== 'boolean' ||
    typeof value.can_convert_passkey_purpose !== 'boolean' ||
    (value.can_convert_passkey_purpose &&
      (!value.passkey_factor_required ||
        !value.password_enabled ||
        value.totp_enabled === true)) ||
    typeof value.totp_enabled !== 'boolean' ||
    typeof value.totp_recovery_pending !== 'boolean' ||
    typeof value.can_disable_totp !== 'boolean' ||
    typeof value.totp_disable_requires_passkey_confirmation !== 'boolean' ||
    !(
      value.recovery_codes_remaining === null ||
      (typeof value.recovery_codes_remaining === 'number' &&
        Number.isSafeInteger(value.recovery_codes_remaining) &&
        value.recovery_codes_remaining >= 0)
    ) ||
    !(
      value.recovery_codes_total === null ||
      (typeof value.recovery_codes_total === 'number' &&
        Number.isSafeInteger(value.recovery_codes_total) &&
        value.recovery_codes_total >= 1 &&
        value.recovery_codes_remaining !== null &&
        typeof value.recovery_codes_remaining === 'number' &&
        value.recovery_codes_remaining <= value.recovery_codes_total)
    ) ||
    ((!value.totp_enabled || value.totp_recovery_pending) &&
      (value.recovery_codes_remaining !== null ||
        value.recovery_codes_total !== null)) ||
    (value.totp_disable_requires_passkey_confirmation &&
      !value.can_disable_totp) ||
    (value.can_disable_totp &&
      (!value.totp_enabled || value.totp_recovery_pending))
  )
    throw new ApiResponseError('Invalid account security')
  return {
    password_enabled: value.password_enabled,
    passkey_factor_required: value.passkey_factor_required,
    can_convert_passkey_purpose: value.can_convert_passkey_purpose,
    totp_enabled: value.totp_enabled,
    totp_recovery_pending: value.totp_recovery_pending,
    can_disable_totp: value.can_disable_totp,
    totp_disable_requires_passkey_confirmation:
      value.totp_disable_requires_passkey_confirmation,
    recovery_codes_remaining: value.recovery_codes_remaining,
    recovery_codes_total: value.recovery_codes_total,
  }
}
export function decodeSessions(value: unknown): AccountSessions {
  if (
    !record(value) ||
    !Array.isArray(value.sessions) ||
    !value.sessions.every(
      (row) =>
        record(row) &&
        typeof row.id === 'string' &&
        typeof row.current === 'boolean' &&
        typeof row.device === 'string' &&
        (row.ip_address === null || typeof row.ip_address === 'string') &&
        typeof row.last_active_at === 'string' &&
        Number.isFinite(Date.parse(row.last_active_at)),
    )
  )
    throw new ApiResponseError('Invalid account sessions')
  const sessions = value.sessions as AccountSessions['sessions']
  if (
    sessions.filter((row) => row.current).length !== 1 ||
    new Set(sessions.map((row) => row.id)).size !== sessions.length
  )
    throw new ApiResponseError('Invalid session identity')
  return { sessions }
}
export function getProfile(signal?: AbortSignal) {
  return getJson('/api/v1/account/profile', decodeProfile, signal, 'no-store')
}
export function getPreferences(signal?: AbortSignal) {
  return getJson(
    '/api/v1/account/preferences',
    decodePreferences,
    signal,
    'no-store',
  )
}
export function getSecurity(signal?: AbortSignal) {
  return getJson('/api/v1/account/security', decodeSecurity, signal, 'no-store')
}
export function getSessions(signal?: AbortSignal) {
  return getJson('/api/v1/account/sessions', decodeSessions, signal, 'no-store')
}
export async function updateProfile(input: AccountProfileInput) {
  const response = await sessionMutation(
    '/api/v1/account/profile',
    'PATCH',
    { ...input },
    [200],
  )
  return decodeProfile(await response.json())
}
export async function updatePreferences(input: AccountPreferenceInput) {
  const response = await sessionMutation(
    '/api/v1/account/preferences',
    'PATCH',
    {
      locale: input.locale,
      timezone: input.timezone,
      appearance: input.appearance,
    },
    [200],
  )
  return decodePreferences(await response.json())
}
export async function revokeSession(id: string) {
  await sessionMutation(
    `/api/v1/account/sessions/${encodeURIComponent(id)}`,
    'DELETE',
    undefined,
    [204],
  )
}

export async function revokeOtherSessions() {
  await sessionMutation(
    '/api/v1/account/sessions/revoke-others',
    'POST',
    undefined,
    [204],
  )
}

export function decodePasskeys(value: unknown): AccountPasskeys {
  if (
    !record(value) ||
    !Array.isArray(value.passkeys) ||
    !value.passkeys.every(
      (row) =>
        record(row) &&
        typeof row.id === 'string' &&
        typeof row.name === 'string' &&
        typeof row.created_at === 'string' &&
        Number.isFinite(Date.parse(row.created_at)) &&
        (row.last_used_at === null ||
          (typeof row.last_used_at === 'string' &&
            Number.isFinite(Date.parse(row.last_used_at)))),
    )
  )
    throw new ApiResponseError('Invalid passkey list')
  const passkeys = value.passkeys as AccountPasskeys['passkeys']
  if (new Set(passkeys.map((row) => row.id)).size !== passkeys.length)
    throw new ApiResponseError('Invalid passkey identity')
  return { passkeys }
}
export function getPasskeys(signal?: AbortSignal) {
  return getJson('/api/v1/account/passkeys', decodePasskeys, signal, 'no-store')
}
export async function useAlternativePasskeySignIn() {
  await sessionMutation(
    '/api/v1/account/passkeys/use-alternative',
    'POST',
    undefined,
    [204],
  )
}
export async function removePasskey(id: string) {
  const response = await sessionMutation(
    `/api/v1/account/passkeys/${encodeURIComponent(id)}`,
    'DELETE',
    undefined,
    [200],
  )
  const data = await response.json()
  if (!record(data) || data.status !== 'passkey-deleted')
    throw new ApiResponseError('Invalid passkey deletion response')
}

export async function changePassword(input: AccountPasswordInput) {
  await sessionMutation(
    '/api/v1/account/password',
    'PATCH',
    { ...input },
    [204],
  )
}

export async function resendPendingEmail() {
  await sessionMutation(
    '/api/v1/account/email/resend',
    'POST',
    undefined,
    [204],
  )
}
export async function cancelPendingEmail() {
  await sessionMutation(
    '/api/v1/account/email/pending',
    'DELETE',
    undefined,
    [204],
  )
}
