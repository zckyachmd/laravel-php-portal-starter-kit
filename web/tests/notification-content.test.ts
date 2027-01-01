import test from 'node:test'
import assert from 'node:assert/strict'
import {
  notificationContent,
  exportReadyTitle,
  exportFeatureLabel,
  announcementScopeLabel,
} from '../src/features/account/api/notification-content.ts'
import {
  notificationNativeIntent,
  notificationHashIntent,
} from '../src/features/account/api/notification-open-intent.ts'
import { decodeAccountNotifications } from '../src/features/account/api/account-notifications.ts'

const en = (english: string) => english
const id = (_english: string, indonesian: string) => indonesian
const notice = {
  id: '0195416a-e718-7000-8000-98b351eac851',
  type: 'account.export_ready',
  created_at: '2026-12-31T12:00:00Z',
  read_at: null,
}
const page = (item: Record<string, unknown>) => ({
  items: [item],
  unread_count: 1,
  next_cursor: null,
})

test('semantic copy covers all nine existing kinds, two locales and registered intent', () => {
  const kinds = [
    'account.authenticator_activated',
    'account.recovery_codes_replaced',
    'account.authenticator_reset_by_admin',
    'account.passkeys_removed_by_admin',
    'account.password_changed',
    'account.push_test',
    'account.export_ready',
    'account.news_published',
    'account.chat_message',
  ] as const
  for (const type of kinds) {
    const english = notificationContent(type, en)
    const indonesian = notificationContent(type, id)
    assert.ok(english.title && english.description)
    assert.ok(indonesian.title && indonesian.description)
    assert.equal(english.category, indonesian.category)
    assert.equal(english.action, indonesian.action)
  }
  assert.equal(exportFeatureLabel('logs.activity', en), 'Activity log')
  assert.equal(
    exportFeatureLabel('announcements.readers', id),
    'Pembaca pengumuman',
  )
  assert.equal(announcementScopeLabel('global', id), 'Pengumuman global')
})

test('authorized export feature and format appear only as an available paired projection', () => {
  const available = {
    ...notice,
    download_available: true,
    download_expires_at: '2026-12-31T13:00:00Z',
    export_feature: 'logs.activity',
    export_format: 'xlsx',
  }
  assert.deepEqual(decodeAccountNotifications(page(available)).items, [
    available,
  ])
  for (const malformed of [
    { ...available, download_available: false },
    { ...available, export_format: 'unknown' },
    { ...available, export_feature: '../private' },
    { ...available, export_format: undefined },
  ])
    assert.throws(() => decodeAccountNotifications(page(malformed)))
  assert.deepEqual(
    decodeAccountNotifications(page({ ...notice, download_available: false }))
      .items,
    [{ ...notice, download_available: false }],
  )
})

test('announcement scope is explicit original publication scope rather than routing team', () => {
  const announcement = {
    ...notice,
    type: 'account.news_published',
    news_available: true,
    news_announcement_id: notice.id,
    news_team_id: '0195416a-e718-7000-8000-98b351eac852',
    news_scope_kind: 'global',
    news_title: 'Authorized title',
    news_expires_at: '2026-12-31T13:00:00Z',
  }
  assert.equal(
    decodeAccountNotifications(page(announcement)).items[0].news_scope_kind,
    'global',
  )
  assert.throws(() =>
    decodeAccountNotifications(
      page({ ...announcement, news_available: false }),
    ),
  )
  assert.throws(() =>
    decodeAccountNotifications(
      page({ ...announcement, news_scope_kind: 'private' }),
    ),
  )
})

test('native click parser accepts exact category only and rejects extra fields, URLs and IDs', () => {
  assert.equal(
    notificationNativeIntent({
      type: 'portal-notification-open',
      kind: 'chat',
    }),
    'chat',
  )
  assert.equal(
    notificationNativeIntent({
      type: 'portal-notification-open',
      kind: 'chat',
      conversation: notice.id,
    }),
    null,
  )
  assert.equal(
    notificationNativeIntent({
      type: 'portal-notification-open',
      kind: 'https://invalid.test',
    }),
    null,
  )
  assert.equal(notificationHashIntent('#portal-notification=export'), 'export')
  assert.equal(
    notificationHashIntent(
      '#portal-notification=export&url=https://invalid.test',
    ),
    null,
  )
})

test('authorized export metadata provides the shared contextual ready title', () => {
  assert.equal(
    exportReadyTitle('logs.activity', (en) => en),
    'Activity log export ready',
  )
  assert.equal(
    exportReadyTitle(undefined, (en) => en),
    'Export ready',
  )
})
