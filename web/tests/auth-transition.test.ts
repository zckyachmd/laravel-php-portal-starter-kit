import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { projectedDashboardMetricCount } from '../src/features/dashboard/dashboard-loading-state.ts'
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
    /if \(\s*!session \|\|\s*!boundaryReady \|\|\s*\(\(session\.state === 'authenticated' \|\|\s*session\.state === 'team_workspace'\) &&\s*descriptor\.isPending\)\s*\)\s*return loading[\s\S]*blocksStaleAuthOutlet\(session\.state, pathname, committedPath\)[\s\S]*<LogoutProvider/,
  )
  assert.match(
    boundary,
    /if \(signingOut\)[\s\S]*<AuthLayout split hidePreferences hideHelp>[\s\S]*<AuthScreenLoading[\s\S]*Signing out/,
  )
  assert.match(
    boundary,
    /await logout\(\)[\s\S]*const next = await refreshSession\(\)[\s\S]*if \(next\.state === 'guest'\)/,
  )
  assert.doesNotMatch(boundary, /<SessionExitPending/)
})

test('dashboard pending gives anonymous stable metric geometry from admitted grants only', () => {
  assert.equal(projectedDashboardMetricCount([]), 0)
  assert.equal(projectedDashboardMetricCount(['users.view']), 2)
  assert.equal(projectedDashboardMetricCount(['teams.view']), 1)
  assert.equal(projectedDashboardMetricCount(['teams.view', 'users.view']), 3)
  assert.equal(
    projectedDashboardMetricCount(['users.manage', 'teams.manage']),
    0,
  )
  const pending = readFileSync(
    new URL(
      '../src/components/shared/dashboard-loading-anatomy.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.doesNotMatch(pending, /<Button|<Link|onClick=|getJson|useQuery/)
  assert.match(
    pending,
    /<PageHeaderLoading actions divider={false} actionLayout="inline"/,
  )
})
