import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
function layoutTags(path: string, component: string) {
  const source = readFileSync(
    new URL(`../src/${path}`, import.meta.url),
    'utf8',
  )
  const start = source.indexOf(`function ${component}(`)
  assert.ok(start >= 0, component)
  const remaining = source.slice(start)
  const next = remaining.slice(1).search(/\n(?:export )?function /)
  const body = remaining.slice(0, next === -1 ? undefined : next + 1)
  return [
    ...body.matchAll(
      /<(AuthLayout|AuthFrame|AuthContent|AuthHeader|AuthFooter)(?=[\s/>])/g,
    ),
  ].map((match) => match[1])
}

const layout = 'features/auth/components/auth-layout.tsx'
const auth = 'features/auth/pages/auth-pages.tsx'
const recovery = 'features/auth/pages/recovery-pages.tsx'

test('guest route children render content only, with one boundary-owned chrome', () => {
  for (const [path, name] of [
    [auth, 'LoginPage'],
    [recovery, 'RegisterPage'],
    [recovery, 'ForgotPasswordPage'],
    [recovery, 'ResetPasswordPage'],
  ]) {
    const tags = layoutTags(path, name)
    assert.ok(
      tags.length > 0 && tags.every((tag) => tag === 'AuthContent'),
      name,
    )
  }
  assert.deepEqual(layoutTags(layout, 'GuestAuthFrame'), ['AuthFrame'])
  assert.deepEqual(layoutTags(layout, 'AuthFrame'), [
    'AuthHeader',
    'AuthFooter',
  ])
  assert.deepEqual(layoutTags(layout, 'AuthLayout'), [
    'AuthFrame',
    'AuthContent',
  ])
})

test('standalone restricted flows and Help own one frame without manual chrome', () => {
  for (const [path, name] of [
    [auth, 'ChallengePage'],
    [auth, 'VerificationPage'],
    ['features/auth/pages/mfa-page.tsx', 'MfaEnrollmentPage'],
    ['features/auth/pages/mfa-page.tsx', 'RecoveryCodesPage'],
    ['features/auth/pages/required-password-page.tsx', 'RequiredPasswordPage'],
    ['features/auth/pages/passkey-challenge-page.tsx', 'PasskeyChallengePage'],
    ['features/access/pages/access-required-page.tsx', 'AccessRequiredPage'],
    ['features/invitations/pages/invitation-page.tsx', 'InvitationPage'],
    ['features/auth/pages/help-page.tsx', 'HelpPage'],
  ]) {
    assert.deepEqual(layoutTags(path, name), ['AuthLayout'], name)
  }
})
