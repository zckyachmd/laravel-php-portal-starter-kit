import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { AccessRegistrationSettings } from '@/services/api/generated/accessRegistrationSettings'

export const accessFlagKeys = [
  'registration_enabled',
  'invitation_enabled',
  'forgot_password_enabled',
  'reset_email_enabled',
] as const
export type AccessFlag = (typeof accessFlagKeys)[number]

export function decodeAccessRegistrationSettings(
  value: unknown,
): AccessRegistrationSettings {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !('registration_enabled' in value) ||
    typeof value.registration_enabled !== 'boolean' ||
    !('forgot_password_enabled' in value) ||
    typeof value.forgot_password_enabled !== 'boolean' ||
    !('reset_email_enabled' in value) ||
    typeof value.reset_email_enabled !== 'boolean' ||
    !('invitation_enabled' in value) ||
    typeof value.invitation_enabled !== 'boolean' ||
    !('version' in value) ||
    typeof value.version !== 'number' ||
    !Number.isSafeInteger(value.version) ||
    value.version < 1 ||
    value.version > Number.MAX_SAFE_INTEGER - 1
  )
    throw new ApiResponseError('Invalid access policy')

  return {
    registration_enabled: value.registration_enabled,
    forgot_password_enabled: value.forgot_password_enabled,
    reset_email_enabled: value.reset_email_enabled,
    invitation_enabled: value.invitation_enabled,
    version: value.version,
  }
}

const path = '/api/v1/settings/access-registration' as const
export function getAccessRegistrationSettings(signal?: AbortSignal) {
  return getJson(path, decodeAccessRegistrationSettings, signal, 'no-store')
}
export async function updateAccessRegistrationSettings(
  input: AccessRegistrationSettings,
) {
  const response = await sessionMutation(path, 'PATCH', { ...input }, [200])
  assertPortalPrefix(response)
  if (!response.headers.get('Content-Type')?.startsWith('application/json'))
    throw new ApiResponseError('Invalid access policy response')
  return decodeAccessRegistrationSettings(await response.json())
}

export function accessPolicyConflict(
  draft: AccessRegistrationSettings | null,
  current: AccessRegistrationSettings,
) {
  return draft !== null && draft.version !== current.version
}

export function updateAccessDraft(
  draft: AccessRegistrationSettings | null,
  current: AccessRegistrationSettings,
  key: AccessFlag,
  checked: boolean,
): AccessRegistrationSettings | null {
  const next = { ...(draft ?? current), [key]: checked }
  return accessFlagKeys.every((flag) => next[flag] === current[flag])
    ? null
    : next
}
