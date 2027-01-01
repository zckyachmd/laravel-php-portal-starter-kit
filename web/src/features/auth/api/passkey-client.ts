import { ApiHttpError, ApiResponseError } from '../../../services/api/client.ts'
import { ensureCsrf } from '../../../services/api/session-mutation.ts'
import type { PasskeyRegistered } from '@/services/api/generated/passkeyRegistered'

export class PasskeyUnavailable extends Error {}
export class PasskeyCancelled extends Error {}
export class PasskeyAlreadyRegistered extends Error {}

export const passkeyRoutes = {
  login: {
    options: '/api/v1/auth/passkeys/login/options',
    submit: '/api/v1/auth/passkeys/login',
  },
  confirm: {
    options: '/api/v1/auth/passkeys/confirm/options',
    submit: '/api/v1/auth/passkeys/confirm',
  },
  register: {
    options: '/api/v1/auth/user/passkeys/options',
    submit: '/api/v1/auth/user/passkeys',
  },
} as const

export function browserPasskeysAvailable() {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof window.PublicKeyCredential === 'function' &&
    typeof navigator.credentials?.get === 'function'
  )
}

async function withPasskeys<T>(
  operation: (sdk: typeof import('@laravel/passkeys')) => Promise<T>,
): Promise<T> {
  if (!browserPasskeysAvailable()) throw new PasskeyUnavailable()
  const sdk = await import('@laravel/passkeys')
  if (!sdk.Passkeys.isSupported()) throw new PasskeyUnavailable()
  await ensureCsrf()
  sdk.Passkeys.configure({
    fetch: {
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    },
  })
  try {
    return await operation(sdk)
  } catch (error) {
    if (error instanceof sdk.ServerError) throw new ApiHttpError(error.status)
    if (
      error instanceof sdk.UserCancelledError ||
      (error instanceof Error && error.name === 'AbortError')
    )
      throw new PasskeyCancelled()
    if (
      error instanceof sdk.NotSupportedError ||
      error instanceof sdk.InvalidDomainError
    )
      throw new PasskeyUnavailable()
    if (error instanceof sdk.PasskeyExistsError)
      throw new PasskeyAlreadyRegistered()
    throw new ApiResponseError('Passkey ceremony failed')
  }
}
export async function verifyPasskey(mode: 'login' | 'confirm') {
  const value = await withPasskeys((sdk) =>
    sdk.Passkeys.verify({ routes: passkeyRoutes[mode], remember: false }),
  )
  if (value.redirect !== '/')
    throw new ApiResponseError('Invalid passkey response')
}
export async function registerPasskey(name: string) {
  const value = await withPasskeys((sdk) =>
    sdk.Passkeys.register({ routes: passkeyRoutes.register, name }),
  )
  const result = value as unknown as PasskeyRegistered
  if (
    result.status !== 'passkey-registered' ||
    typeof result.id !== 'string' ||
    typeof result.name !== 'string'
  )
    throw new ApiResponseError('Invalid passkey registration response')
  return result
}
