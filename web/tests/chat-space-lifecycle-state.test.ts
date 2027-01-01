import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeDiscoverableChannels,
  decodeIncomingInvitations,
  decodeInviteRecipients,
  decodeSpaceMembers,
  decodeJoinReceipt,
  decodeInviteReceipt,
  decodeRosterReceipt,
  lifecycleActions,
} from '../src/features/chat/chat-space-lifecycle-state.ts'
const a = '10000000-0000-4000-8000-000000000001'
const b = '10000000-0000-4000-8000-000000000002'
const c = '10000000-0000-4000-8000-000000000003'
const raw = {
  id: a,
  kind: 'channel',
  name: 'Operations',
  visibility: 'team',
  built_in: false,
  roster_version: 7,
  membership_state: 'not_joined',
  participant: null,
  can_join: true,
  can_readmit: false,
  can_send: false,
  can_manage: false,
}
const directory = (row: unknown) => ({ can_view_channels: true, data: [row] })
test('discovery accepts only team-visible custom channel metadata and never built-in or private names', () => {
  const [row] = decodeDiscoverableChannels(directory(raw))
  assert.equal(row.canJoin, true)
  assert.equal(row.participantId, null)
  assert.throws(() =>
    decodeDiscoverableChannels(directory({ ...raw, built_in: true })),
  )
  assert.throws(() =>
    decodeDiscoverableChannels(directory({ ...raw, visibility: 'private' })),
  )
  assert.throws(() =>
    decodeDiscoverableChannels(directory({ ...raw, kind: 'private_group' })),
  )
  assert.throws(() =>
    decodeDiscoverableChannels(directory({ ...raw, can_manage: true })),
  )
  assert.throws(() =>
    decodeDiscoverableChannels({ can_view_channels: false, data: [raw] }),
  )
})
test('only current joined role and exact server management flags reveal actions', () => {
  const [row] = decodeDiscoverableChannels(
    directory({
      ...raw,
      membership_state: 'joined',
      participant: { id: b, role: 'manager', epoch: 3 },
      can_join: false,
      can_manage: true,
    }),
  )
  assert.deepEqual(lifecycleActions(row), {
    members: true,
    manage: true,
    invite: false,
    leave: false,
  })
  assert.equal(lifecycleActions({ ...row, visibility: 'private' }).invite, true)
  assert.equal(lifecycleActions({ ...row, builtIn: true }).manage, false)
  assert.deepEqual(lifecycleActions({ ...row, requiresReadmission: true }), {
    members: false,
    manage: false,
    invite: false,
    leave: false,
  })
  assert.equal(
    lifecycleActions({ ...row, role: 'member', canManage: false }).leave,
    true,
  )
})
test('member target controls fail closed on absent or malformed capabilities', () => {
  const own = {
    id: a,
    identity: b,
    name: 'Manager',
    role: 'manager',
    epoch: 2,
    own: true,
  }
  const other = {
    id: b,
    identity: c,
    name: 'Member',
    role: 'member',
    epoch: 3,
    own: false,
  }
  const result = decodeSpaceMembers({ data: [own, other], roster_version: 5 })
  assert.equal(result.data[1].canTransferTo, false)
  assert.equal(result.data[1].canRemove, false)
  const explicit = decodeSpaceMembers({
    data: [own, { ...other, can_transfer_to: true, can_remove: true }],
    roster_version: 5,
  })
  assert.equal(explicit.data[1].canTransferTo, true)
  assert.throws(() =>
    decodeSpaceMembers({
      data: [{ ...own, can_remove: true }],
      roster_version: 5,
    }),
  )
  assert.throws(() =>
    decodeSpaceMembers({
      data: [own, { ...other, can_transfer_to: 'true' }],
      roster_version: 5,
    }),
  )
  assert.throws(() =>
    decodeSpaceMembers({ data: [own, own], roster_version: 5 }),
  )
})
test('incoming invitations bind kind, exact immutable identity and epoch', () => {
  const invite = {
    id: a,
    kind: 'private_group',
    space_id: b,
    name: 'Private',
    roster_version: 3,
    revision: 2,
    previous_epoch: null,
    expires_at: '2027-01-01T12:00:00+00:00',
  }
  assert.equal(
    decodeIncomingInvitations({ data: [invite] }, 'private_group')[0].spaceId,
    b,
  )
  assert.throws(() => decodeIncomingInvitations({ data: [invite] }, 'channel'))
  assert.throws(() =>
    decodeIncomingInvitations(
      { data: [{ ...invite, expires_at: '1' }] },
      'private_group',
    ),
  )
  assert.throws(() =>
    decodeInviteRecipients({
      data: [
        {
          identity: b,
          name: 'Member',
          invite_id: null,
          invite_revision: null,
          pending: true,
        },
      ],
      has_more: false,
      roster_version: 3,
    }),
  )
})
test('mutation receipts reject mismatch and cannot advance arbitrary identity or version', () => {
  assert.deepEqual(
    decodeJoinReceipt(
      { space_id: a, participant_id: b, epoch: 3, roster_version: 8 },
      a,
      7,
      2,
    ),
    { id: a, participantId: b, epoch: 3 },
  )
  assert.throws(() =>
    decodeJoinReceipt(
      { space_id: c, participant_id: b, epoch: 3, roster_version: 8 },
      a,
      7,
      2,
    ),
  )
  assert.throws(() =>
    decodeJoinReceipt(
      { space_id: a, participant_id: b, epoch: 9, roster_version: 8 },
      a,
      7,
      2,
    ),
  )
  assert.throws(() => decodeRosterReceipt({ roster_version: 9 }, 7))
  assert.equal(
    decodeInviteReceipt({ id: c, revision: 2, roster_version: 8 }, 7, 1),
    c,
  )
  assert.throws(() =>
    decodeInviteReceipt({ id: c, revision: 1, roster_version: 8 }, 7, 1),
  )
})
