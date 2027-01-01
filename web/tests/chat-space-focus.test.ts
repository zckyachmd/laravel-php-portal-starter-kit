import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeAccountNotifications } from '../src/features/account/api/account-notifications.ts'
import { chatNoticeTarget } from '../src/features/account/api/notification-action-state.ts'
import { validateWorkspaceChatSearch } from '../src/features/chat/chat-scope-state.ts'
import {
  quickChatRoomKey,
  miniDraftForRoom,
  matchesMiniChatDraft,
} from '../src/features/chat/mini-chat-state.ts'

const team = '01912345-1234-7777-8888-123456789001'
const room = '01912345-1234-7777-8888-123456789002'
const notice = {
  id: '01912345-1234-7777-8888-123456789003',
  type: 'account.chat_message',
  created_at: '2026-12-31T00:00:00Z',
  read_at: null,
  chat_available: true,
  chat_space_id: room,
  chat_space_kind: 'channel',
  chat_team_id: team,
}
const decode = (value: unknown) =>
  decodeAccountNotifications({
    items: [value],
    unread_count: 1,
    next_cursor: null,
  }).items[0]

test('space notice decodes one exact kind and team without message content', () => {
  const decoded = decode({ ...notice, body: 'private' })
  assert.deepEqual(decoded, notice)
  for (const invalid of [
    { ...notice, chat_conversation_id: room },
    { ...notice, chat_space_kind: 'direct' },
    { ...notice, chat_team_id: null },
    { ...notice, chat_available: false },
  ])
    assert.throws(() => decode(invalid))
  const session = {
    state: 'team_workspace',
    chat_access: { application: false, teams: [team] },
  }
  assert.deepEqual(
    chatNoticeTarget(decoded, session, { kind: 'team', teamId: team }, true),
    { scope: team, teamId: team, conversation: room, kind: 'channel' },
  )
  assert.equal(
    chatNoticeTarget(decoded, session, { kind: 'console' }, true),
    null,
  )
  assert.equal(
    chatNoticeTarget(decoded, session, { kind: 'team', teamId: room }, true),
    null,
  )
})

test('space focus and cached room draft never alias direct or other kinds', () => {
  assert.deepEqual(
    validateWorkspaceChatSearch({ conversation: room, kind: 'channel' }),
    { conversation: room, kind: 'channel' },
  )
  const direct = { scope: team, conversation: room }
  const channel = { ...direct, kind: 'channel' as const }
  assert.notEqual(quickChatRoomKey(direct), quickChatRoomKey(channel))
  const draft = { ...channel, epoch: 1, authority: 'test', text: 'draft' }
  assert.equal(miniDraftForRoom(draft, direct), null)
  assert.equal(
    matchesMiniChatDraft(draft, 'test', {
      id: room,
      kind: 'direct',
      epoch: 1,
      requiresReadmission: false,
      canSend: true,
    }),
    false,
  )
  assert.equal(
    matchesMiniChatDraft(draft, 'test', {
      id: room,
      kind: 'channel',
      epoch: 1,
      requiresReadmission: false,
      canSend: true,
    }),
    true,
  )
})
