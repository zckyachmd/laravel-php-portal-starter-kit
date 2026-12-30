import assert from 'node:assert/strict'
import { test } from 'node:test'
import { notificationAction } from '../src/features/account/api/notification-action-state.ts'

test('notification row chooses a single registered action under current admission', () => {
  const exportNotice = {
    type: 'account.export_ready' as const,
    download_available: true,
  }
  assert.equal(notificationAction(exportNotice, true), 'download')
  assert.equal(notificationAction(exportNotice, false), 'unavailable')
  assert.equal(
    notificationAction({ ...exportNotice, download_available: false }, true),
    'unavailable',
  )
  assert.equal(
    notificationAction({ type: 'account.export_ready' }, true),
    'unavailable',
  )
  for (const type of [
    'account.authenticator_activated',
    'account.recovery_codes_replaced',
    'account.authenticator_reset_by_admin',
    'account.passkeys_removed_by_admin',
    'account.password_changed',
  ] as const) {
    assert.equal(notificationAction({ type }, true), 'security')
    assert.equal(notificationAction({ type }, false), 'unavailable')
  }
  assert.equal(
    notificationAction({ type: 'account.push_test' }, true),
    'acknowledge',
  )
  assert.equal(
    notificationAction({ type: 'account.push_test' }, false),
    'unavailable',
  )
})
