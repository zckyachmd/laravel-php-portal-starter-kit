import { decodePasswordPolicy } from './password-policy.ts'
import { ApiResponseError, getJson } from '../../../services/api/client.ts'
import { decodeSession, isRecord } from './session-state.ts'

import type { LoginInput } from '@/services/api/generated/loginInput'
import type { LoginResult } from '@/services/api/generated/loginResult'
import type { RecoveryChallengeResult } from '@/services/api/generated/recoveryChallengeResult'
import type { TwoFactorChallengeInput } from '@/services/api/generated/twoFactorChallengeInput'
import type { PasswordConfirmationInput } from '@/services/api/generated/passwordConfirmationInput'
import type { TwoFactorConfirmationInput } from '@/services/api/generated/twoFactorConfirmationInput'
import type { TwoFactorQrCode } from '@/services/api/generated/twoFactorQrCode'
import type { TwoFactorSecretKey } from '@/services/api/generated/twoFactorSecretKey'
import type { TwoFactorRecoveryCodes } from '@/services/api/generated/twoFactorRecoveryCodes'
import type { RecoveryCodeRotationCandidate } from '@/services/api/generated/recoveryCodeRotationCandidate'
import type { RecoveryCodeRotationInput } from '@/services/api/generated/recoveryCodeRotationInput'

import type { RegisterInput } from '@/services/api/generated/registerInput'
import type { ForgotPasswordInput } from '@/services/api/generated/forgotPasswordInput'
import type { ResetPasswordInput } from '@/services/api/generated/resetPasswordInput'
import type { AuthOptions } from '@/services/api/generated/authOptions'

import { sessionMutation } from '../../../services/api/session-mutation.ts'

function mutate(
  path: string,
  body: Record<string, unknown> | undefined,
  expected: readonly number[],
) {
  return sessionMutation(`/api/v1/auth${path}`, 'POST', body, expected)
}

async function readJson(response: Response): Promise<unknown> {
  if (
    response.headers
      .get('Content-Type')
      ?.split(';')[0]
      ?.trim()
      .toLowerCase() !== 'application/json'
  )
    throw new ApiResponseError('Expected JSON authentication response')
  return response.json()
}

export function getSession(signal?: AbortSignal, background = false) {
  return getJson(
    background ? '/api/v1/auth/session?background=1' : '/api/v1/auth/session',
    decodeSession,
    signal,
    'no-store',
  )
}

export async function login(identifier: string, password: string) {
  const input: LoginInput = { identifier: identifier.trim(), password }
  const data = await readJson(await mutate('/login', { ...input }, [200]))
  if (!isRecord(data) || typeof data.two_factor !== 'boolean')
    throw new ApiResponseError('Invalid login response')
  return (data as unknown as LoginResult).two_factor
}

export async function challenge(
  body: { code: string } | { recovery_code: string },
) {
  const input: TwoFactorChallengeInput = body
  const response = await mutate(
    '/two-factor-challenge',
    { ...input },
    'recovery_code' in body ? [200] : [204],
  )
  if (response.status === 204) return null
  const data = await readJson(response)
  if (
    !isRecord(data) ||
    typeof data.remaining !== 'number' ||
    !Number.isSafeInteger(data.remaining) ||
    typeof data.total !== 'number' ||
    !Number.isSafeInteger(data.total) ||
    data.total < 1 ||
    data.remaining < 0 ||
    data.remaining > data.total
  )
    throw new ApiResponseError('Invalid recovery challenge receipt')
  return {
    remaining: data.remaining,
    total: data.total,
  } satisfies RecoveryChallengeResult
}
export async function cancelChallenge() {
  await mutate('/cancel-challenge', undefined, [204])
}
export async function logout() {
  await mutate('/logout', undefined, [204])
}
export async function resendVerification() {
  return (
    (await mutate('/email/verification-notification', undefined, [202, 204]))
      .status === 202
  )
}
export async function confirmPassword(password: string) {
  const input: PasswordConfirmationInput = { password }
  await mutate('/user/confirm-password', { ...input }, [201])
}
export async function enableTotp() {
  await mutate('/user/two-factor-authentication', undefined, [200])
}
export async function confirmTotp(code: string) {
  const input: TwoFactorConfirmationInput = { code }
  await mutate('/user/confirmed-two-factor-authentication', { ...input }, [200])
}

