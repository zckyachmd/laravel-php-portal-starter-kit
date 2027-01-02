import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  decodeLogs,
  decodeLogDetail,
  decodeEntityDestination,
  decodeAnalytics,
  decodeOperationsAccess,
  operationsKey,
  logExportDownload,
  logExportRequest,
} from '../src/features/operations/api/operations-client.ts'
import {
  dailyTrend,
  dateWindowValid,
  initialDateWindow,
  operationDateTime,
  operationHealthPresentation,
  orderedServiceHealth,
  operationHealthServiceLabel,
  serviceHealthSummary,
  operationEventSummary,
  operationModuleLabel,
} from '../src/features/operations/operations-format.ts'
import {
  validateLogsSearch,
  resolveLogsSearch,
  logsSearchFromFilters,
} from '../src/features/operations/logs-route-state.ts'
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
  id: '01944f10-0000-7000-8000-000000000001',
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
  summary: { total: 1, outcomes: null, scopes: { app: 1, team: 0 } },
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
    decodeLogs({ ...page, data: [team], summary: null }, scope).data[0]?.scope
      .id,
    scope.teamId,
  )
  assert.throws(() => decodeLogs({ ...page, data: [team] }, null, 'app'))
  assert.throws(() => decodeLogs({ ...page, data: [row, row], total: 2 }))
  assert.throws(() =>
    decodeLogs(
      {
        ...page,
        data: [team],
        summary: null,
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
    references: {
      event_id: '01944f10-0000-7000-8000-000000000001',
      version: 2,
    },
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
    log_options: {
      activity: {
        history_days: 90,
        modules: [],
        actions: [],
        scopes: [{ id: scope.teamId, label: scope.teamName }],
      },
      audit: null,
    },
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
  const user = { kind: 'user', user_id: '01957d3c-d955-7a2d-9a2e-9d782e123456' }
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

test('log summaries preserve authorized facets, reject malformed or wrong-scope counts', () => {
  const activity = {
    ...page,
    data: [{ ...row, outcome: 'failed' }],
    summary: {
      total: 6,
      outcomes: { succeeded: 3, failed: 1, queued: 2, cancelled: 0 },
      scopes: null,
    },
  }
  assert.equal(decodeLogs(activity, null, 'app', 'activity').summary?.total, 6)
  assert.throws(() => decodeLogs(activity, null, 'app', 'audit'))
  assert.throws(() =>
    decodeLogs(
      { ...activity, summary: { ...activity.summary, total: 7 } },
      null,
      'app',
      'activity',
    ),
  )
  const teamRow = {
    ...row,
    scope: { kind: 'team', id: scope.teamId, label: scope.teamName },
  }
  const group = {
    ...page,
    data: [teamRow],
    summary: { total: 3, outcomes: null, scopes: { app: 1, team: 2 } },
    filters: {
      ...filters,
      scopes: [
        { id: 'app', label: 'App' },
        { id: 'team', label: 'Team scope' },
        { id: scope.teamId, label: 'Team' },
      ],
    },
  }
  assert.equal(
    decodeLogs(group, null, 'team', 'audit').summary?.scopes?.team,
    2,
  )
  assert.throws(() =>
    decodeLogs({ ...group, data: [row] }, null, 'team', 'audit'),
  )
  assert.throws(() => decodeLogs({ ...group, filters }, null, 'team', 'audit'))
  assert.throws(() =>
    decodeLogs(
      {
        ...group,
        data: [teamRow],
        filters: {
          ...filters,
          scopes: [{ id: scope.teamId, label: scope.teamName }],
        },
      },
      scope,
    ),
  )
})
test('global log URL validates actual authorized choices, configured dates, page size and optional columns', () => {
  const options = {
    history_days: 10,
    scopes: [
      { id: 'app', label: 'Application' },
      { id: 'team', label: 'Team scope' },
      { id: scope.teamId, label: scope.teamName },
    ],
    modules: [{ key: 'roles', label: 'Roles' }],
    actions: [{ key: 'role.role_updated', label: 'Role updated' }],
  }
  const valid = validateLogsSearch({
    tab: 'audit',
    search: 'sample',
    module: 'roles',
    action: 'role.role_updated',
    scope: 'team',
    from: '2026-12-24',
    to: '2026-12-29',
    direction: 'asc',
    page: '2',
    per_page: '50',
    columns: ['actor', 'outcome', 'time', 'target', 'target'],
  })
  const resolved = resolveLogsSearch(valid, 'audit', options, '2026-12-30')
  assert.equal(resolved.filters.scope, 'team')
  assert.equal(resolved.filters.action, 'role.role_updated')
  assert.equal(resolved.filters.page, 2)
  assert.equal(resolved.filters.per_page, 50)
  assert.deepEqual(resolved.columns, ['actor', 'target'])
  assert.deepEqual(
    logsSearchFromFilters('audit', resolved.filters, resolved.columns),
    resolved.route,
  )
  const invalid = resolveLogsSearch(
    validateLogsSearch({
      tab: 'activity',
      module: 'nonexistent',
      action: 'role.role_updated',
      outcome: 'unknown',
      scope: 'team',
      from: '2026-01-01',
      to: '2026-12-31',
      page: 0,
      per_page: 500,
      columns: ['time', 'inspect', 'scope'],
    }),
    'activity',
    {
      ...options,
      history_days: 2,
      scopes: [{ id: 'app', label: 'Application' }],
    },
    '2026-12-30',
  )
  assert.deepEqual(invalid.filters, {
    search: '',
    direction: 'desc',
    page: 1,
    per_page: 20,
    scope: 'all',
    from: '2026-12-29',
    to: '2026-12-30',
    module: undefined,
    action: 'role.role_updated',
    outcome: undefined,
  })
  assert.deepEqual(invalid.columns, [])
  assert.equal(
    validateLogsSearch({ search: 'x'.repeat(101), from: '2026-02-31' }).search,
    undefined,
  )
  assert.equal(
    validateLogsSearch({ search: 'x'.repeat(101), from: '2026-02-31' }).from,
    undefined,
  )
})

test('Console Team export always uses the exact team and selected filters on existing global export surface', () => {
  const team = { ...scope, context: 'console' as const }
  const requestFilters = {
    search: 'fixture',
    module: 'teams',
    action: 'team.team_updated',
    outcome: 'succeeded' as const,
    scope: 'app',
    from: '2026-12-23',
    to: '2026-12-29',
    direction: 'asc' as const,
    page: 2,
    per_page: 20 as const,
  }
  for (const kind of ['activity', 'audit'] as const) {
    const { path, body } = logExportRequest(team, kind, requestFilters, [
      'time',
      'action',
    ])
    assert.equal(path, `/api/v1/operations/logs/${kind}/export`)
    assert.deepEqual(body.filters, {
      search: 'fixture',
      module: 'teams',
      action: requestFilters.action,
      outcome: kind === 'activity' ? requestFilters.outcome : undefined,
      scope: team.teamId,
      from: requestFilters.from,
      to: requestFilters.to,
      direction: 'asc',
    })
    assert.deepEqual(body.columns, ['time', 'action'])
    assert.equal(
      logExportDownload(team, kind, 'fixture'),
      `${path}/fixture/download`,
    )
  }
  const workspace = logExportRequest(scope, 'audit', requestFilters, ['time'])
  assert.equal(
    workspace.path,
    `/api/v1/workspace/${scope.teamId}/operations/logs/audit/export`,
  )
  assert.equal(workspace.body.filters.scope, undefined)
  assert.equal(
    logExportRequest(null, 'activity', requestFilters, ['time']).body.filters
      .scope,
    'app',
  )
  assert.throws(() =>
    logExportRequest({ ...team, teamId: '' }, 'audit', requestFilters, [
      'time',
    ]),
  )
})

test('advanced log conditions round trip shareable exact fields and do not export detail evidence', () => {
  const options = {
    history_days: 90,
    scopes: [{ id: 'app', label: 'App' }],
    modules: [],
    actions: [{ key: 'role.role_updated', label: 'Role updated' }],
  }
  const route = validateLogsSearch({
    tab: 'audit',
    scope: 'app',
    actor_kind: 'account',
    target_type: 'role',
    event_ref: '01944f10-0000-7000-8000-000000000002',
    changed_key: 'role.name',
  })
  const resolved = resolveLogsSearch(route, 'audit', options, '2026-12-30')
  assert.equal(resolved.filters.changed_key, 'role.name')
  assert.equal(resolved.route.event_ref, '01944f10-0000-7000-8000-000000000002')
  assert.equal(resolved.route.actor_kind, 'account')
  assert.equal(resolved.route.target_type, 'role')
  assert.throws(() =>
    logExportRequest(null, 'audit', resolved.filters, ['time']),
  )
  assert.equal(
    resolveLogsSearch(route, 'activity', options, '2026-12-30').filters
      .changed_key,
    undefined,
  )
  const validExport = logExportRequest(
    null,
    'audit',
    { ...resolved.filters, changed_key: undefined },
    ['time'],
  )
  assert.equal(
    validExport.body.filters.event_ref,
    '01944f10-0000-7000-8000-000000000002',
  )
  assert.equal(validExport.body.filters.actor_kind, 'account')
  assert.equal(validExport.body.filters.target_type, 'role')
  const bad = validateLogsSearch({
    changed_key: 'secret',
    event_ref: 'not-an-event reference',
    actor_kind: 'unknown',
    target_type: 'raw',
  })
  for (const key of [
    'changed_key',
    'event_ref',
    'actor_kind',
    'target_type',
  ] as const)
    assert.equal(bad[key], undefined)
})

test('exact Team history keeps separate URL filters for Activity and Audit without a scope override', async () => {
  const { readScopedLogsSearch, scopedLogsPatch } =
    await import('../src/features/operations/logs-route-state.ts')
  const { validateTeamTabSearch } =
    await import('../src/features/teams/team-tab-state.ts')
  const search = validateTeamTabSearch({
    tab: 'audit',
    auditLogChangedKey: 'team.access_requests_open',
    auditLogEventRef: '01957d3c-d955-7a2d-9a2e-9d782e123456',
    auditLogScope: 'app',
    activityLogActorKind: 'system',
    activityLogChangedKey: 'role.name',
    analyticsModule: 'roles',
  })
  assert.equal(search.auditLogChangedKey, 'team.access_requests_open')
  assert.equal(search.activityLogChangedKey, undefined)
  assert.equal(search.analyticsModule, 'roles')
  const audit = readScopedLogsSearch(search, 'audit')
  const activity = readScopedLogsSearch(search, 'activity')
  assert.equal(audit.scope, 'all')
  assert.equal(audit.event_ref, '01957d3c-d955-7a2d-9a2e-9d782e123456')
  assert.equal(activity.actor_kind, 'system')
  assert.equal(activity.changed_key, undefined)
  const clear = scopedLogsPatch('audit', {})
  assert.equal(clear.auditLogChangedKey, undefined)
  assert.equal(clear.auditLogEventRef, undefined)
  assert.equal('activityLogActorKind' in clear, false)
})

test('unified log search commits only registered field/value pairs and clears conditions without text or scope', async () => {
  const { logConditionPatch, clearLogConditions } =
    await import('../src/features/operations/log-advanced-fields.ts')
  const actions = ['role.role_updated']
  assert.deepEqual(logConditionPatch('actor_kind', 'system', actions, false), {
    actor_kind: 'system',
  })
  assert.deepEqual(logConditionPatch('target_type', 'role', actions, false), {
    target_type: 'role',
  })
  assert.deepEqual(
    logConditionPatch('action', 'role.role_updated', actions, false),
    {
      action: 'role.role_updated',
    },
  )
  assert.equal(logConditionPatch('action', 'unknown', actions, true), null)
  assert.equal(logConditionPatch('event_ref', 'free text', actions, true), null)
  assert.deepEqual(
    logConditionPatch(
      'event_ref',
      '01944f10-0000-7000-8000-000000000002',
      actions,
      false,
    ),
    {
      event_ref: '01944f10-0000-7000-8000-000000000002',
    },
  )
  assert.equal(
    logConditionPatch('changed_key', 'role.name', actions, false),
    null,
  )
  assert.equal(
    logConditionPatch('changed_key', 'raw.secret', actions, true),
    null,
  )
  assert.deepEqual(
    logConditionPatch('changed_key', 'role.name', actions, true),
    {
      changed_key: 'role.name',
    },
  )
  assert.deepEqual(
    logConditionPatch('changed_key', undefined, actions, false),
    {
      changed_key: undefined,
    },
  )
  assert.equal('search' in clearLogConditions(), false)
  assert.equal('scope' in clearLogConditions(), false)
})

test('announcement log presentation never exposes the historical news module key', () => {
  for (const key of ['news', 'announcements']) {
    assert.equal(
      operationModuleLabel(key, (en) => en),
      'Announcements',
    )
    assert.equal(
      operationModuleLabel(key, (_en, id) => id),
      'Pengumuman',
    )
  }
  assert.equal(
    operationModuleLabel('teams', (en) => en),
    'Teams',
  )
})

test('service status separates absent, expired, configured and positive verification evidence', () => {
  const t = (en: string) => en
  const checked_at = '2026-12-29T00:00:00Z'
  assert.equal(
    operationHealthPresentation(
      { service: 'Mail', status: 'unavailable', checked_at: null },
      t,
    ).label,
    'Not verified',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'Queue', status: 'healthy', checked_at: null },
      t,
    ).tone,
    'neutral',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'WebSocket', status: 'not_configured', checked_at: null },
      t,
    ).label,
    'Not configured',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'Queue', status: 'unavailable', checked_at },
      t,
    ).label,
    'Unavailable',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'Queue', status: 'healthy', checked_at },
      t,
    ).detail,
    'Worker heartbeat verified.',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'Mail', status: 'available', checked_at },
      t,
    ).detail,
    'Local transport reachable.',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'API', status: 'available', checked_at },
      t,
    ).detail,
    'Current API request succeeded.',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'Mail', status: 'degraded', checked_at },
      t,
    ).tone,
    'warning',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'Database', status: 'available', checked_at },
      t,
    ).detail,
    'Database connection check succeeded.',
  )
})

