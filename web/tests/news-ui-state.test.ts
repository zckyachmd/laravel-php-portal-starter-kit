import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  authorizedNewsDetail,
  dashboardNewsItems,
  defaultNewsScope,
  newsDraftErrors,
  newsPolicyDefaults,
  parseNewsInline,
  safeNewsLink,
  validNewsDraft,
  validNewsPolicy,
  visibleNewsItems,
  type NewsContext,
  type NewsDraft,
  type NewsReaderDetail,
} from '../src/features/news/news-state.ts'
const now = Date.parse('2026-12-30T12:00:00Z')
const team: NewsContext = { kind: 'team', teamId: 'team-a', teamName: 'A' },
  consoleOnly: NewsContext = { kind: 'console', teamsEnabled: false }
const item = (
  id: string,
  scope: NewsReaderDetail['scope'],
  extra: Partial<NewsReaderDetail> = {},
): NewsReaderDetail => ({
  id,
  scope,
  title: 'Synthetic announcement',
  excerpt: 'Safe excerpt',
  body_markdown: 'Safe body',
  pinned: false,
  published_at: '2026-12-29T12:00:00Z',
  updated_at: '2026-12-29T12:00:00Z',
  expires_at: '2027-01-10T12:00:00Z',
  actorLabel: null,
  unread: true,
  canDetail: true,
  ...extra,
})
const globalItem = item('global', { kind: 'global' }),
  ownItem = item(
    'own',
    { kind: 'team', teamId: 'team-a', label: 'A' },
    { pinned: true },
  ),
  foreign = item('foreign', { kind: 'team', teamId: 'team-b', label: 'B' })
