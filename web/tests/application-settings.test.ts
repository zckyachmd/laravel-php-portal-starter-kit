import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultPalette } from '../src/features/settings/appearance/palette.ts'
import { decodeApplicationSettings } from '../src/features/settings/api/application-settings-client.ts'
const valid = {
  name: 'Portal',
  tagline: 'Member workspace',
  support_email: null,
  support_phone: null,
  palette: defaultPalette(),
  default_locale: 'en',
  default_timezone: 'Asia/Jakarta',
  default_appearance: 'system',
  locale_locked: false,
  timezone_locked: false,
  version: 1,
  brand: { logo: null, artwork: null, upload_available: true },
}
test('application presentation accepts only accurate typed defaults and locks', () => {
  assert.deepEqual(decodeApplicationSettings(valid), valid)
  for (const invalid of [
    { ...valid, locale_locked: 'false' },
    { ...valid, default_timezone: 'Invalid/Zone' },
    { ...valid, name: '' },
    { ...valid, support_email: 'javascript:alert(1)' },
    { ...valid, support_phone: 'tel:+12025550142' },
    { ...valid, support_phone: '+1 (202) 555-0142' },
    { ...valid, version: 0 },
    {
      ...valid,
      brand: {
        logo: 'javascript:alert(1)',
        artwork: null,
        upload_available: true,
      },
    },
  ])
    assert.throws(() => decodeApplicationSettings(invalid))
})
