import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { OperationsSettings } from '@/services/api/generated/operationsSettings'
import type { OperationsSettingsInput } from '@/services/api/generated/operationsSettingsInput'
const path = '/api/v1/settings/operations'
export function decodeOperationsSettings(value: unknown): OperationsSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ApiResponseError('Invalid operations settings')
  const {
    analytics_enabled,
    analytics_retention_days,
    activity_visibility_days,
    audit_visibility_days,
    exports_enabled,
    export_expiry_hours,
    version,
    exports_capable,
    exports_available,
  } = value as Record<string, unknown>
  const integer = (v: unknown, max: number): v is number =>
    typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= max
  if (
    typeof analytics_enabled !== 'boolean' ||
    !integer(analytics_retention_days, 90) ||
    !integer(activity_visibility_days, 90) ||
    !integer(audit_visibility_days, 365) ||
    typeof exports_enabled !== 'boolean' ||
    !integer(export_expiry_hours, 24) ||
    !integer(version, Number.MAX_SAFE_INTEGER - 1) ||
    typeof exports_capable !== 'boolean' ||
    typeof exports_available !== 'boolean' ||
    exports_available !== (exports_enabled && exports_capable)
  )
    throw new ApiResponseError('Invalid operations settings')
  return {
    analytics_enabled,
    analytics_retention_days,
    activity_visibility_days,
    audit_visibility_days,
    exports_enabled,
    export_expiry_hours,
    version,
    exports_capable,
    exports_available,
  }
}
export function getOperationsSettings(signal?: AbortSignal) {
  return getJson(path, decodeOperationsSettings, signal, 'no-store')
}
export async function updateOperationsSettings(input: OperationsSettingsInput) {
  const response = await sessionMutation(path, 'PATCH', { ...input }, [200])
  assertPortalPrefix(response)
  return decodeOperationsSettings(await response.json())
}
