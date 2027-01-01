import assert from 'node:assert/strict'
import test from 'node:test'
import {
  backToQuickChatList,
  dismissQuickChatRoom,
  quickChatScrollOffset,
  quickChatRestoreTop,
  matchesMiniChatDraft,
  miniDraftForScope,
  miniDraftForRoom,
  openQuickChatRoom,
  quickChatRoomKey,
  quickChatCapacity,
  setQuickChatExpanded,
  visibleQuickChatRooms,
  type QuickChatRoom,
} from '../src/features/chat/mini-chat-state.ts'

const draft = {
  scope: 'team-a',
  conversation: 'c1',
  epoch: 2,
  authority: 'revision-a',
  text: 'Synthetic unsent draft',
}
const row = { id: 'c1', epoch: 2, requiresReadmission: false, canSend: true }

test('mini chat retains unsent draft only for exact scope and fresh current authority', () => {
  assert.equal(miniDraftForScope(draft, 'team-a'), draft)
  assert.equal(miniDraftForScope(draft, 'team-b'), null)
  assert.equal(miniDraftForScope(draft, 'app'), null)
  assert.equal(matchesMiniChatDraft(draft, 'revision-a', row), true)
  assert.equal(matchesMiniChatDraft(draft, 'revision-b', row), false)
  assert.equal(
    matchesMiniChatDraft(draft, 'revision-a', { ...row, epoch: 3 }),
    false,
  )
  assert.equal(
    matchesMiniChatDraft(draft, 'revision-a', {
      ...row,
      requiresReadmission: true,
    }),
    false,
  )
  assert.equal(
    matchesMiniChatDraft(draft, 'revision-a', { ...row, canSend: false }),
    false,
  )
  assert.equal(matchesMiniChatDraft(draft, 'revision-a', undefined), false)
  assert.equal(
    matchesMiniChatDraft(draft, 'revision-a', { ...row, id: 'c2' }),
    false,
  )
})

test('room capacity is responsive and overflow rooms stay restorable instead of being discarded', () => {
  assert.deepEqual([390, 1024, 1440].map(quickChatCapacity), [1, 2, 3])
  let rooms: QuickChatRoom[] = []
  for (const id of ['a', 'b', 'c', 'd'])
    rooms = openQuickChatRoom(rooms, {
      scope: 'team-a',
      conversation: id,
      label: id,
    })
  assert.deepEqual(
    visibleQuickChatRooms(rooms, 'team-a', 3).map((r) => r.conversation),
    ['b', 'c', 'd'],
  )
  assert.deepEqual(
    visibleQuickChatRooms(rooms, 'team-a', 1).map((r) => r.conversation),
    ['d'],
  )
  assert.deepEqual(visibleQuickChatRooms(rooms, 'team-b', 3), [])
  assert.equal(rooms.length, 4)
  rooms = setQuickChatExpanded(rooms, quickChatRoomKey(rooms[3]!), false)
  assert.deepEqual(
    visibleQuickChatRooms(rooms, 'team-a', 2).map((r) => r.conversation),
    ['b', 'c'],
  )
  rooms = setQuickChatExpanded(rooms, quickChatRoomKey(rooms[0]!), true)
  assert.deepEqual(
    visibleQuickChatRooms(rooms, 'team-a', 2).map((r) => r.conversation),
    ['c', 'a'],
  )
  assert.equal(rooms.length, 4)
})
test('room keys and drafts do not alias across different rooms or teams, and hard cap never removes existing rooms', () => {
  const same = { scope: 'team-a', conversation: 'c1' }
  const other = { scope: 'team-a', conversation: 'c2' }
  const otherTeam = { scope: 'team-b', conversation: 'c1' }
  assert.equal(miniDraftForRoom(draft, same), draft)
  assert.equal(miniDraftForRoom(draft, other), null)
  assert.equal(miniDraftForRoom(draft, otherTeam), null)
  assert.notEqual(quickChatRoomKey(same), quickChatRoomKey(otherTeam))
  let rooms: QuickChatRoom[] = []
  for (let i = 0; i < 9; i++)
    rooms = openQuickChatRoom(rooms, {
      scope: 'team-a',
      conversation: String(i),
      label: String(i),
    })
  assert.equal(rooms.length, 8)
  assert.equal(rooms[0]?.conversation, '0')
  rooms = openQuickChatRoom(rooms, {
    scope: 'team-a',
    conversation: '0',
    label: 'Updated',
  })
  assert.equal(rooms.length, 8)
  assert.equal(rooms.at(-1)?.label, 'Updated')
})

test('Back preserves tracked rooms and does not collapse an unrelated scope', () => {
  const rooms = [
    { scope: 'team-a', conversation: 'c1', label: 'A', expanded: true },
    { scope: 'team-a', conversation: 'c2', label: 'B', expanded: true },
    { scope: 'team-b', conversation: 'c1', label: 'C', expanded: true },
  ]
  const key = quickChatRoomKey(rooms[0]!)
  const back = backToQuickChatList(rooms, 'team-a', key)
  assert.equal(back.length, 3)
  assert.equal(back[0]?.expanded, false)
  assert.equal(back[1]?.expanded, true)
  assert.equal(back[2]?.expanded, true)
  assert.deepEqual(backToQuickChatList(rooms, 'team-b', key), rooms)
  assert.equal(miniDraftForRoom(draft, back[0]!), draft)
  assert.equal(setQuickChatExpanded(back, key, true).at(-1)?.conversation, 'c1')
})
test('scroll restore keeps relative position from latest messages and clamps after a shorter fresh read', () => {
  const offset = quickChatScrollOffset(1000, 250, 300)
  assert.equal(offset, 450)
  assert.equal(quickChatRestoreTop(1000, 250, offset), 300)
  assert.equal(quickChatRestoreTop(1200, 250, offset), 500)
  assert.equal(quickChatRestoreTop(400, 250, offset), 0)
  assert.equal(quickChatRestoreTop(1000, 250, 0), 750)
})

test('dismissing a minimized tray entry leaves other rooms and the unsent draft intact', () => {
  const room = {
    scope: draft.scope,
    conversation: draft.conversation,
    label: 'A',
    expanded: false,
  }
  const other = {
    scope: draft.scope,
    conversation: 'c2',
    label: 'B',
    expanded: false,
  }
  const rooms = [room, other]
  const dismissed = dismissQuickChatRoom(rooms, quickChatRoomKey(room))
  assert.deepEqual(dismissed, [other])
  const restored = openQuickChatRoom(dismissed, room)
  assert.equal(restored.length, 2)
  assert.equal(miniDraftForRoom(draft, restored.at(-1)!), draft)
})
