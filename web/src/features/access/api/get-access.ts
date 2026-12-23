import { ApiResponseError, getJson } from '../../../services/api/client.ts'
import type { PortalAccess } from '../../../services/api/generated/portalAccess.ts'
export function decodeAccess(value: unknown): PortalAccess {
  if (
    !(
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      'capabilities' in value
    ) ||
    !Array.isArray(value.capabilities) ||
    !value.capabilities.every((item) => typeof item === 'string') ||
    !value.capabilities.includes('admin.console.enter')
  )
    throw new ApiResponseError('Invalid access response')
  return { capabilities: value.capabilities }
}

export function getAccess(signal?: AbortSignal) {
  return getJson('/api/v1/access', decodeAccess, signal, 'no-store')
}
