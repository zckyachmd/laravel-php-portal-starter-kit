import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  analyticsFiltersFromSearch,
  hasAnalyticsScopeChoice,
  validateAnalyticsSearch,
  validateScopedAnalyticsSearch,
} from '../src/features/operations/analytics-route-state.ts'
const team = '019b1234-5678-7abc-8abc-123456789abc'
const scopes = [
  { id: 'app', label: 'Application' },
  { id: team, label: 'Team' },
]
test('analytics URL retains calendar dates, module and currently authorized scope', () => {
  const url = {
    from: '2026-12-01',
    to: '2026-12-07',
    module: 'roles',
    scope: team,
  }
  assert.deepEqual(validateAnalyticsSearch(url), url)
  assert.deepEqual(
    analyticsFiltersFromSearch(url, '2026-12-30', scopes, false),
    url,
  )
  assert.deepEqual(
    analyticsFiltersFromSearch(
      {
        ...url,
        module: 'invalid',
        scope: '019b0000-0000-7000-8000-000000000001',
      },
      '2026-12-30',
      scopes,
      false,
    ),
    { from: '2026-12-01', to: '2026-12-07', module: undefined, scope: 'app' },
  )
  assert.deepEqual(
    analyticsFiltersFromSearch(
      { from: '2026-02-30', to: '2026-12-07' },
      '2026-12-30',
      scopes,
      false,
    ),
    { from: '2026-12-24', to: '2026-12-30', module: undefined, scope: 'all' },
  )
})
test('workspace analytics never derives scope from URL, and uses independent namespaced filters', () => {
  const state = validateScopedAnalyticsSearch({
    analyticsFrom: '2026-12-01',
    analyticsTo: '2026-12-07',
    analyticsModule: 'users',
    scope: 'all',
  })
  assert.deepEqual(
    analyticsFiltersFromSearch(state, '2026-12-30', scopes, true),
    { from: '2026-12-01', to: '2026-12-07', module: 'users', scope: undefined },
  )
})

test('application-only analytics hides the redundant scope control without broadening requests', () => {
  const applicationOnly = [{ id: 'app', label: 'Application' }]
  assert.equal(hasAnalyticsScopeChoice(applicationOnly), false)
  assert.equal(
    hasAnalyticsScopeChoice([...applicationOnly, { id: 'all', label: 'All' }]),
    false,
  )
  assert.equal(hasAnalyticsScopeChoice(scopes), true)
  for (const input of [{}, { scope: 'all' }, { scope: team }]) {
    assert.equal(
      analyticsFiltersFromSearch(input, '2026-12-30', applicationOnly, false)
        .scope,
      'app',
    )
  }
  assert.equal(
    analyticsFiltersFromSearch({ scope: team }, '2026-12-30', scopes, false)
      .scope,
    team,
  )
})
