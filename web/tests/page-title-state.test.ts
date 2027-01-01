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
  for (const code of [...Array.from({ length: 32 }, (_, i) => i), 127]) {
    assert.equal(
      validBrandTitleHint('a' + String.fromCharCode(code) + 'b'),
      null,
    )
  }
  assert.equal(validBrandTitleHint('A😀 é'), 'A😀 é')
  assert.equal(validBrandTitleHint({ name: 'Portal' }), null)
})

test('Announcements titles are localized for canonical routes', () => {
  for (const path of [
    '/announcements',
    '/workspace/private-id/announcements',
  ]) {
    assert.equal(pageTitle(path, {}, 'en', 'Portal'), 'Announcements · Portal')
    assert.equal(pageTitle(path, {}, 'id', 'Portal'), 'Pengumuman · Portal')
  }
  for (const path of [
    '/announcements/manage',
    '/workspace/private-id/announcements/manage',
  ]) {
    assert.equal(pageTitle(path, {}, 'en', 'Portal'), 'Announcements · Portal')
    assert.equal(pageTitle(path, {}, 'id', 'Portal'), 'Pengumuman · Portal')
  }
  assert.equal(
    pageTitle('/settings/modules/announcements', {}, 'en', 'Portal'),
    'Settings / Modules / Announcements · Portal',
  )
  assert.equal(
    pageTitle('/settings/modules/announcements', {}, 'id', 'Portal'),
    'Pengaturan / Modul / Pengumuman · Portal',
  )
})

test('dedicated announcement editor document titles distinguish create and edit in both scopes; no dedicated management view page', () => {
  for (const root of [
    '/announcements/manage',
    '/workspace/private-id/announcements/manage',
  ]) {
    assert.equal(
      pageTitle(root + '/create', {}, 'en', 'Portal'),
      'Create announcement · Portal',
    )
    assert.equal(
      pageTitle(root + '/create', {}, 'id', 'Portal'),
      'Buat pengumuman · Portal',
    )
    assert.equal(
      pageTitle(root + '/private-id/edit', {}, 'en', 'Portal'),
      'Edit announcement · Portal',
    )
    assert.equal(
      pageTitle(root + '/private-id/edit', {}, 'id', 'Portal'),
      'Edit pengumuman · Portal',
    )
    assert.equal(
      pageTitle(root + '/private-id', {}, 'en', 'Portal'),
      'Page not found · Portal',
    )
  }
})
