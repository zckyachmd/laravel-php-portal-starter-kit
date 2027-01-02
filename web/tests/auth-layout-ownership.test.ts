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

test('cold, intermediate and settled auth use the same responsive card geometry', () => {
  const read = (path: string) =>
    readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')
  const pending = read('features/auth/components/auth-pending-frame.tsx')
  const settled = read(layout)
  const surface = read('features/auth/components/auth-content-surface.tsx')
  const cold = read('app/cold-route-pending.tsx')
  assert.match(pending, /<AuthContentSurface/)
  assert.match(settled, /<AuthContentSurface/)
  assert.match(
    pending,
    /authFrameClass\(geometry\.split, geometry\.intent, geometry\.gate\)/,
  )
  assert.match(cold, /<AuthPendingFrame pathname=\{pathname\} label=\{label\}/)
  assert.doesNotMatch(cold, /max-w-\[64rem\]/)
  assert.match(surface, /auth-review-split-card/)
  assert.match(surface, /max-w-\[420px\]/)
  assert.match(surface, /max-w-\[500px\]/)
})

test('login does not fetch account-scoped options before verified guest boundary but paints primary credentials independently of optional policy', () => {
  const boundary = readFileSync(
    new URL(
      '../src/features/auth/components/auth-session-boundary.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const login = readFileSync(
    new URL('../src/features/auth/pages/auth-pages.tsx', import.meta.url),
    'utf8',
  )
  assert.match(
    boundary,
    /useAuthOptions\(\{[\s\S]*?enabled:\s*boundaryReady &&\s*!authoritativeFailure &&\s*query\.data\?\.state === 'guest' &&\s*pathname === '\/login'/,
  )
  assert.match(login, /useAuthOptions\(\{ refetchOnMount: false \}\)/)
  assert.doesNotMatch(
    login,
    /if \(options\.isPending\)[\s\S]*?<AuthScreenLoading/,
  )
  assert.match(
    login,
    /type=\{!policyKnown \|\| usernameSignIn \? 'text' : 'email'\}/,
  )
  assert.match(login, /recoveryPolicy === 'open' \?/)
  const read = (path: string) =>
    readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')
  assert.doesNotMatch(
    read('components/shared/auth-screen-loading.tsx'),
    /<Skeleton/,
  )
  assert.doesNotMatch(
    read('features/auth/components/auth-pending-frame.tsx'),
    /<Skeleton/,
  )
  assert.match(
    read('components/shared/auth-screen-loading.tsx'),
    /role="status"/,
  )
})
