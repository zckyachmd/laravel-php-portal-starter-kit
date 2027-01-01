import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  authPendingPath,
  blocksStaleAuthOutlet,
} from '../src/features/auth/api/session-state.ts'

test('pending auth surface follows confirmed destination, never a stale role or factor screen', () => {
  assert.equal(authPendingPath(undefined, '/login'), '/login')
  assert.equal(authPendingPath('authenticated', '/login'), '/dashboard')
  assert.equal(authPendingPath('guest', '/dashboard'), '/login')
  assert.equal(
    authPendingPath('verification_required', '/login'),
    '/verify-email',
  )
  assert.equal(
    authPendingPath('mfa_enrollment_required', '/verify-email'),
    '/mfa-enrollment',
  )
  assert.equal(
    authPendingPath('access_required', '/verify-email'),
    '/access-required',
  )
  assert.equal(authPendingPath('authenticated', '/help'), '/guide')
  assert.equal(
    authPendingPath('access_required', '/login', true),
    '/invitation',
  )
  assert.equal(authPendingPath('guest', '/register', true), '/register')
})

test('incompatible committed outlet stays suppressed only until compatible destination commits', () => {
  assert.equal(
    blocksStaleAuthOutlet('authenticated', '/dashboard', '/login'),
    true,
  )
  assert.equal(blocksStaleAuthOutlet('guest', '/login', '/dashboard'), true)
  assert.equal(
    blocksStaleAuthOutlet(
      'access_required',
      '/access-required',
      '/verify-email',
    ),
    true,
  )
  assert.equal(
    blocksStaleAuthOutlet('authenticated', '/dashboard', '/dashboard'),
    false,
  )
  assert.equal(
    blocksStaleAuthOutlet('authenticated', '/users', '/dashboard'),
    false,
  )
  assert.equal(blocksStaleAuthOutlet('guest', '/register', '/login'), false)
  assert.equal(
    blocksStaleAuthOutlet('authenticated', '/dashboard', '/invite-not-known'),
    true,
  )
})

test('outlet guard occurs after authoritative readiness and redirects, before any private providers', () => {
  const boundary = readFileSync(
    new URL(
      '../src/features/auth/components/auth-session-boundary.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(
    boundary,
    /if \(!session \|\| !boundaryReady \|\| descriptor\.isPending\) return loading[\s\S]*blocksStaleAuthOutlet\(session\.state, pathname, committedPath\)[\s\S]*<LogoutProvider/,
  )
  assert.match(
    boundary,
    /if \(signingOut\)[\s\S]*<AuthLayout split hidePreferences hideHelp>[\s\S]*pathname="\/login"/,
  )
  assert.match(
    boundary,
    /await logout\(\)[\s\S]*const next = await refreshSession\(\)[\s\S]*if \(next\.state === 'guest'\)/,
  )
  assert.doesNotMatch(boundary, /<SessionExitPending/)
})
