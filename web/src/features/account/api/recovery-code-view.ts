import {
  ApiResponseError,
  assertPortalPrefix,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { RecoveryCodeViewInput } from '@/services/api/generated/recoveryCodeViewInput'
import type { RecoveryCodeViewResult } from '@/services/api/generated/recoveryCodeViewResult'

export function decodeRecoveryCodeView(value: unknown): RecoveryCodeViewResult {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('codes' in value) ||
    !Array.isArray(value.codes) ||
    value.codes.length > 20 ||
    !value.codes.every(
      (code: unknown) =>
        typeof code === 'string' &&
        code.length > 0 &&
        code.length <= 128 &&
        !code.includes('\r') &&
        !code.includes('\n') &&
        !code.includes('\0'),
    ) ||
    new Set(value.codes).size !== value.codes.length
  )
    throw new ApiResponseError('Invalid recovery code response')
  return { codes: value.codes as string[] }
}

export async function viewRecoveryCodes(input: RecoveryCodeViewInput) {
  const response = await sessionMutation(
    '/api/v1/account/recovery-codes/view',
    'POST',
    { current_password: input.current_password },
    [200],
  )
  assertPortalPrefix(response)
  if (
    !response.headers
      .get('Cache-Control')
      ?.split(',')
      .some((part) => part.trim().toLowerCase() === 'no-store') ||
    response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !==
      'application/json'
  )
    throw new ApiResponseError('Invalid sensitive recovery response')
  let body: unknown
  try {
    body = await response.json()
  } catch {
    throw new ApiResponseError('Invalid recovery code response')
  }
  return decodeRecoveryCodeView(body)
}