test('policy bounds and default off are explicit', () => {
  assert.deepEqual(newsPolicyDefaults, {
    enabled: false,
    default_expiry_days: 30,
    archive_retention_days: 180,
    version: 1,
    push_enabled: false,
    email_enabled: false,
  })
  assert.equal(validNewsPolicy(newsPolicyDefaults), true)
  for (const value of [0, 366, 1.5, NaN])
    assert.equal(
      validNewsPolicy({ ...newsPolicyDefaults, default_expiry_days: value }),
      false,
    )
  assert.equal(
    validNewsPolicy({ ...newsPolicyDefaults, archive_retention_days: 29 }),
    false,
  )
  assert.equal(
    validNewsPolicy({ ...newsPolicyDefaults, archive_retention_days: 365 }),
    true,
  )
})
test('draft audience follows exact workspace mode, active team list and distinct bounded target set', () => {
  const draft: NewsDraft = {
    ...defaultNewsScope(consoleOnly),
    title: 'Title',
    body_markdown: 'Plain text',
    pinned: false,
    expiry_days: 30,
  }
  assert.equal(validNewsDraft(newsDraftErrors(draft, consoleOnly, [])), true)
  assert.equal(
    newsDraftErrors({ ...draft, expiry_days: 366 }, consoleOnly, []).expiry,
    true,
  )
  assert.equal(
    newsDraftErrors({ ...draft, expiry_days: 0 }, consoleOnly, []).expiry,
    true,
  )
  assert.equal(
    newsDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-a'] },
      consoleOnly,
      ['team-a'],
    ).audience,
    true,
  )
  assert.deepEqual(defaultNewsScope(team), {
    scope_kind: 'teams',
    team_ids: ['team-a'],
  })
  assert.equal(
    newsDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-a'] },
      team,
      [],
    ).audience,
    true,
  )
  assert.equal(
    newsDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-b'] },
      team,
      ['team-b'],
    ).audience,
    true,
  )
  const consoleTeams: NewsContext = { kind: 'console', teamsEnabled: true }
  assert.equal(
    newsDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-a', 'team-a'] },
      consoleTeams,
      ['team-a'],
    ).audience,
    true,
  )
  assert.equal(
    newsDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-a', 'team-b'] },
      consoleTeams,
      ['team-a'],
    ).audience,
    true,
  )
  assert.equal(
    newsDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-a', 'team-b'] },
      consoleTeams,
      ['team-a', 'team-b'],
    ).audience,
    false,
  )
  assert.equal(
    newsDraftErrors({ ...draft, title: 'x'.repeat(121) }, consoleOnly, [])
      .title,
    true,
  )
  assert.equal(
    newsDraftErrors(
      { ...draft, body_markdown: 'x'.repeat(12001) },
      consoleOnly,
      [],
    ).body,
    true,
  )
  assert.equal(
    newsDraftErrors({ ...draft, body_markdown: ' ' }, consoleOnly, []).body,
    true,
  )
})
test('reader defense in depth omits foreign, expired, future and duplicate rows', () => {
  const items = [
    globalItem,
    ownItem,
    foreign,
    globalItem,
    item('expired', { kind: 'global' }, { expires_at: '2026-12-30T12:00:00Z' }),
    item('no-expiry', { kind: 'global' }, { expires_at: null }),
    item(
      'future',
      { kind: 'global' },
      { published_at: '2026-12-31T12:00:00Z' },
    ),
  ]
  assert.deepEqual(
    visibleNewsItems(items, team, now).map((i) => i.id),
    ['global', 'own'],
  )
  assert.deepEqual(
    visibleNewsItems(items, consoleOnly, now).map((i) => i.id),
    ['global'],
  )
  assert.equal(
    authorizedNewsDetail(
      ownItem,
      { kind: 'ready', data: { ...ownItem, scope: { kind: 'global' } } },
      team,
      now,
    ),
    null,
  )
  assert.equal(
    authorizedNewsDetail(ownItem, { kind: 'ready', data: foreign }, team, now),
    null,
  )
  assert.equal(
    authorizedNewsDetail(ownItem, { kind: 'unavailable' }, team, now),
    null,
  )
  assert.equal(
    authorizedNewsDetail(
      { ...ownItem, canDetail: false },
      { kind: 'ready', data: ownItem },
      team,
      now,
    ),
    null,
  )
  assert.equal(
    authorizedNewsDetail(ownItem, { kind: 'ready', data: ownItem }, team, now)
      ?.id,
    'own',
  )
})
test('compact dashboard hides unavailable and empty views, sorts pinned then latest and limits to three', () => {
  const next = item(
      'next',
      { kind: 'global' },
      { published_at: '2026-12-30T09:00:00Z' },
    ),
    older = item(
      'older',
      { kind: 'global' },
      { published_at: '2026-12-27T12:00:00Z' },
    )
  assert.deepEqual(dashboardNewsItems({ kind: 'unavailable' }, team, now), [])
  assert.deepEqual(
    dashboardNewsItems({ kind: 'ready', data: [foreign] }, team, now),
    [],
  )
  assert.deepEqual(
    dashboardNewsItems(
      { kind: 'ready', data: [globalItem, foreign, ownItem, older, next] },
      team,
      now,
    ).map((i) => i.id),
    ['own', 'next', 'global'],
  )
})
test('Markdown only creates explicit HTTPS links, never raw HTML/image/embed or unsafe URL', () => {
  assert.equal(safeNewsLink('https://example.test/a'), 'https://example.test/a')
  for (const value of [
    'http://example.test',
    'javascript:alert(1)',
    'data:text/html,x',
    '//example.test',
    'https://user:secret@example.test',
    'https://example.test/\npath',
  ])
    assert.equal(safeNewsLink(value), null)
  const tokens = parseNewsInline(
    '**Bold** *italic* `code` [valid](https://example.test/a) ![photo](https://example.test/img) [bad](javascript:alert) <img src=x>',
  )
  assert.equal(tokens.filter((t) => t.kind === 'link').length, 1)
  assert.deepEqual(parseNewsInline('~~strike~~'), [
    { kind: 'strike', value: 'strike' },
  ])
  assert.equal(tokens.find((t) => t.kind === 'link')?.value, 'valid')
  assert.ok(
    tokens.some((t) => t.kind === 'text' && t.value.includes('<img src=x>')),
  )
  assert.ok(
    tokens.some((t) => t.kind === 'text' && t.value.includes('![photo]')),
  )
  assert.ok(tokens.some((t) => t.kind === 'text' && t.value.includes('[bad]')))
})
