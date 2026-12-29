import { ApiHttpError } from '@/services/api/client'

export type AccountProofMethod = 'password' | 'passkey'
export function resolveAccountProofMethod(
  preferred: AccountProofMethod,
  password: boolean,
  passkey: boolean,
): AccountProofMethod | null {
  if (preferred === 'password' && password) return 'password'
  if (preferred === 'passkey' && passkey) return 'passkey'
  return password ? 'password' : passkey ? 'passkey' : null
}

export function isAccountPasswordProofError(error: unknown): boolean {
  return (
    error instanceof ApiHttpError &&
    error.status === 422 &&
    error.validationFields.includes('password')
  )
}
