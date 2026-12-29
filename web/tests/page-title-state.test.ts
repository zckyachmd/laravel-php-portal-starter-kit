import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pageTitle } from '../src/app/page-title-state.ts'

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
