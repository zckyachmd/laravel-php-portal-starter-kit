import { decodePalette } from '../appearance/palette.ts'
import { canonicalSupportPhone } from './support-phone.ts'
import { useQuery } from '@tanstack/react-query'
import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { ApplicationSettingsInputBrandImages } from '@/services/api/generated/applicationSettingsInputBrandImages'
import type { ApplicationManagementSettings } from '@/services/api/generated/applicationManagementSettings'
import type { ApplicationSettings } from '@/services/api/generated/applicationSettings'

export const applicationDescriptorKey = ['application', 'presentation'] as const

function validTimezone(value: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}
export function decodeApplicationSettings(value: unknown): ApplicationSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ApiResponseError('Invalid application settings')
  const data = value as Record<string, unknown>
  const palette = decodePalette(data.palette)
  const brand = data.brand as Record<string, unknown> | null
  const revision = (value: unknown): value is string | null =>
    value === null ||
    (typeof value === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value,
      ))

  if (
    !palette ||
    !brand ||
    !revision(brand.logo) ||
    !revision(brand.artwork) ||
    typeof brand.upload_available !== 'boolean' ||
    typeof data.name !== 'string' ||
    !data.name.trim() ||
    data.name.length > 100 ||
    typeof data.tagline !== 'string' ||
    data.tagline.length > 160 ||
    !(
      data.support_email === null ||
      (typeof data.support_email === 'string' &&
        /^[^\s@]+@[^\s@]+$/.test(data.support_email))
    ) ||
    !(
      data.support_phone === null || canonicalSupportPhone(data.support_phone)
    ) ||
    (data.default_locale !== 'en' && data.default_locale !== 'id') ||
    typeof data.default_timezone !== 'string' ||
    !validTimezone(data.default_timezone) ||
    (data.default_appearance !== 'system' &&
      data.default_appearance !== 'light' &&
      data.default_appearance !== 'dark') ||
    typeof data.locale_locked !== 'boolean' ||
    typeof data.timezone_locked !== 'boolean' ||
    typeof data.version !== 'number' ||
    !Number.isSafeInteger(data.version) ||
    data.version < 1 ||
    data.version > Number.MAX_SAFE_INTEGER - 1
  )
    throw new ApiResponseError('Invalid application settings')
  return {
    name: data.name,
    palette,
    tagline: data.tagline,
    support_email: data.support_email,
    support_phone: data.support_phone,
    default_locale: data.default_locale,
    default_timezone: data.default_timezone,
    default_appearance: data.default_appearance,
    locale_locked: data.locale_locked,
    timezone_locked: data.timezone_locked,
    version: data.version,
    brand: {
      logo: brand.logo,
      artwork: brand.artwork,
      upload_available: brand.upload_available,
    },
  }
}

export function getApplicationDescriptor(signal?: AbortSignal) {
  return getJson(
    '/api/v1/application',
    decodeApplicationSettings,
    signal,
    'no-store',
  )
}
export function useApplicationDescriptor(watch = false) {
  return useQuery({
    queryKey: applicationDescriptorKey,
    queryFn: ({ signal }) => getApplicationDescriptor(signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchInterval: watch ? 15_000 : false,
    refetchIntervalInBackground: false,
  })
}
const path = '/api/v1/settings/application' as const
export function getApplicationSettings(signal?: AbortSignal) {
  return getJson(path, decodeApplicationManagementSettings, signal, 'no-store')
}
export async function updateApplicationSettings(
  input: ApplicationManagementSettings,
  images?: ApplicationSettingsInputBrandImages,
) {
  const {
    brand: _brand,
    branding_upload_capable: _branding,
    profile_cover_upload_capable: _cover,
    profile_cover_upload_available: _available,
    ...fields
  } = input
  const response = await sessionMutation(
    path,
    'PATCH',
    { ...fields, ...(images ? { brand_images: images } : {}) },
    [200],
  )
  assertPortalPrefix(response)
  return decodeApplicationManagementSettings(await response.json())
}

export function decodeApplicationManagementSettings(
  value: unknown,
): ApplicationManagementSettings {
  const base = decodeApplicationSettings(value)
  const fields = value as Record<string, unknown>
  const {
    branding_upload_enabled,
    branding_upload_capable,
    profile_cover_upload_enabled,
    profile_cover_upload_capable,
    profile_cover_upload_available,
  } = fields
  if (
    typeof branding_upload_enabled !== 'boolean' ||
    typeof branding_upload_capable !== 'boolean' ||
    typeof profile_cover_upload_enabled !== 'boolean' ||
    typeof profile_cover_upload_capable !== 'boolean' ||
    typeof profile_cover_upload_available !== 'boolean' ||
    base.brand.upload_available !==
      (branding_upload_enabled && branding_upload_capable) ||
    profile_cover_upload_available !==
      (profile_cover_upload_enabled && profile_cover_upload_capable)
  )
    throw new ApiResponseError('Invalid application policy')
  return {
    ...base,
    branding_upload_enabled,
    branding_upload_capable,
    profile_cover_upload_enabled,
    profile_cover_upload_capable,
    profile_cover_upload_available,
  }
}
