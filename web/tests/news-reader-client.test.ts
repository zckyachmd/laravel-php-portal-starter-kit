import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeNewsDetail,
  decodeNewsList,
} from '../src/features/news/api/news-client.ts'
import { validateNewsSearch } from '../src/features/news/news-route-state.ts'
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
  assert.deepEqual(decodeNewsList({ data: [{ ...value, raw: 'ignored' }] }), [
    value,
  ])
  assert.deepEqual(
    decodeNewsDetail({
      ...value,
      body_markdown: 'Synthetic body',
      raw: 'ignored',
    }),
    { ...value, body_markdown: 'Synthetic body' },
  )
  assert.throws(() => decodeNewsList({ data: [value, value] }))
  assert.throws(() =>
    decodeNewsDetail({ ...value, body_markdown: '', scope: { kind: 'team' } }),
  )
  assert.throws(() => decodeNewsList({ data: [{ ...value, unread: 'false' }] }))
})
test('shareable News URL accepts only bounded feed state and one exact identifier', () => {
  assert.deepEqual(
    validateNewsSearch({
      search: 'x'.repeat(130),
      audience: 'team',
      unread: true,
      id,
      foreign: 'ignore',
    }),
    { search: 'x'.repeat(120), audience: 'team', unread: true, id },
  )
  assert.deepEqual(
    validateNewsSearch({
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
  decodeNewsSettings,
  decodeNewsManagementDetail,
} from '../src/features/news/api/news-client.ts'
import { validateNewsManagementSearch } from '../src/features/news/news-route-state.ts'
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
test('settings decode current actual policy and rejects unimplemented email or invalid version', () => {
  const result = decodeNewsSettings(settings)
  assert.equal(result.policy.default_expiry_days, 45)
  assert.equal(result.capabilities.canActivate, false)
  assert.equal(result.delivery.push, 'available')
  assert.throws(() => decodeNewsSettings({ ...settings, email_enabled: true }))
  assert.throws(() => decodeNewsSettings({ ...settings, version: 0 }))
  assert.throws(() =>
    decodeNewsSettings({
      ...settings,
      delivery: { push: 'available', email: 'available' },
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
  const decoded = decodeNewsManagementDetail({ ...row, privateData: 'discard' })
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
    decodeNewsManagementDetail({ ...row, scope_kind: 'teams', team_ids: [] }),
  )
  assert.throws(() => decodeNewsManagementDetail({ ...row, team_ids: [id] }))
  assert.deepEqual(
    validateNewsManagementSearch({
      page: 2,
      status: 'published',
      audience: 'global',
    }),
    { search: undefined, page: 2, status: 'published', audience: 'global' },
  )
})
test('route boundary admits only exact authenticated News or current workspace route shape; no public or cross-context App route', () => {
  assert.equal(permitsSessionPath('guest', '/news'), false)
  assert.equal(permitsSessionPath('team_workspace', '/news/manage'), false)
  assert.equal(
    permitsSessionPath('authenticated', '/settings/modules/news'),
    true,
  )
  assert.equal(
    permitsSessionPath('team_workspace', `/workspace/${id}/news/manage`),
    true,
  )
  assert.equal(
    permitsSessionPath('team_workspace', `/workspace/${id}/news/unregistered`),
    false,
  )
})