test('six health services are ordered without inventing rows and distinguish actual scheduler, database and transport evidence', () => {
  const checked_at = '2027-01-01T12:30:00Z'
  const t = (en: string) => en
  const id = (_en: string, id: string) => id
  const health = [
    'WebSocket',
    'Scheduler',
    'Queue',
    'Mail',
    'Database',
    'API',
  ].map((service) => ({ service, status: 'available' as const, checked_at }))
  assert.deepEqual(
    orderedServiceHealth(health).map((row) => row.service),
    ['API', 'Database', 'Queue', 'Scheduler', 'Mail', 'WebSocket'],
  )
  assert.equal(orderedServiceHealth(health.slice(0, 2)).length, 2)
  assert.equal(operationHealthServiceLabel('Scheduler', id), 'Penjadwal')
  assert.equal(
    operationHealthPresentation(
      { service: 'Scheduler', status: 'healthy', checked_at },
      t,
    ).checkedLabel,
    'Last run',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'Scheduler', status: 'degraded', checked_at },
      t,
    ).detail,
    'Scheduled run is delayed.',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'Scheduler', status: 'unavailable', checked_at },
      t,
    ).tone,
    'neutral',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'Scheduler', status: 'healthy', checked_at: null },
      t,
    ).label,
    'Not verified',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'Database', status: 'degraded', checked_at },
      t,
    ).detail,
    'Database connection check failed.',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'Mail', status: 'available', checked_at },
      t,
    ).label,
    'Reachable',
  )
  assert.equal(
    operationHealthPresentation(
      { service: 'WebSocket', status: 'not_configured', checked_at: null },
      t,
    ).tone,
    'neutral',
  )
})

