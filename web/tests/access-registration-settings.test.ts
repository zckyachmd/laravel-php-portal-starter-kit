import test from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeAccessRegistrationSettings,
  updateAccessDraft,
  accessPolicyConflict,
} from '../src/features/settings/api/access-registration-settings-client.ts'
import { recoveryAvailability } from '../src/features/auth/api/recovery-availability.ts'

const baseline = {
  registration_enabled: true,
  forgot_password_enabled: true,
  reset_email_enabled: true,
  invitation_enabled: false,
  version: 1,
}
test('decodes configured invitation policy without inventing operation availability or role state', () => {
  assert.deepEqual(decodeAccessRegistrationSettings(baseline), baseline)
  assert.throws(() =>
    decodeAccessRegistrationSettings({
      ...baseline,
      reset_email_enabled: 'false',
    }),
  )
  assert.throws(() =>
    decodeAccessRegistrationSettings({ ...baseline, version: 0 }),
  )
  assert.throws(() =>
    decodeAccessRegistrationSettings({
      ...baseline,
      invitation_enabled: 'true',
    }),
  )
  assert.equal(
    updateAccessDraft(null, baseline, 'registration_enabled', false)
      ?.invitation_enabled,
    false,
  )
})
test('preserves one revision for all changes and only discards an identical draft', () => {
  const first = updateAccessDraft(null, baseline, 'registration_enabled', false)
  const second = updateAccessDraft(
    first,
    baseline,
    'reset_email_enabled',
    false,
  )
  assert.deepEqual(second, {
    ...baseline,
    registration_enabled: false,
    reset_email_enabled: false,
  })
  assert.equal(accessPolicyConflict(second, { ...baseline, version: 2 }), true)
  assert.equal(
    updateAccessDraft(first, baseline, 'registration_enabled', true),
    null,
  )
})
test('invitation toggle is an independent draft and contributes to dirty state', () => {
  const invitation = updateAccessDraft(
    null,
    baseline,
    'invitation_enabled',
    true,
  )
  assert.deepEqual(invitation, { ...baseline, invitation_enabled: true })
  assert.equal(
    updateAccessDraft(invitation, baseline, 'invitation_enabled', false),
    null,
  )
  const registration = updateAccessDraft(
    invitation,
    baseline,
    'registration_enabled',
    false,
  )
  assert.deepEqual(registration, {
    ...baseline,
    invitation_enabled: true,
    registration_enabled: false,
  })
})
test('recovery initiation requires both flags; existing link redemption requires only reset email', () => {
  const live = {
    isFetching: false,
    isError: false,
    data: { forgot_password_enabled: false, reset_email_enabled: true },
  }
  assert.equal(recoveryAvailability(live, 'request'), 'closed')
  assert.equal(recoveryAvailability(live, 'redeem'), 'open')
  assert.equal(
    recoveryAvailability(
      { ...live, data: { ...live.data, reset_email_enabled: false } },
      'redeem',
    ),
    'closed',
  )
  assert.equal(
    recoveryAvailability({ ...live, isFetching: true }, 'redeem'),
    'pending',
  )
  assert.equal(
    recoveryAvailability({ ...live, isError: true }, 'request'),
    'error',
  )
  assert.equal(
    recoveryAvailability({ isFetching: false, isError: false }, 'request'),
    'pending',
  )
})
