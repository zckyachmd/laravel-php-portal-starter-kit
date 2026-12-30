import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeLogs,
  decodeLogDetail,
  decodeEntityDestination,
  decodeAnalytics,
  decodeOperationsAccess,
  operationsKey,
  logExportDownload,
} from '../src/features/operations/api/operations-client.ts'
import {
  dailyTrend,
  dateWindowValid,
  initialDateWindow,
  operationDateTime,
  operationEventSummary,
} from '../src/features/operations/operations-format.ts'
import {
  canNavigateRegisteredPath,
  decodeAuthorizedNavigation,
  projectAuthorizedNavigation,
} from '../src/features/account/api/authorized-navigation.ts'
import {
  ownsAuthFlowPath,
  permitsSessionPath,
  isPrivateQueryKey,
} from '../src/features/auth/api/session-state.ts'
const scope = {
  teamId: '019b1234-5678-7abc-8abc-123456789abc',
  teamName: 'Fixture Team',
  context: 'workspace' as const,
}
const row = {
  can_detail: true,
  id: 'role:1',
  time: '2026-12-29T01:42:18Z',
  module: 'roles',
  action: 'role.updated',
  action_label: 'Role updated',
  target: { type: 'role', label: 'Fixture role' },
  actor: { kind: 'account', label: 'Fixture reviewer' },
  scope: { kind: 'app', id: null, label: 'Application' },
  outcome: null,
}
const filters = { modules: [], actions: [], outcomes: [], scopes: [] }
const page = {
  data: [row],
  current_page: 1,
  last_page: 1,
  per_page: 20,
  total: 1,
  can_export: false,
  filters,
}
test('Logs capability is OR, Analytics independent, team-only session cannot open global routes', () => {
  for (const capability of ['activity.view', 'audit.view'])
    assert.equal(canNavigateRegisteredPath('/logs', [capability]), true)
  assert.equal(canNavigateRegisteredPath('/logs', ['activity.export']), false)
  assert.equal(canNavigateRegisteredPath('/logs', ['analytics.view']), false)
  assert.equal(
    canNavigateRegisteredPath('/analytics', ['analytics.view']),
    true,
  )
  assert.equal(canNavigateRegisteredPath('/analytics', ['audit.view']), false)
  const projection = decodeAuthorizedNavigation({
    version: 1,
    navigation: [
      {
        id: 'logs',
        kind: 'link',
        parent_id: null,
        position: 0,
        label_en: 'Logs',
        label_id: 'Log',
        icon: null,
        route_key: 'logs',
        locked: true,
      },
      {
        id: 'analytics',
        kind: 'link',
        parent_id: null,
        position: 1,
        label_en: 'Analytics',
        label_id: 'Analitik',
        icon: null,
        route_key: 'analytics',
        locked: true,
      },
    ],
  })
  assert.deepEqual(
    projectAuthorizedNavigation(projection, ['audit.view'], (en) => en).flatMap(
      (g) => g.items.map((i) => i.id),
    ),
    ['/logs'],
  )
  for (const path of ['/logs', '/analytics']) {
    assert.equal(ownsAuthFlowPath(path), true)
    assert.equal(permitsSessionPath('authenticated', path), true)
    assert.equal(permitsSessionPath('team_workspace', path), false)
    assert.equal(permitsSessionPath('guest', path), false)
  }
  assert.equal(isPrivateQueryKey(operationsKey('fixture', scope)), true)
})
test('exact scoped Logs reject application/cross-team events, duplicate IDs, and unrelated filter scopes', () => {
  assert.equal(decodeLogs(page).data.length, 1)
  assert.throws(() => decodeLogs(page, scope))
  const team = {
    ...row,
    scope: { kind: 'team', id: scope.teamId, label: scope.teamName },
  }
  assert.equal(
    decodeLogs({ ...page, data: [team] }, scope).data[0]?.scope.id,
    scope.teamId,
  )
  assert.throws(() => decodeLogs({ ...page, data: [team] }, null, 'app'))
  assert.throws(() => decodeLogs({ ...page, data: [row, row], total: 2 }))
  assert.throws(() =>
    decodeLogs(
      {
        ...page,
        data: [team],
        filters: { ...filters, scopes: [{ id: 'app', label: 'Application' }] },
      },
      scope,
    ),
  )
})
test('activity details cannot render audit-only fields, event ID and scope checked', () => {
  const v = {
    ...row,
    actor_destination: null,
    target_destination: null,
    details_available: true,
    changes: [{ field: 'Description', before: 'Before', after: 'After' }],
    references: { event_id: 'role:1', version: 2 },
  }
  assert.equal(decodeLogDetail(v, 'audit', null, row.id).changes.length, 1)
  const plain = decodeLogDetail(v, 'activity', null, row.id)
  assert.deepEqual(plain.changes, [])
  assert.equal(plain.references, null)
  assert.equal(plain.details_available, false)
  assert.throws(() => decodeLogDetail(v, 'audit', scope, row.id))
  assert.throws(() => decodeLogDetail(v, 'audit', null, 'other'))
})
test('authorization descriptor and analytics projection fail closed against wrong scopes and tiny cohort', () => {
  const caps = {
    scopes: [{ id: scope.teamId, label: scope.teamName }],
    can_activity: true,
    can_activity_detail: true,
    can_audit_detail: true,
    can_audit: false,
    can_analytics: true,
    can_activity_export: false,
    can_audit_export: true,
  }
  assert.equal(decodeOperationsAccess(caps, scope).can_audit_export, false)
  assert.throws(() =>
    decodeOperationsAccess(
      { ...caps, scopes: [{ id: 'app', label: 'App' }] },
      scope,
    ),
  )
  const analytics = {
    collection_status: 'disabled',
    from: '2026-12-23',
    to: '2026-12-29',
    timezone: 'Asia/Jakarta',
    updated_at: null,
    summary: {
      actions: null,
      active_accounts: null,
      p95_ms: null,
      error_rate: null,
      eligible_requests: null,
    },
    trend: [],
    modules: [],
    health: [],
    filters: { modules: [], scopes: [] },
    operation_breakdown: [],
    request_categories: [],
  }
  assert.equal(decodeAnalytics(analytics).summary.actions, null)
  assert.equal(
    decodeAnalytics({
      ...analytics,
      summary: { ...analytics.summary, actions: 0 },
    }).summary.actions,
    null,
  )
  assert.throws(() =>
    decodeAnalytics({
      ...analytics,
      collection_status: 'collecting',
      summary: { ...analytics.summary, active_accounts: 2 },
    }),
  )
  assert.throws(() =>
    decodeAnalytics(
      {
        ...analytics,
        health: [
          {
            service: 'api',
            status: 'healthy',
            checked_at: '2026-12-29T00:00:00Z',
          },
        ],
      },
      scope,
    ),
  )
  assert.throws(() =>
    decodeAnalytics(
      {
        ...analytics,
        filters: { modules: [], scopes: [{ id: 'app', label: 'Application' }] },
      },
      scope,
    ),
  )
})
test('date windows use effective timezone, reject invalid calendar and excessive ranges; export links scoped', () => {
  assert.deepEqual(
    initialDateWindow('Asia/Jakarta', new Date('2026-12-28T20:00:00Z')),
    { from: '2026-12-23', to: '2026-12-29' },
  )
  assert.equal(dateWindowValid({ from: '2026-02-30', to: '2026-03-02' }), false)
  assert.equal(dateWindowValid({ from: '2026-01-01', to: '2026-12-29' }), false)
  assert.equal(dateWindowValid({ from: '2026-12-29', to: '2026-12-29' }), true)
  assert.ok(
    operationDateTime('2026-12-29T01:42:18Z', 'Asia/Jakarta', 'en').includes(
      '08:42:18',
    ),
  )
  assert.ok(
    logExportDownload(scope, 'audit', 'export:fixture').includes(
      '/workspace/' +
        scope.teamId +
        '/operations/logs/audit/export/export%3Afixture/download',
    ),
  )
  assert.throws(() => logExportDownload(null, 'audit', '../invalid'))
})

