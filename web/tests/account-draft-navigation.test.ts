import test from 'node:test'
import assert from 'node:assert/strict'
import { blocksAccountDraftNavigation } from '../src/features/account/components/account-draft-navigation.ts'

test('account drafts block departure only when unsaved edits would be lost', () => {
  for (const path of ['/account/preferences', '/account/profile/edit']) {
    assert.equal(blocksAccountDraftNavigation(false, path, '/dashboard'), false)
    assert.equal(blocksAccountDraftNavigation(true, path, path), false)
    assert.equal(
      blocksAccountDraftNavigation(true, path, '/account/security'),
      true,
    )
  }
})

test('required authentication transitions never wait for draft confirmation', () => {
  for (const next of [
    '/login',
    '/verify-email',
    '/two-factor-challenge',
    '/mfa-enrollment',
    '/mfa-recovery',
    '/passkey-challenge',
    '/access-required',
  ]) {
    assert.equal(
      blocksAccountDraftNavigation(true, '/account/preferences', next),
      false,
    )
  }
})
