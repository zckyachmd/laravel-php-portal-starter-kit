import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  decodePasswordPolicy,
  validPolicyPassword,
} from '../src/features/auth/api/password-policy.ts'
import {
  decodeUsernamePolicy,
  validPolicyUsername,
} from '../src/features/account/api/username-policy.ts'
import { decodeOperationsSettings } from '../src/features/settings/api/operations-settings-client.ts'
test('new password criteria use server descriptor, all declared requirements, bounded UTF-8 and NUL validation', () => {
  const policy = decodePasswordPolicy({
    password_min_length: 16,
    password_max_bytes: 72,
    password_require_uppercase: true,
    password_require_lowercase: true,
    password_require_digit: true,
    password_require_symbol: true,
  })
  assert.equal(validPolicyPassword('SyntheticGood!42', policy), true)
  assert.equal(validPolicyPassword('syntheticgood!42', policy), false)
  assert.equal(validPolicyPassword('SyntheticGoodxyz', policy), false)
  assert.equal(validPolicyPassword('SyntheticGood!42\0', policy), false)
  assert.equal(
    validPolicyPassword('SyntheticGood!42' + '😀'.repeat(20), policy),
    false,
  )
  assert.equal(validPolicyPassword('SyntheticGood!42', undefined), false)
  const eight = decodePasswordPolicy({ ...policy, password_min_length: 8 })
  assert.equal(validPolicyPassword('Abcd!123', eight), true)
  assert.equal(validPolicyPassword('Abcd!12', eight), false)
  assert.throws(() =>
    decodePasswordPolicy({ ...policy, password_min_length: 7 }),
  )
})
test('username edit policy validates only configured bounded separators, without renaming existing records', () => {
  const policy = decodeUsernamePolicy({
    allow_username_edit: true,
    username_pattern: 'custom',
    username_min_length: 5,
    username_max_length: 20,
    username_allowed_separators: ['underscore'],
  })
  assert.equal(validPolicyUsername('hello_world', policy), true)
  assert.equal(validPolicyUsername('hello-world', policy), false)
  assert.equal(validPolicyUsername('helo', policy), false)
  assert.equal(validPolicyUsername('_hello', policy), false)
  assert.throws(() =>
    decodeUsernamePolicy({
      ...policy,
      username_allowed_separators: ['underscore', 'underscore'],
    }),
  )
})
test('operations decoder requires safe revision and policy-capability distinction', () => {
  const policy = {
    analytics_enabled: false,
    analytics_retention_days: 90,
    activity_visibility_days: 90,
    audit_visibility_days: 365,
    exports_enabled: true,
    export_expiry_hours: 24,
    version: 1,
    exports_capable: false,
    exports_available: false,
  }
  assert.deepEqual(decodeOperationsSettings(policy), policy)
  assert.throws(() =>
    decodeOperationsSettings({ ...policy, exports_available: true }),
  )
  assert.throws(() =>
    decodeOperationsSettings({ ...policy, analytics_retention_days: 91 }),
  )
  assert.throws(() => decodeOperationsSettings({ ...policy, version: 0 }))
})
