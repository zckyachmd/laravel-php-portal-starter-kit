import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeAnnouncementDetail,
  decodeAnnouncementList,
} from '../src/features/announcements/api/announcement-client.ts'
import { validateAnnouncementSearch } from '../src/features/announcements/announcement-route-state.ts'
const id = '0195416a-e718-7000-8000-98b351eac851'
const value = {
  id,
  title: 'Synthetic title',
  excerpt: 'Synthetic excerpt',
  scope: { kind: 'global' },
  pinned: false,
  published_at: '2026-12-30T11:00:00Z',
  updated_at: '2026-12-30T11:00:00Z',
  expires_at: '2026-12-31T11:00:00Z',
  actorLabel: null,
  canDetail: true,
  unread: false,
}
test('reader decoder returns exact minimal fields and validates unique current response shape', () => {
  assert.deepEqual(
    decodeAnnouncementList({ data: [{ ...value, raw: 'ignored' }] }),
    [value],
  )
  assert.deepEqual(
    decodeAnnouncementDetail({
      ...value,
      body_markdown: 'Synthetic body',
      raw: 'ignored',
    }),
    { ...value, body_markdown: 'Synthetic body' },
  )
  assert.throws(() => decodeAnnouncementList({ data: [value, value] }))
  assert.throws(() =>
    decodeAnnouncementDetail({
      ...value,
      body_markdown: '',
      scope: { kind: 'team' },
    }),
  )
  assert.throws(() =>
    decodeAnnouncementList({ data: [{ ...value, unread: 'false' }] }),
  )
})
test('reader accepts explicit timed pin timestamp and denies ambiguous time', () => {
  const pinned_until = '2026-12-30T20:00:00+07:00'
  assert.equal(
    decodeAnnouncementList({
      data: [{ ...value, pinned: true, pinned_until }],
    })[0].pinned_until,
    pinned_until,
  )
  assert.throws(() =>
    decodeAnnouncementList({
      data: [{ ...value, pinned: true, pinned_until: '2026-12-30T20:00:00' }],
    }),
  )
})
test('shareable News URL accepts only bounded feed state and one exact identifier', () => {
  assert.deepEqual(
    validateAnnouncementSearch({
      search: 'x'.repeat(130),
      audience: 'team',
      unread: true,
      id,
      foreign: 'ignore',
    }),
    { search: 'x'.repeat(120), audience: 'team', unread: true, id },
  )
  assert.deepEqual(
    validateAnnouncementSearch({
      id: '../private',
      audience: 'unknown',
      unread: 'unknown',
    }),
    {
      search: undefined,
      id: undefined,
      audience: undefined,
      unread: undefined,
    },
  )
})

