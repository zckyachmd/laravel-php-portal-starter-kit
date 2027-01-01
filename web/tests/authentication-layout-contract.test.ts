import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = (path: string) =>
  readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('authentication settings use independent responsive stacks in the approved mobile order', () => {
  const columns = source('components/shared/policy-columns.tsx')
  assert.match(columns, /items-start gap-5 lg:grid-cols-2/)
  assert.equal((columns.match(/grid min-w-0 gap-5/g) ?? []).length, 2)
  const fields = source(
    'features/settings/components/security-policy-fields.tsx',
  )
  for (const section of ['password', 'username', 'passkeys'])
    assert.equal(
      (fields.match(new RegExp('id="security-' + section + '"', 'g')) ?? [])
        .length,
      1,
    )
  assert.match(
    fields,
    /left=\{[\s\S]*?\{mfa\}[\s\S]*?id="security-password"[\s\S]*?'password-expiry'[\s\S]*?right=\{[\s\S]*?id="security-username"[\s\S]*?id="security-passkeys"/,
  )
  assert.doesNotMatch(fields, /xl:col-span|items-stretch/)
})

test('registration and recovery use the same layout, preserving draft and proof controls', () => {
  const access = source(
    'features/settings/pages/access-registration-settings-page.tsx',
  )
  assert.match(
    access,
    /<PolicyColumns[\s\S]*?left=\{[\s\S]*?right=\{[\s\S]*?<RegistrationDefaultAccessCard[\s\S]*?otherDraft=\{dirty\}[\s\S]*?Audit & authorization/,
  )
  assert.match(
    access,
    /await confirmPassword\(password\)[\s\S]*?updateAccessRegistrationSettings\(submitted\)/,
  )
  assert.match(
    access,
    /disablingInvitations[\s\S]*?Pending invitations will be invalidated/,
  )
  assert.match(
    access,
    /!viewValue.reset_email_enabled[\s\S]*?The forgot password page will be unavailable/,
  )
  const defaults = source(
    'features/settings/components/registration-default-access-card.tsx',
  )
  assert.match(defaults, /disabled=\{otherDraft\}/)
  assert.match(defaults, /<DialogContent size="md" layout="scroll">/)
  assert.match(defaults, /authorityReady=\{ready && validDraft && dirty\}/)
})

test('settings loading anatomy matches independent security, registration, and recovery cards', () => {
  const skeleton = source('components/shared/page-loading-skeleton.tsx')
  const security = skeleton
    .split("variant === 'security'")[1]
    .split("variant === 'operations'")[0]
  assert.equal((security.match(/<Panel>/g) ?? []).length, 4)
  assert.match(security, /<PolicyColumns[\s\S]*?left=\{[\s\S]*?right=\{/)
  assert.match(skeleton, /right=\{[\s\S]*?variant === 'registration'/)
})
