import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  readInvitationLink,
  validInvitationCode,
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