test('health timestamps belong only to accessible status tooltip, and service list has bounded internal scroll', () => {
  const card = readFileSync(
    new URL(
      '../src/features/operations/components/service-health-card.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const skeleton = readFileSync(
    new URL(
      '../src/components/shared/page-loading-skeleton.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(
    card,
    /if \(!entry\.checked_at \|\| entry\.status === 'not_configured'\) return badge/,
  )
  assert.match(
    card,
    /<TooltipTrigger asChild>[\s\S]*?<TooltipContent[\s\S]*?\{timestamp\}/,
  )
  assert.match(
    card,
    /<PopoverTrigger asChild>[\s\S]*?<PopoverContent[\s\S]*?\{timestamp\}/,
  )
  assert.match(
    card,
    /data-service-health-scroll[\s\S]*?overflow-y-auto[\s\S]*?tabIndex=\{0\}/,
  )
  assert.match(
    skeleton,
    /max-h-\[min\(20rem,50dvh\)\][\s\S]*?Array\.from\(\{ length: 6 \}/,
  )
  assert.doesNotMatch(
    card.slice(card.indexOf('export function ServiceHealthCard')),
    /operationDateTime\(/,
  )
})

test('health header counts only confirmed matching checks and never fabricates a denominator', () => {
  const checked_at = '2027-01-01T12:30:00Z'
  const all = [
    { service: 'API', status: 'available' as const, checked_at },
    { service: 'Database', status: 'available' as const, checked_at },
    { service: 'Queue', status: 'healthy' as const, checked_at },
    { service: 'Scheduler', status: 'healthy' as const, checked_at },
    { service: 'Mail', status: 'available' as const, checked_at },
    { service: 'WebSocket', status: 'available' as const, checked_at },
  ]
  assert.deepEqual(serviceHealthSummary(all), { passed: 6, total: 6 })
  assert.deepEqual(
    serviceHealthSummary(
      all.map((entry, index) =>
        index < 2 ? { ...entry, checked_at: null } : entry,
      ),
    ),
    { passed: 4, total: 6 },
  )
  assert.deepEqual(
    serviceHealthSummary(all.map((entry) => ({ ...entry, checked_at: null }))),
    { passed: 0, total: 6 },
  )
  assert.deepEqual(
    serviceHealthSummary([
      { ...all[0], status: 'unavailable' },
      { ...all[1], status: 'degraded' },
      { ...all[2], status: 'not_configured' },
      { ...all[3], status: 'available' },
      { ...all[4], status: 'healthy' },
      { service: 'other', status: 'available', checked_at },
    ]),
    { passed: 0, total: 6 },
  )
  assert.deepEqual(serviceHealthSummary(all.slice(0, 2)), {
    passed: 2,
    total: 2,
  })
  assert.deepEqual(serviceHealthSummary([]), { passed: 0, total: 0 })
})

test('service health header surfaces actual pass count only when rows exist', () => {
  const card = readFileSync(
    new URL(
      '../src/features/operations/components/service-health-card.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(
    card,
    /const \{ passed, total \} = serviceHealthSummary\(health\)/,
  )
  assert.match(
    card,
    /\{total > 0 && \(\s*<CardAction[\s\S]*?data-service-health-summary[\s\S]*?className="text-muted-foreground tabular-nums"[\s\S]*?title=\{countLabel\}/,
  )
  assert.match(
    card,
    /<span aria-hidden="true">[\s\S]*?\{passed\}\/\{total\}[\s\S]*?<span className="sr-only">\{countLabel\}/,
  )
  assert.match(
    card,
    /const countLabel = t\([\s\S]*?checks passed[\s\S]*?pemeriksaan berhasil/,
  )
  assert.match(card, /<CardAction className="self-center">/)
  assert.match(card, /<CardDescription className="col-start-1">/)
})
