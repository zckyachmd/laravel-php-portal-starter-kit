import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSignInGreetingTracker } from '../src/features/auth/api/sign-in-greeting.ts'
import { signInGreeting } from '../src/lib/local-greeting.ts'
import type {
  Session,
  SessionState,
} from '../src/features/auth/api/session-state.ts'
function session(state: SessionState, id = '1'): Session {
  return {
    state,
    user:
      state === 'guest' || state === 'two_factor_challenge'
        ? null
        : {
            id,
            name: 'Zacky Achmad',
            username: 'zacky',
            email: 'fixture@example.test',
            email_verified: true,
            avatar_revision: null,
            access_revision: 1,
          },
    capabilities: state === 'authenticated' ? ['admin.console.enter'] : [],
    mfa_required: false,
  }
}
test('one-shot greeting only after explicit successful credential and completed effective session', () => {
  const t = createSignInGreetingTracker()
  t.observe(session('authenticated'))
  assert.equal(t.consume(session('authenticated')), false)
  t.begin(session('authenticated'))
  assert.equal(t.consume(session('authenticated')), true)
  assert.equal(t.consume(session('authenticated')), false)
  t.begin(session('verification_required'))
  assert.equal(t.consume(session('verification_required')), false)
  assert.equal(t.consume(session('authenticated')), true)
  t.begin(session('team_workspace'))
  assert.equal(t.consume(session('team_workspace')), true)
  t.begin(session('access_required'))
  t.observe(session('authenticated'))
  assert.equal(t.consume(session('authenticated')), false)
})
test('unbound challenge requires explicit successful completion, cancelled or different identity cannot greet', () => {
  const t = createSignInGreetingTracker()
  t.begin(session('two_factor_challenge'))
  t.observe(session('authenticated'))
  assert.equal(t.consume(session('authenticated')), false)
  t.completeChallenge(session('mfa_enrollment_required'))
  assert.equal(t.consume(session('mfa_enrollment_required')), false)
  assert.equal(t.consume(session('authenticated')), true)
  t.begin(session('two_factor_challenge'))
  t.clear()
  t.completeChallenge(session('authenticated'))
  assert.equal(t.consume(session('authenticated')), false)
  t.begin(session('verification_required'))
  t.observe(session('authenticated', '2'))
  assert.equal(t.consume(session('authenticated', '2')), false)
  t.begin(session('two_factor_challenge'))
  t.observe(session('guest'))
  assert.equal(t.consume(session('authenticated')), false)
})
test('greeting uses effective zone, first token, exact English casing and Indonesian day periods', () => {
  const time = new Date('2026-12-29T04:30:00Z')
  assert.equal(
    signInGreeting('  Zacky Achmad', time, 'Asia/Jakarta', 'en'),
    'Good Morning, Zacky!',
  )
  assert.equal(
    signInGreeting('Zacky Achmad', time, 'Asia/Makassar', 'en'),
    'Good Afternoon, Zacky!',
  )
  assert.equal(
    signInGreeting(
      'Zacky Achmad',
      new Date('2026-12-29T13:30:00Z'),
      'Asia/Jakarta',
      'en',
    ),
    'Good Evening, Zacky!',
  )
  assert.equal(
    signInGreeting(
      'Zacky Achmad',
      new Date('2026-12-29T09:30:00Z'),
      'Asia/Jakarta',
      'id',
    ),
    'Selamat sore, Zacky!',
  )
  assert.equal(signInGreeting('', time, 'Asia/Jakarta', 'en'), 'Welcome!')
})
