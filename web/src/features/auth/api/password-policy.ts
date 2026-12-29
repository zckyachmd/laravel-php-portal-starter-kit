import type { PasswordPolicy } from '@/services/api/generated/passwordPolicy'
import { ApiResponseError } from '../../../services/api/client.ts'
export function decodePasswordPolicy(value: unknown): PasswordPolicy {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ApiResponseError('Invalid password policy')
  const {
    password_min_length,
    password_max_bytes,
    password_require_uppercase,
    password_require_lowercase,
    password_require_digit,
    password_require_symbol,
  } = value as Record<string, unknown>
  if (
    typeof password_min_length !== 'number' ||
    !Number.isInteger(password_min_length) ||
    password_min_length < 12 ||
    password_min_length > 64 ||
    password_max_bytes !== 72 ||
    typeof password_require_uppercase !== 'boolean' ||
    typeof password_require_lowercase !== 'boolean' ||
    typeof password_require_digit !== 'boolean' ||
    typeof password_require_symbol !== 'boolean'
  )
    throw new ApiResponseError('Invalid password policy')
  return {
    password_min_length,
    password_max_bytes,
    password_require_uppercase,
    password_require_lowercase,
    password_require_digit,
    password_require_symbol,
  }
}
export function validPolicyPassword(
  value: string,
  policy: PasswordPolicy | undefined,
): boolean {
  return (
    !!policy &&
    Array.from(value).length >= policy.password_min_length &&
    new TextEncoder().encode(value).length <= policy.password_max_bytes &&
    !value.includes('\0') &&
    (!policy.password_require_uppercase || /\p{Lu}/u.test(value)) &&
    (!policy.password_require_lowercase || /\p{Ll}/u.test(value)) &&
    (!policy.password_require_digit || /\p{Nd}/u.test(value)) &&
    (!policy.password_require_symbol || /[\p{P}\p{S}]/u.test(value))
  )
}
export function passwordPolicyHint(
  policy: PasswordPolicy | undefined,
  t: (en: string, id: string) => string,
) {
  if (!policy)
    return t(
      'Password requirements are loading or unavailable.',
      'Persyaratan kata sandi sedang dimuat atau tidak tersedia.',
    )
  const rules = [
    policy.password_require_uppercase && t('uppercase letter', 'huruf kapital'),
    policy.password_require_lowercase && t('lowercase letter', 'huruf kecil'),
    policy.password_require_digit && t('number', 'angka'),
    policy.password_require_symbol && t('symbol', 'simbol'),
  ].filter(Boolean)
  return (
    t('At least ', 'Minimal ') +
    policy.password_min_length +
    t(
      ' characters, up to 72 UTF-8 bytes.',
      ' karakter, maksimal 72 byte UTF-8.',
    ) +
    (rules.length
      ? ' ' + t('Include: ', 'Sertakan: ') + rules.join(', ') + '.'
      : '')
  )
}
