import type { ApplicationManagementSettings } from '@/services/api/generated/applicationManagementSettings'
import type { BrandImages } from '../components/brand-assets'

type Settings = ApplicationManagementSettings
const reviewedFields = {
  identity: ['name', 'tagline'],
  uploads: ['branding_upload_enabled'],
  support: ['support_email', 'support_phone'],
  language: ['default_locale', 'locale_locked'],
  timezone: ['default_timezone', 'timezone_locked'],
  appearance: ['default_appearance'],
  profileCover: ['profile_cover_upload_enabled'],
  colors: ['palette'],
} as const satisfies Record<string, readonly (keyof Settings)[]>

export type ApplicationReviewField =
  keyof typeof reviewedFields | 'logo' | 'artwork'

export function applicationSettingsChanges(
  current: Settings,
  draft: Settings,
  images: BrandImages,
): ApplicationReviewField[] {
  const changes: ApplicationReviewField[] = []
  for (const [group, fields] of Object.entries(reviewedFields)) {
    if (
      fields.some(
        (field) =>
          JSON.stringify(current[field]) !== JSON.stringify(draft[field]),
      )
    ) {
      changes.push(group as keyof typeof reviewedFields)
    }
  }
  for (const kind of ['logo', 'artwork'] as const) {
    if (
      images[kind] !== undefined &&
      (images[kind] !== null || current.brand[kind] !== null)
    ) {
      changes.push(kind)
    }
  }
  return changes
}
