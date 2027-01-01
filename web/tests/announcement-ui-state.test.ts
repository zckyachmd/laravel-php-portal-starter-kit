import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  authorizedAnnouncementDetail,
  dashboardAnnouncementItems,
  defaultAnnouncementScope,
  announcementDraftErrors,
  announcementPolicyDefaults,
  parseAnnouncementInline,
  safeAnnouncementLink,
  validAnnouncementDraft,
  validAnnouncementPin,
  validAnnouncementPolicy,
  visibleAnnouncementItems,
  visibleAnnouncementManagementRows,
  type AnnouncementContext,
  type AnnouncementDraft,
  type AnnouncementReaderDetail,
} from '../src/features/announcements/announcement-state.ts'
const now = Date.parse('2026-12-30T12:00:00Z')
const team: AnnouncementContext = {
    kind: 'team',
    teamId: 'team-a',
    teamName: 'A',
  },
  consoleOnly: AnnouncementContext = { kind: 'console', teamsEnabled: false }
const item = (
  id: string,
  scope: AnnouncementReaderDetail['scope'],
  extra: Partial<AnnouncementReaderDetail> = {},
): AnnouncementReaderDetail => ({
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
  assert.deepEqual(announcementPolicyDefaults, {
    enabled: false,
    default_expiry_days: 30,
    archive_retention_days: 180,
    version: 1,
    push_enabled: false,
    email_enabled: false,
  })
  assert.equal(validAnnouncementPolicy(announcementPolicyDefaults), true)
  for (const value of [0, 366, 1.5, NaN])
    assert.equal(
      validAnnouncementPolicy({
        ...announcementPolicyDefaults,
        default_expiry_days: value,
      }),
      false,
    )
  assert.equal(
    validAnnouncementPolicy({
      ...announcementPolicyDefaults,
      archive_retention_days: 29,
    }),
    false,
  )
  assert.equal(
    validAnnouncementPolicy({
      ...announcementPolicyDefaults,
      archive_retention_days: 365,
    }),
    true,
  )
})
test('draft audience follows exact workspace mode, active team list and distinct bounded target set', () => {
  const draft: AnnouncementDraft = {
    ...defaultAnnouncementScope(consoleOnly),
    title: 'Title',
    body_markdown: 'Plain text',
    pinned: false,
    expiry_days: 30,
  }
  assert.equal(
    validAnnouncementDraft(announcementDraftErrors(draft, consoleOnly, [])),
    true,
  )
  assert.equal(
    announcementDraftErrors({ ...draft, expiry_days: 366 }, consoleOnly, [])
      .expiry,
    true,
  )
  assert.equal(
    announcementDraftErrors({ ...draft, expiry_days: 0 }, consoleOnly, [])
      .expiry,
    true,
  )
  assert.equal(
    announcementDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-a'] },
      consoleOnly,
      ['team-a'],
    ).audience,
    true,
  )
  assert.deepEqual(defaultAnnouncementScope(team), {
    scope_kind: 'teams',
    team_ids: ['team-a'],
  })
  assert.equal(
    announcementDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-a'] },
      team,
      [],
    ).audience,
    true,
  )
  assert.equal(
    announcementDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-b'] },
      team,
      ['team-b'],
    ).audience,
    true,
  )
  const consoleTeams: AnnouncementContext = {
    kind: 'console',
    teamsEnabled: true,
  }
  assert.equal(
    announcementDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-a', 'team-a'] },
      consoleTeams,
      ['team-a'],
    ).audience,
    true,
  )
  assert.equal(
    announcementDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-a', 'team-b'] },
      consoleTeams,
      ['team-a'],
    ).audience,
    true,
  )
  assert.equal(
    announcementDraftErrors(
      { ...draft, scope_kind: 'teams', team_ids: ['team-a', 'team-b'] },
      consoleTeams,
      ['team-a', 'team-b'],
    ).audience,
    false,
  )
  assert.equal(
    announcementDraftErrors(
      { ...draft, title: 'x'.repeat(121) },
      consoleOnly,
      [],
    ).title,
    true,
  )
  assert.equal(
    announcementDraftErrors(
      { ...draft, body_markdown: 'x'.repeat(12001) },
      consoleOnly,
      [],
    ).body,
    true,
  )
  assert.equal(
    announcementDraftErrors({ ...draft, body_markdown: ' ' }, consoleOnly, [])
      .body,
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
    visibleAnnouncementItems(items, team, now).map((i) => i.id),
    ['global', 'own'],
  )
  assert.deepEqual(
    visibleAnnouncementItems(items, consoleOnly, now).map((i) => i.id),
    ['global'],
  )
  assert.equal(
    authorizedAnnouncementDetail(
      ownItem,
      { kind: 'ready', data: { ...ownItem, scope: { kind: 'global' } } },
      team,
      now,
    ),
    null,
  )
  assert.equal(
    authorizedAnnouncementDetail(
      ownItem,
      { kind: 'ready', data: foreign },
      team,
      now,
    ),
    null,
  )
  assert.equal(
    authorizedAnnouncementDetail(ownItem, { kind: 'unavailable' }, team, now),
    null,
  )
  assert.equal(
    authorizedAnnouncementDetail(
      { ...ownItem, canDetail: false },
      { kind: 'ready', data: ownItem },
      team,
      now,
    ),
    null,
  )
  assert.equal(
    authorizedAnnouncementDetail(
      ownItem,
      { kind: 'ready', data: ownItem },
      team,
      now,
    )?.id,
    'own',
  )
})
test('dashboard projection filters unavailable items, sorts pinned then latest and limits to three', () => {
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
  assert.deepEqual(
    dashboardAnnouncementItems({ kind: 'unavailable' }, team, now),
    [],
  )
  assert.deepEqual(
    dashboardAnnouncementItems({ kind: 'ready', data: [foreign] }, team, now),
    [],
  )
  assert.deepEqual(
    dashboardAnnouncementItems(
      { kind: 'ready', data: [globalItem, foreign, ownItem, older, next] },
      team,
      now,
    ).map((i) => i.id),
    ['own', 'next', 'global'],
  )
})
test('pinned global precedes pinned team even when team pin is newer', () => {
  const globalPin = item(
    'global-pin',
    { kind: 'global' },
    { pinned: true, published_at: '2026-12-28T12:00:00Z' },
  )
  assert.deepEqual(
    dashboardAnnouncementItems(
      { kind: 'ready', data: [ownItem, globalPin, globalItem] },
      team,
      now,
    ).map((i) => i.id),
    ['global-pin', 'own', 'global'],
  )
})
test('timed pins enforce future and exact expiry bounds; expired cached pin becomes ordinary', () => {
  const expiry = '2026-12-31T12:00:00Z'
  assert.equal(
    validAnnouncementPin('2026-12-30T12:01:00Z', expiry, 30, now),
    true,
  )
  assert.equal(validAnnouncementPin(expiry, expiry, 30, now), true)
  assert.equal(
    validAnnouncementPin('2026-12-31T12:00:01Z', expiry, 30, now),
    false,
  )
  assert.equal(
    validAnnouncementPin('2026-12-30T12:00:00Z', expiry, 30, now),
    false,
  )
  assert.equal(validAnnouncementPin(null, null, 1, now), false)
  const elapsed = {
    ...ownItem,
    pinned: true,
    pinned_until: '2026-12-30T11:59:00Z',
  }
  assert.equal(visibleAnnouncementItems([elapsed], team, now)[0]?.pinned, false)
  assert.equal(
    authorizedAnnouncementDetail(
      elapsed,
      { kind: 'ready', data: elapsed },
      team,
      now,
    )?.pinned,
    false,
  )
})
test('Markdown only creates explicit HTTPS links, never raw HTML/image/embed or unsafe URL', () => {
  assert.equal(
    safeAnnouncementLink('https://example.test/a'),
    'https://example.test/a',
  )
  for (const value of [
    'http://example.test',
    'javascript:alert(1)',
    'data:text/html,x',
    '//example.test',
    'https://user:secret@example.test',
    'https://example.test/\npath',
  ])
    assert.equal(safeAnnouncementLink(value), null)
  const tokens = parseAnnouncementInline(
    '**Bold** *italic* `code` [valid](https://example.test/a) ![photo](https://example.test/img) [bad](javascript:alert) <img src=x>',
  )
  assert.equal(tokens.filter((t) => t.kind === 'link').length, 1)
  assert.deepEqual(parseAnnouncementInline('~~strike~~'), [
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

test('management rows distinguish Console audience columns from own-team scope', () => {
  const rows = [{ scope_kind: 'global' }, { scope_kind: 'teams' }] as const
  assert.deepEqual(visibleAnnouncementManagementRows(rows, team), [rows[1]])
  assert.deepEqual(visibleAnnouncementManagementRows(rows, consoleOnly), [
    rows[0],
  ])
  assert.deepEqual(
    visibleAnnouncementManagementRows(rows, {
      kind: 'console',
      teamsEnabled: true,
    }),
    rows,
  )
})