test('daily trend preserves effective calendar domain, missing sample is unknown but observed zero is zero', () => {
  const range = { from: '2026-12-30', to: '2027-01-02' }
  const points = [
    { date: '2027-01-01', actions: 0, eligible_requests: 3 },
    { date: '2026-12-30', actions: 12, eligible_requests: 15 },
    { date: '2027-01-03', actions: 99, eligible_requests: 99 },
  ]
  assert.deepEqual(dailyTrend(range, points), [
    { date: '2026-12-30', actions: 12, eligible_requests: 15 },
    { date: '2026-12-31', actions: null, eligible_requests: null },
    { date: '2027-01-01', actions: 0, eligible_requests: 3 },
    { date: '2027-01-02', actions: null, eligible_requests: null },
  ])
  assert.ok(
    dailyTrend(range, []).every(
      (point) => point.actions === null && point.eligible_requests === null,
    ),
  )
  assert.deepEqual(dailyTrend({ from: '2026-01-01', to: '2027-01-02' }, []), [])
})

test('typed detail destinations are validated independently of audit changes', () => {
  const v = {
    ...row,
    details_available: false,
    changes: [],
    references: { event_id: row.id, version: 2 },
    actor_destination: null,
    target_destination: null,
  }
  assert.equal(
    decodeLogDetail(v, 'audit', null, row.id).references?.event_id,
    row.id,
  )
  assert.equal(decodeLogDetail(v, 'activity', null, row.id).references, null)
  assert.throws(() =>
    decodeLogDetail(
      { ...v, references: { event_id: 'unrelated', version: null } },
      'audit',
      null,
      row.id,
    ),
  )
  const user = { kind: 'user', user_id: '42' }
  assert.deepEqual(
    decodeLogDetail({ ...v, actor_destination: user }, 'audit', null, row.id)
      .actor_destination,
    user,
  )
  assert.throws(() =>
    decodeLogDetail(
      { ...v, actor_destination: { ...user, href: '/users' } },
      'audit',
      null,
      row.id,
    ),
  )
  const team = {
    ...v,
    scope: { kind: 'team', id: scope.teamId, label: scope.teamName },
  }
  const target = { kind: 'team', team_id: scope.teamId, context: 'workspace' }
  assert.deepEqual(
    decodeLogDetail(
      { ...team, target_destination: target },
      'activity',
      scope,
      row.id,
    ).target_destination,
    target,
  )
  assert.throws(() =>
    decodeLogDetail(
      { ...team, actor_destination: user },
      'activity',
      scope,
      row.id,
    ),
  )
  assert.throws(() =>
    decodeLogDetail(
      { ...team, target_destination: { ...target, context: 'app' } },
      'activity',
      scope,
      row.id,
    ),
  )
  assert.throws(() =>
    decodeLogDetail(
      { ...v, target_destination: target },
      'activity',
      null,
      row.id,
    ),
  )
})
test('event summary does not describe a failed or queued action as completed', () => {
  const action = {
    ...row,
    action: 'user.account_deactivated',
    target: { type: 'account', label: 'Fixture target' },
    action_label: 'Account deactivated',
  }
  assert.equal(
    operationEventSummary({ ...action, outcome: 'succeeded' }, (en) => en),
    'Fixture reviewer deactivated Fixture target.',
  )
  assert.equal(
    operationEventSummary({ ...action, outcome: 'failed' }, (en) => en),
    'Fixture reviewer · Account deactivated · Fixture target',
  )
})

test('Team log detail and member links are exact context-bound and independently authorized', () => {
  const eventScope = {
    kind: 'team' as const,
    id: scope.teamId,
    label: scope.teamName,
  }
  const membership = '019b1234-5678-7abc-8abc-123456789abd'
  const destination = {
    kind: 'team_member',
    team_id: scope.teamId,
    membership_id: membership,
    context: 'workspace',
  }
  assert.deepEqual(
    decodeEntityDestination(destination, scope, eventScope),
    destination,
  )
  assert.throws(() =>
    decodeEntityDestination(
      { ...destination, context: 'app' },
      scope,
      eventScope,
    ),
  )
  assert.throws(() =>
    decodeEntityDestination(
      { ...destination, membership_id: 'invalid' },
      scope,
      eventScope,
    ),
  )
  assert.throws(() =>
    decodeLogDetail({ ...row, can_detail: false }, 'activity', null, row.id),
  )
  assert.notDeepEqual(
    operationsKey('fixture', scope),
    operationsKey('fixture', { ...scope, context: 'console' }),
  )
})
