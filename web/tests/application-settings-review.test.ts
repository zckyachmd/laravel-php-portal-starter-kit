import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applicationSettingsChanges } from '../src/features/settings/api/application-settings-review.ts'
import { defaultPalette } from '../src/features/settings/appearance/palette.ts'
import type { ApplicationManagementSettings } from '../src/services/api/generated/applicationManagementSettings.ts'

const current: ApplicationManagementSettings = {
  name: 'Portal',
  tagline: '',
  support_email: null,
  support_phone: null,
  default_locale: 'en',
  default_timezone: 'Asia/Jakarta',
  default_appearance: 'system',
  locale_locked: false,
  timezone_locked: false,
  version: 1,
  brand: { logo: null, artwork: null, upload_available: true },
  palette: defaultPalette(),
  branding_upload_enabled: true,
  branding_upload_capable: true,
  profile_cover_upload_enabled: true,
  profile_cover_upload_capable: true,
  profile_cover_upload_available: true,
}

test('application review reveals only changed setting labels, not field values or image data', () => {
  const draft = {
    ...current,
    palette: defaultPalette('mist'),
    support_email: 'private@example.test',
    locale_locked: true,
  }
  const labels = applicationSettingsChanges(current, draft, {
    artwork: 'base64-image',
  })
  assert.deepEqual(labels, ['support', 'language', 'colors', 'artwork'])
  assert.ok(!JSON.stringify(labels).includes('private'))
  assert.ok(!JSON.stringify(labels).includes('base64'))
})
test('application review ignores unchanged or server-owned fields and absent images', () => {
  assert.deepEqual(
    applicationSettingsChanges(
      current,
      { ...current, version: 2 },
      { logo: null },
    ),
    [],
  )
  assert.deepEqual(
    applicationSettingsChanges(
      { ...current, brand: { ...current.brand, logo: 'revision' } },
      current,
      { logo: null },
    ),
    ['logo'],
  )
})
