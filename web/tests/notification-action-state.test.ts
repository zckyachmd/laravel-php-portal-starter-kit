import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  notificationAction,
  notificationRouteOpened,
  chatNoticeTarget,
} from '../src/features/account/api/notification-action-state.ts'

test('notification row chooses a single registered action under current admission', () => {
  const exportNotice = {
    type: 'account.export_ready' as const,
    download_available: true,
  }
  assert.equal(notificationAction(exportNotice, true), 'download')
  assert.equal(notificationAction(exportNotice, false), 'unavailable')
  assert.equal(
    notificationAction({ ...exportNotice, download_available: false }, true),
    'unavailable',
  )
  assert.equal(
    notificationAction({ type: 'account.export_ready' }, true),
    'unavailable',
  )
  for (const type of [
    'account.authenticator_activated',
    'account.recovery_codes_replaced',
    'account.authenticator_reset_by_admin',
    'account.passkeys_removed_by_admin',
    'account.password_changed',
  ] as const) {
    assert.equal(notificationAction({ type }, true), 'security')
    assert.equal(notificationAction({ type }, false), 'unavailable')
  }
  assert.equal(
    notificationAction({ type: 'account.push_test' }, true),
    'acknowledge',
  )
  assert.equal(
    notificationAction({ type: 'account.push_test' }, false),
    'unavailable',
  )
})

test('Chat notice action never changes scope, admits only the current exact authorized conversation', () => {
  const conversation = '0195416a-e718-7000-8000-98b351eac851',
    team = '0195416a-e718-7000-8000-98b351eac852',
    otherTeam = '0195416a-e718-7000-8000-98b351eac853'
  const notice = {
    type: 'account.chat_message' as const,
    chat_available: true,
    chat_conversation_id: conversation,
    chat_team_id: team,
  }
  const session = {
    state: 'authenticated',
    chat_access: { application: true, teams: [team, otherTeam] },
  }
  assert.equal(notificationAction(notice, true), 'chat')
  assert.equal(
    notificationAction({ ...notice, chat_available: false }, true),
    'unavailable',
  )
  assert.equal(notificationAction(notice, false), 'unavailable')
  assert.deepEqual(
    chatNoticeTarget(notice, session, { kind: 'team', teamId: team }, true),
    { scope: team, conversation, teamId: team },
  )
  assert.equal(
    chatNoticeTarget(
      notice,
      session,
      { kind: 'team', teamId: otherTeam },
      true,
    ),
    null,
  )
  assert.equal(
    chatNoticeTarget(notice, session, { kind: 'console' }, true),
    null,
  )
  assert.equal(
    chatNoticeTarget(
      notice,
      { ...session, chat_access: { application: true, teams: [otherTeam] } },
      { kind: 'team', teamId: team },
      true,
    ),
    null,
  )
  assert.equal(
    chatNoticeTarget(notice, session, { kind: 'team', teamId: team }, false),
    null,
  )
  assert.equal(
    chatNoticeTarget(
      { ...notice, chat_available: false },
      session,
      { kind: 'team', teamId: team },
      true,
    ),
    null,
  )
  assert.deepEqual(
    chatNoticeTarget(
      { ...notice, chat_team_id: null },
      session,
      { kind: 'console' },
      true,
    ),
    { scope: 'app', conversation, teamId: null },
  )
  assert.equal(
    chatNoticeTarget(
      { ...notice, chat_team_id: null },
      session,
      { kind: 'team', teamId: team },
      true,
    ),
    null,
  )
})

test('a fulfilled navigation only acknowledges the exact destination and query', () => {
  assert.equal(
    notificationRouteOpened(
      '/chat',
      { conversation: 'room-b' },
      { pathname: '/chat', search: { conversation: 'room-a' } },
    ),
    false,
  )
  assert.equal(
    notificationRouteOpened(
      '/account/security',
      {},
      { pathname: '/account/profile', search: {} },
    ),
    false,
  )
  assert.equal(
    notificationRouteOpened(
      '/announcements',
      { id: 'current' },
      { pathname: '/announcements/', search: { id: 'current', filter: 'all' } },
    ),
    true,
  )
  assert.equal(
    notificationRouteOpened(
      '/workspace/team/chat',
      { kind: 'channel' },
      { pathname: '/workspace/other/chat', search: { kind: 'channel' } },
    ),
    false,
  )
})

test('notification rendering keeps a single native button and shared skeleton anatomy', () => {
  const row = readFileSync(
    new URL(
      '../src/components/shared/portal-notification-item.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const shell = readFileSync(
    new URL('../src/components/shared/portal-shell.tsx', import.meta.url),
    'utf8',
  )
  assert.equal((row.match(/<button\b/g) ?? []).length, 1)
  assert.match(row, /<time[\s\S]*dateTime=/)
  assert.match(row, /aria-busy=\{pending/)
  assert.match(row, /PortalNotificationSkeleton/)
  assert.match(shell, /<PortalNotificationItem/)
  assert.match(shell, /<PortalNotificationSkeleton/)
  assert.match(shell, /portal-inbox-refresh-error/)
})

test('announcement intent is admitted only with current source availability', () => {
  assert.equal(
    notificationAction(
      { type: 'account.news_published', news_available: true },
      true,
    ),
    'announcement',
  )
  assert.equal(
    notificationAction(
      { type: 'account.news_published', news_available: false },
      true,
    ),
    'unavailable',
  )
})
