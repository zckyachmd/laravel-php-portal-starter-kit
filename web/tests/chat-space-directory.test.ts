import test from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeHistory,
  decodeChatTyping,
  getCombinedChatDirectory,
  decodeSpaceDirectory,
} from '../src/features/chat/api/chat-client.ts'

const space = '01912345-1234-7777-8888-123456789001'
const participant = '01912345-1234-7777-8888-123456789002'
const row = {
  id: space,
  kind: 'channel',
  name: 'General',
  visibility: 'team',
  built_in: true,
  roster_version: 1,
  membership_state: 'not_joined',
  participant: null,
  can_join: true,
  can_readmit: false,
  can_send: false,
  can_manage: false,
}
const directory = (data: unknown[]) =>
  decodeSpaceDirectory({
    data,
    policy_version: 1,
    message_max_characters: 4000,
    markdown_enabled: true,
    links_enabled: false,
    can_view_channels: true,
    can_view_groups: true,
    can_create_channel: true,
    can_create_group: false,
  })
test('General is not a joined room until the server admits it', () => {
  const entry = directory([row]).entries[0]
  assert.equal(entry.epoch, 0)
  assert.equal(entry.participantId, null)
  assert.equal(entry.requiresReadmission, true)
  assert.equal(entry.canSend, false)
  assert.equal(entry.canJoin, true)
  const admitted = directory([
    {
      ...row,
      membership_state: 'joined',
      participant: { id: participant, epoch: 1, role: 'member' },
      can_join: false,
      can_send: true,
    },
  ]).entries[0]
  assert.equal(admitted.epoch, 1)
  assert.equal(admitted.requiresReadmission, false)
  assert.equal(admitted.canSend, true)
})
test('reject stale or fabricated space membership and impossible capabilities', () => {
  for (const invalid of [
    { ...row, membership_state: 'joined' },
    { ...row, can_send: true },
    { ...row, kind: 'private_group' },
    { ...row, visibility: 'private' },
    { ...row, can_readmit: true },
    { ...row, can_manage: true },
  ])
    assert.throws(() => directory([invalid]))
  assert.throws(() => directory([row, row]))
})
test('space author names are explicit or neutral and never grant edit on another author', () => {
  const message = {
    id: space,
    author_participant_id: participant,
    author_label: null,
    version: 1,
    sequence: 1,
    own: false,
    state: 'active',
    created_at: '2026-12-31T00:00:00Z',
    edited_at: null,
    body: 'Test',
    can_edit: false,
    can_delete: false,
  }
  assert.equal(
    decodeHistory({ messages: [message], next_cursor: null }, true).messages[0]
      .authorLabel,
    null,
  )
  assert.throws(() =>
    decodeHistory(
      { messages: [{ ...message, can_edit: true }], next_cursor: null },
      true,
    ),
  )
  assert.throws(() =>
    decodeHistory(
      {
        messages: [{ ...message, author_label: undefined }],
        next_cursor: null,
      },
      true,
    ),
  )
})

test('typing hints only accept bounded authoritative current signals', () => {
  assert.deepEqual(
    decodeChatTyping({ typing: true, expires_in_ms: 4000 }, 'direct'),
    { count: 1, names: [], expiresIn: 4000 },
  )
  assert.deepEqual(
    decodeChatTyping(
      { typing_count: 2, names: ['A', 'B'], expires_in_ms: 3000 },
      'channel',
    ),
    { count: 2, names: ['A', 'B'], expiresIn: 3000 },
  )
  assert.throws(() =>
    decodeChatTyping({ typing: true, expires_in_ms: 0 }, 'direct'),
  )
  assert.throws(() =>
    decodeChatTyping(
      { typing_count: 13, names: [], expires_in_ms: 5000 },
      'channel',
    ),
  )
  assert.throws(() =>
    decodeChatTyping(
      { typing_count: 1, names: ['A', 'B'], expires_in_ms: 5000 },
      'private_group',
    ),
  )
  assert.throws(() =>
    decodeChatTyping(
      { typing_count: 1, names: ['A'], expires_in_ms: 5001 },
      'channel',
    ),
  )
})

test('typed space focus never requests a direct conversation fallback', async () => {
  const original = globalThis.fetch
  const calls: string[] = []
  globalThis.fetch = async (input) => {
    const path = String(input)
    calls.push(path)
    if (path.includes('/direct-conversations'))
      return new Response(null, { status: 404 })
    return Response.json({
      data: [row],
      policy_version: 1,
      message_max_characters: 4000,
      markdown_enabled: true,
      links_enabled: false,
      can_view_channels: true,
      can_view_groups: false,
      can_create_channel: true,
      can_create_group: false,
    })
  }
  try {
    const result = await getCombinedChatDirectory(
      space,
      '',
      1,
      new AbortController().signal,
      space,
      'channel',
    )
    assert.equal(result.focused?.kind, 'channel')
    assert.equal(result.focused?.id, space)
    assert.equal(result.canStart, false)
    assert.ok(calls.some((path) => path.endsWith('/spaces')))
    assert.ok(
      calls.some(
        (path) =>
          path.includes('/direct-conversations?') && !path.includes('focus='),
      ),
    )
    const mismatched = await getCombinedChatDirectory(
      space,
      '',
      1,
      new AbortController().signal,
      space,
      'private_group',
    )
    assert.equal(mismatched.focused, null)
  } finally {
    globalThis.fetch = original
  }
})
