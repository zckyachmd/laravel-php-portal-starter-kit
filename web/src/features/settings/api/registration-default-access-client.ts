import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { RegistrationDefaultAccess } from '@/services/api/generated/registrationDefaultAccess'
import type { RegistrationDefaultAccessInput } from '@/services/api/generated/registrationDefaultAccessInput'
import type { RegistrationDefaultAccessTargets } from '@/services/api/generated/registrationDefaultAccessTargets'

const path = '/api/v1/settings/access-registration/default-access' as const
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const id = (value: unknown): value is string =>
  typeof value === 'string' &&
  (uuid.test(value) || /^[1-9][0-9]{0,18}$/.test(value))
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function option(value: unknown) {
  return (
    record(value) &&
    id(value.id) &&
    typeof value.name === 'string' &&
    !!value.name.trim() &&
    Array.isArray(value.permissions) &&
    value.permissions.every(
      (permission) =>
        permission === 'admin.console.enter' ||
        permission === 'team.members.view',
    ) &&
    new Set(value.permissions).size === value.permissions.length
  )
}

export function decodeDefaultAccess(value: unknown): RegistrationDefaultAccess {
  if (
    !record(value) ||
    typeof value.enabled !== 'boolean' ||
    typeof value.can_manage !== 'boolean' ||
    typeof value.stale !== 'boolean' ||
    typeof value.requires_mfa !== 'boolean' ||
    typeof value.version !== 'number' ||
    !Number.isSafeInteger(value.version) ||
    value.version < 1 ||
    value.version > 9007199254740990 ||
    (value.mode !== 'app' && value.mode !== 'team') ||
    (value.team_id !== null &&
      (typeof value.team_id !== 'string' || !uuid.test(value.team_id))) ||
    (value.team_name !== null && typeof value.team_name !== 'string') ||
    !Array.isArray(value.roles) ||
    value.roles.length > 10 ||
    !value.roles.every(option) ||
    new Set(value.roles.map((role) => role.id)).size !== value.roles.length ||
    (value.mode === 'app' && value.team_id !== null) ||
    (!value.can_manage &&
      (value.team_id !== null ||
        value.team_name !== null ||
        value.roles.length !== 0 ||
        value.requires_mfa)) ||
    (!value.enabled &&
      (value.team_id !== null ||
        value.team_name !== null ||
        value.roles.length !== 0 ||
        value.requires_mfa ||
        value.stale))
  )
    throw new ApiResponseError('Invalid default access policy')
  return value as unknown as RegistrationDefaultAccess
}

export function decodeDefaultTargets(
  value: unknown,
): RegistrationDefaultAccessTargets {
  if (
    !record(value) ||
    typeof value.truncated !== 'boolean' ||
    !Array.isArray(value.items) ||
    value.items.length > 30 ||
    !value.items.every(
      (item) => option(item) && typeof item.requires_mfa === 'boolean',
    ) ||
    new Set(value.items.map((item) => item.id)).size !== value.items.length
  )
    throw new ApiResponseError('Invalid default access targets')
  return value as unknown as RegistrationDefaultAccessTargets
}

export function getDefaultAccess(signal?: AbortSignal) {
  return getJson(path, decodeDefaultAccess, signal, 'no-store')
}

export function getDefaultAccessTargets(
  team: string | null,
  search: string,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams()
  if (team) query.set('team_id', team)
  if (search.trim()) query.set('q', search.trim())
  return getJson(
    `${path}/targets?${query}`,
    decodeDefaultTargets,
    signal,
    'no-store',
  )
}

export async function updateDefaultAccess(
  input: RegistrationDefaultAccessInput,
) {
  const response = await sessionMutation(path, 'PATCH', { ...input }, [200])
  assertPortalPrefix(response)
  if (!response.headers.get('Content-Type')?.startsWith('application/json'))
    throw new ApiResponseError('Invalid default access response')
  return decodeDefaultAccess(await response.json())
}