import {
  decodeAnnouncementSettings,
  decodeAnnouncementManagementDetail,
} from '../src/features/announcements/api/announcement-client.ts'
import { validateAnnouncementManagementSearch } from '../src/features/announcements/announcement-route-state.ts'
import { permitsSessionPath } from '../src/features/auth/api/session-state.ts'
const settings = {
  version: 3,
  enabled: true,
  default_expiry_days: 45,
  archive_retention_days: 180,
  push_enabled: false,
  email_enabled: false,
  deployment_available: true,
  capabilities: { canView: true, canManage: true, canActivate: false },
  delivery: { push: 'available', email: 'off' },
}
test('settings decode current actual policy and accepts optional email and rejects invalid version', () => {
  const result = decodeAnnouncementSettings(settings)
  assert.equal(result.policy.default_expiry_days, 45)
  assert.equal(result.capabilities.canActivate, false)
  assert.equal(result.delivery.push, 'available')
  assert.equal(
    decodeAnnouncementSettings({ ...settings, email_enabled: true }).policy
      .email_enabled,
    true,
  )
  assert.throws(() => decodeAnnouncementSettings({ ...settings, version: 0 }))
  assert.throws(() =>
    decodeAnnouncementSettings({
      ...settings,
      delivery: { push: 'available', email: 'invalid' },
    }),
  )
})
test('management projection validates same exact scope and strips extra content', () => {
  const row = {
    id,
    title: 'Draft',
    status: 'draft',
    scope_kind: 'global',
    audienceLabel: 'Global',
    updated_at: '2026-12-30T10:00:00Z',
    published_at: null,
    archived_at: null,
    revision: 1,
    publish_generation: 0,
    expiry_days: 45,
    expires_at: null,
    updatedAfterPublish: false,
    capabilities: {
      canDetail: true,
      canEdit: true,
      canPublish: false,
      canArchive: false,
      canViewDelivery: false,
    },
    body_markdown: 'Draft body',
    team_ids: [],
    pinned: false,
  }
  const decoded = decodeAnnouncementManagementDetail({
    ...row,
    privateData: 'discard',
  })
  assert.deepEqual(decoded.draft, {
    title: 'Draft',
    body_markdown: 'Draft body',
    scope_kind: 'global',
    team_ids: [],
    pinned: false,
    expiry_days: 45,
  })
  assert.equal(decoded.capabilities.canPublish, false)
  assert.throws(() =>
    decodeAnnouncementManagementDetail({
      ...row,
      scope_kind: 'teams',
      team_ids: [],
    }),
  )
  assert.throws(() =>
    decodeAnnouncementManagementDetail({ ...row, team_ids: [id] }),
  )
  assert.deepEqual(
    validateAnnouncementManagementSearch({
      page: 2,
      status: 'published',
      audience: 'global',
    }),
    { search: undefined, page: 2, status: 'published', audience: 'global' },
  )
})
test('route boundary admits only exact authenticated News or current workspace route shape; no public or cross-context App route', () => {
  assert.equal(permitsSessionPath('guest', '/news'), false)
  assert.equal(permitsSessionPath('authenticated', '/news'), false)
  assert.equal(permitsSessionPath('authenticated', '/news/manage'), false)
  assert.equal(
    permitsSessionPath('authenticated', '/settings/modules/news'),
    false,
  )
  assert.equal(permitsSessionPath('guest', '/announcements'), false)
  assert.equal(permitsSessionPath('authenticated', '/announcements'), true)
  assert.equal(
    permitsSessionPath('team_workspace', '/announcements/manage'),
    false,
  )
  assert.equal(
    permitsSessionPath(
      'team_workspace',
      `/workspace/${id}/announcements/manage`,
    ),
    true,
  )
  assert.equal(
    permitsSessionPath(
      'team_workspace',
      `/workspace/${id}/announcements/unregistered`,
    ),
    false,
  )
  assert.equal(permitsSessionPath('team_workspace', '/news/manage'), false)
  assert.equal(
    permitsSessionPath('authenticated', '/settings/modules/announcements'),
    true,
  )
  assert.equal(
    permitsSessionPath('team_workspace', `/workspace/${id}/news/manage`),
    false,
  )
  assert.equal(
    permitsSessionPath('team_workspace', `/workspace/${id}/news/unregistered`),
    false,
  )
})

test('dedicated announcement create and edit routes are admitted only in the correct session context', () => {
  for (const suffix of ['/create', '/' + id + '/edit']) {
    const app = '/announcements/manage' + suffix
    const team = `/workspace/${id}/announcements/manage` + suffix
    assert.equal(permitsSessionPath('authenticated', app), true)
    assert.equal(permitsSessionPath('team_workspace', app), false)
    assert.equal(permitsSessionPath('guest', app), false)
    assert.equal(permitsSessionPath('authenticated', team), true)
    assert.equal(permitsSessionPath('team_workspace', team), true)
    assert.equal(permitsSessionPath('guest', team), false)
  }
  for (const path of [
    '/announcements/manage/' + id,
    `/workspace/${id}/announcements/manage/${id}`,
  ]) {
    assert.equal(permitsSessionPath('authenticated', path), false)
    assert.equal(permitsSessionPath('team_workspace', path), false)
  }
  assert.equal(
    permitsSessionPath(
      'authenticated',
      '/announcements/manage/invalid/nested/extra',
    ),
    false,
  )
})
