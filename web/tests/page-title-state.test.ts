import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  pageTitle,
  resolveDocumentTitle,
  validBrandTitleHint,
} from '../src/app/page-title-state.ts'

test('localized titles use the committed page and application display name', () => {
  assert.equal(pageTitle('/login', {}, 'en', 'Example'), 'Sign in · Example')
  assert.equal(pageTitle('/roles', {}, 'id', 'Example'), 'Peran · Example')
  assert.equal(
    pageTitle('/settings/authentication', { tab: 'recovery' }, 'id', 'Example'),
    'Autentikasi / Pemulihan · Example',
  )
  assert.equal(
    pageTitle('/settings/authentication', { tab: 'mfa' }, 'en', 'Example'),
    'Authentication / Security · Example',
  )
})
test('titles do not expose account, team, token, or unknown path details', () => {
  assert.equal(
    pageTitle('/invitation', { invitation: 'secret' }, 'en', 'Portal'),
    'Invitation · Portal',
  )
  assert.equal(
    pageTitle('/teams/private-id', {}, 'en', 'Portal'),
    'Team details · Portal',
  )
  assert.equal(
    pageTitle('/workspace/private-id', {}, 'id', 'Portal'),
    'Ruang kerja tim · Portal',
  )
  assert.equal(
    pageTitle('/unknown/private-id', {}, 'en', 'Portal'),
    'Page not found · Portal',
  )
  assert.equal(
    pageTitle(
      '/settings/authentication',
      { tab: 'private-id' },
      'en',
      'Portal',
    ),
    'Authentication · Portal',
  )
})

test('document title waits for the committed route and branding, never a speculative default', () => {
  const route = { pathname: '/users', search: {} }
  assert.equal(
    resolveDocumentTitle(undefined, 'en', { name: 'Custom', failed: false }),
    null,
  )
  assert.equal(resolveDocumentTitle(route, 'en', { failed: false }), null)
  assert.equal(
    resolveDocumentTitle(route, 'en', { name: 'Custom', failed: false }),
    'Users · Custom',
  )
  assert.equal(
    resolveDocumentTitle(route, 'en', { name: 'Custom', failed: true }),
    'Users · Custom',
  )
  assert.equal(
    resolveDocumentTitle(route, 'id', { failed: true }),
    'Pengguna · Portal',
  )
})

test('cached public brand is bounded, trimmed and rejects control characters', () => {
  assert.equal(validBrandTitleHint(' Portal '), 'Portal')
  assert.equal(validBrandTitleHint('Custom Company'), 'Custom Company')
  assert.equal(validBrandTitleHint(''), null)
  assert.equal(validBrandTitleHint('x'.repeat(101)), null)
  assert.equal(validBrandTitleHint('a\nb'), null)
  assert.equal(validBrandTitleHint({ name: 'Portal' }), null)
})

test('Announcements display names are localized without changing the established routes', () => {
  for (const path of ['/news', '/workspace/private-id/news']) {
    assert.equal(pageTitle(path, {}, 'en', 'Portal'), 'Announcements · Portal')
    assert.equal(pageTitle(path, {}, 'id', 'Portal'), 'Pengumuman · Portal')
  }
  for (const path of ['/news/manage', '/workspace/private-id/news/manage']) {
    assert.equal(
      pageTitle(path, {}, 'en', 'Portal'),
      'Manage announcements · Portal',
    )
    assert.equal(
      pageTitle(path, {}, 'id', 'Portal'),
      'Kelola pengumuman · Portal',
    )
  }
  assert.equal(
    pageTitle('/settings/modules/news', {}, 'en', 'Portal'),
    'Settings / Modules / Announcements · Portal',
  )
  assert.equal(
    pageTitle('/settings/modules/news', {}, 'id', 'Portal'),
    'Pengaturan / Modul / Pengumuman · Portal',
  )
})