export function getTotpQr() {
  return getJson(
    '/api/v1/auth/user/two-factor-qr-code',
    (data) => {
      if (
        !isRecord(data) ||
        typeof data.svg !== 'string' ||
        typeof data.url !== 'string'
      )
        throw new ApiResponseError('Invalid QR response')
      return { svg: (data as unknown as TwoFactorQrCode).svg }
    },
    undefined,
    'no-store',
  )
}

export function getTotpKey() {
  return getJson(
    '/api/v1/auth/user/two-factor-secret-key',
    (data) => {
      if (
        !isRecord(data) ||
        typeof data.secretKey !== 'string' ||
        data.secretKey.length < 8
      )
        throw new ApiResponseError('Invalid setup key')
      return (data as unknown as TwoFactorSecretKey).secretKey
    },
    undefined,
    'no-store',
  )
}

export function getRecoveryCodes(signal?: AbortSignal) {
  return getJson(
    '/api/v1/auth/user/two-factor-recovery-codes',
    (data) => {
      if (
        !Array.isArray(data) ||
        data.length === 0 ||
        !data.every((item) => typeof item === 'string' && item.length > 0)
      )
        throw new ApiResponseError('Invalid recovery code response')
      return data as TwoFactorRecoveryCodes
    },
    signal,
    'no-store',
  )
}

export async function cancelTotpEnrollment() {
  await sessionMutation(
    '/api/v1/auth/user/two-factor-enrollment',
    'DELETE',
    undefined,
    [204],
  )
}

export async function acknowledgeRecoveryCodes() {
  await mutate('/user/two-factor-recovery-codes/acknowledge', undefined, [204])
}

export function getAuthOptions(signal?: AbortSignal) {
  return getJson(
    '/api/v1/auth/options',
    (data) => {
      if (
        !isRecord(data) ||
        typeof data.registration_enabled !== 'boolean' ||
        typeof data.forgot_password_enabled !== 'boolean' ||
        typeof data.reset_email_enabled !== 'boolean' ||
        typeof data.invitation_enabled !== 'boolean' ||
        typeof data.invitation_available !== 'boolean' ||
        typeof data.passkeys_enabled !== 'boolean' ||
        typeof data.allow_username_sign_in !== 'boolean'
      )
        throw new ApiResponseError('Invalid auth options')
      return {
        registration_enabled: data.registration_enabled,
        forgot_password_enabled: data.forgot_password_enabled,
        reset_email_enabled: data.reset_email_enabled,
        invitation_enabled: data.invitation_enabled,
        invitation_available: data.invitation_available,
        passkeys_enabled: data.passkeys_enabled,
        allow_username_sign_in: data.allow_username_sign_in,
        password_policy: decodePasswordPolicy(data.password_policy),
      } satisfies AuthOptions
    },
    signal,
    'no-store',
  )
}

export async function register(input: RegisterInput) {
  await mutate('/register', { ...input }, [201])
}
export async function forgotPassword(input: ForgotPasswordInput) {
  await mutate('/forgot-password', { ...input }, [202])
}
export async function resetPassword(input: ResetPasswordInput) {
  await mutate('/reset-password', { ...input }, [204])
}

export async function disableTotp() {
  await sessionMutation(
    '/api/v1/auth/user/two-factor-authentication',
    'DELETE',
    undefined,
    [204],
  )
}
export async function regenerateRecoveryCodes(): Promise<RecoveryCodeRotationCandidate> {
  const data = await readJson(
    await mutate('/user/two-factor-recovery-codes', undefined, [200]),
  )
  if (
    !isRecord(data) ||
    typeof data.candidate_id !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      data.candidate_id,
    ) ||
    typeof data.expires_at !== 'string' ||
    !Number.isFinite(Date.parse(data.expires_at)) ||
    !Array.isArray(data.codes) ||
    data.codes.length !== 8 ||
    !data.codes.every((code) => typeof code === 'string' && code.length > 0) ||
    new Set(data.codes).size !== data.codes.length
  )
    throw new ApiResponseError('Invalid pending recovery code response')
  return {
    candidate_id: data.candidate_id,
    expires_at: data.expires_at,
    codes: data.codes,
  }
}

export async function finishRecoveryCodeRotation(candidateId: string) {
  const input: RecoveryCodeRotationInput = { candidate_id: candidateId }
  await mutate('/user/two-factor-recovery-codes/finish', { ...input }, [204])
}

export async function cancelRecoveryCodeRotation(candidateId: string) {
  const input: RecoveryCodeRotationInput = { candidate_id: candidateId }
  await sessionMutation(
    '/api/v1/auth/user/two-factor-recovery-codes/pending',
    'DELETE',
    { ...input },
    [204],
  )
}
