import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  readInvitationLink,
  validInvitationCode,
  shouldRedirectBareInvitation,
  validateInvitationContinuation,
  hasInvitationContinuation,
} from '../src/features/invitations/api/invitation-link.ts'
import {
  decodeInvitationReview,
  invitationAvailable,
} from '../src/features/invitations/api/invitation-client.ts'

const code = 'A'.repeat(43)
const origin = 'https://example.test'

test('invitation captures only exact fragment and returns a secret-free path', () => {
  assert.deepEqual(
    readInvitationLink(`${origin}/portal/invitation#code=${code}`, '/portal'),
    {
      capture: { kind: 'code', code },
      cleanPath: '/portal/invitation',
    },
  )
  assert.deepEqual(
    readInvitationLink(`${origin}/invitation?code=${code}`, ''),
    {
      capture: { kind: 'invalid' },
      cleanPath: '/invitation',
    },
  )
  assert.deepEqual(readInvitationLink(`${origin}/invitation#code=short`, ''), {
    capture: { kind: 'invalid' },
    cleanPath: '/invitation',
  })
  assert.equal(
    readInvitationLink(`${origin}/login#code=${code}`, ''),
    undefined,
  )
  assert.equal(validInvitationCode(code), true)
  assert.equal(validInvitationCode('a'.repeat(42)), false)
})

test('only fixed ordinary gate continuation is recognized', () => {
  assert.deepEqual(validateInvitationContinuation({ invitation: 'continue' }), {
    invitation: 'continue',
  })
  assert.deepEqual(
    validateInvitationContinuation({ invitation: 'https://example.test' }),
    {},
  )
  assert.equal(
    hasInvitationContinuation('/login', { invitation: 'continue' }),
    true,
  )
  assert.equal(
    hasInvitationContinuation('/mfa-enrollment', { invitation: 'continue' }),
    true,
  )
  assert.equal(
    hasInvitationContinuation('/dashboard', { invitation: 'continue' }),
    false,
  )
  assert.equal(hasInvitationContinuation('/login', { invitation: code }), false)
})

test('invitation availability requires both authoritative flags and validates review metadata', () => {
  assert.equal(
    invitationAvailable({
      invitation_enabled: true,
      invitation_available: true,
    }),
    true,
  )
  assert.equal(invitationAvailable({ invitation_enabled: true }), false)
  assert.equal(
    invitationAvailable({
      invitation_enabled: true,
      invitation_available: false,
    }),
    false,
  )
  const invitation = {
    id: 'fixture-review',
    kind: 'personal',
    scope: 'app',
    team_name: null,
    role_name: 'Entry fixture',
    version: 1,
    expires_at: '2027-01-01T00:00:00Z',
  }
  assert.deepEqual(decodeInvitationReview({ invitation }), invitation)
  const teamJoin = {
    ...invitation,
    kind: 'join_code',
    scope: 'team',
    team_name: 'Fixture team',
  }
  assert.deepEqual(decodeInvitationReview({ invitation: teamJoin }), teamJoin)
  for (const patch of [
    { kind: 'join_code' },
    { kind: 'other' },
    { version: 0 },
    { version: 1.5 },
    { scope: 'other' },
    { team_name: 'Unexpected' },
    { expires_at: 'not-a-date' },
    { role_name: '' },
  ]) {
    assert.throws(() =>
      decodeInvitationReview({ invitation: { ...invitation, ...patch } }),
    )
  }
})

test('invitation review rendering and cancellation are scoped to the current request', () => {
  const page = readFileSync(
    new URL(
      '../src/features/invitations/pages/invitation-page.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(page, /const receiveIncoming = useEffectEvent/)
  assert.match(page, /handled.current = true\s+receiveIncoming\(incoming\)/)
  assert.match(
    page,
    /reviewResult.key === reviewRequestKey[\s\S]*?reviewResult.value[\s\S]*?state: 'loading'/,
  )
  assert.match(
    page,
    /if \(!controller.signal.aborted\)[\s\S]*?setReviewResult\(\{[\s\S]*?key: reviewRequestKey/,
  )
  assert.match(
    page,
    /return \(\) => controller.abort\(\)\s+\}, \[reviewRequestKey\]\)/,
  )
})

test('guest invitation entry uses one shared back action and avoids a decorative header icon', () => {
  const page = readFileSync(
    new URL(
      '../src/features/invitations/pages/invitation-page.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(
    page,
    /<BackAction disabled=\{busy\} onClick=\{cancel\}>[\s\S]*?Back to sign in[\s\S]*?Enter invitation code/,
  )
  assert.doesNotMatch(page, /Already have an account\?|<MailCheck/)
})

test('shared invitation back action is exported by the auth feature boundary', () => {
  const barrel = readFileSync(
    new URL('../src/features/auth/index.ts', import.meta.url),
    'utf8',
  )
  assert.match(
    barrel,
    /export\s*\{[^}]*BackAction[^}]*\}\s*from '\.\/components\/auth-layout'/,
  )
})

test('bare authenticated invitation entry returns to home but explicit and gate flows survive', () => {
  for (const state of ['authenticated', 'team_workspace']) {
    assert.equal(shouldRedirectBareInvitation(state, true, false), true)
    assert.equal(shouldRedirectBareInvitation(state, false, false), false)
    assert.equal(shouldRedirectBareInvitation(state, true, true), false)
  }
  for (const state of [
    'guest',
    'access_required',
    'two_factor_challenge',
    'verification_required',
    'password_change_required',
    'mfa_enrollment_required',
    'passkey_challenge_required',
    'mfa_recovery_required',
  ])
    assert.equal(shouldRedirectBareInvitation(state, true, false), false)
  assert.equal(
    readInvitationLink(`${origin}/invitation?invitation=continue`, ''),
    undefined,
  )
  const page = readFileSync(
    new URL(
      '../src/features/invitations/pages/invitation-page.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(page, /setExplicitLink\(true\)[\s\S]*?setIncoming\(fragment\)/)
  assert.match(
    page,
    /shouldRedirectBareInvitation\([\s\S]*?explicitLink \|\| continuation[\s\S]*?<Navigate to=\{sessionRoutes\[session.state\]\} replace/,
  )
})

test('invitation code helper is compact with accessible shared hover and tap presentation', () => {
  const page = readFileSync(
    new URL(
      '../src/features/invitations/pages/invitation-page.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(
    page,
    /<div className="flex items-center">[\s\S]*?<InvitationCodeHelp description=\{codeHelp\}[\s\S]*?<Label htmlFor="invitation-code">/,
  )
  assert.match(
    page,
    /aria-describedby="invitation-code-help"[\s\S]*?<p id="invitation-code-help" className="sr-only">/,
  )
  assert.match(
    page,
    /function InvitationCodeHelp[\s\S]*?<PopoverTrigger asChild>[\s\S]*?<TooltipTrigger asChild>/,
  )
})
