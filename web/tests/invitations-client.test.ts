import assert from 'node:assert/strict'
import test from 'node:test'
import {
  decodeInvitation,
  decodeInvitationReceipt,
  decodeInvitationRole,
  invitationBase,
  invitationCacheNamespace,
} from '../src/features/access-management/api/invitations-client.ts'

const record = {
  id: 'synthetic-invitation',
  scope: 'app',
  team_id: null,
  team_name: null,
  recipient_kind: 'registered',
  recipient_id: '01957d3c-d955-7a2d-9a2e-9d782e123457',
  recipient_name: 'Synthetic recipient',
  recipient_email: 'recipient@example.test',
  role_id: '1',
  role_name: 'Synthetic role',
  state: 'pending',
  delivery_method: 'manual_code',
  delivery_state: 'not_sent',
  version: 1,
  created_at: '2026-12-29T00:00:00Z',
  expires_at: '2027-01-01T00:00:00Z',
  sent_at: null,
  can_revoke: true,
  can_rotate: true,
}
const sample = 'a'.repeat(43)

test('invitation registry rejects cross-scope and secret-bearing records', () => {
  const decoded = decodeInvitation(record, null)
  assert.equal(decoded.recipient_email, 'recipient@example.test')
  assert.ok(!Object.hasOwn(decoded, 'manual_code'))
  assert.equal(
    decodeInvitation({ ...record, state: 'superseded' }, null).state,
    'superseded',
  )
  assert.throws(() => decodeInvitation(record, 'another-team'))
  assert.throws(() => decodeInvitation({ ...record, scope: 'team' }, null))
  assert.throws(() =>
    decodeInvitation({ ...record, manual_code: sample }, null),
  )
  assert.throws(() =>
    decodeInvitation({ ...record, token_digest: sample }, null),
  )
  assert.throws(() =>
    decodeInvitation({ ...record, delivery_state: 'sent' }, null),
  )
})
test('only pending method-matched receipts accept a single valid one-time manual code', () => {
  assert.equal(
    decodeInvitationReceipt(
      { invitation: record, manual_code: sample },
      null,
      'manual_code',
    ).manual_code?.length,
    43,
  )
  for (const invalid of [null, 'short', '_'.repeat(42) + '!', sample + 'x']) {
    assert.throws(() =>
      decodeInvitationReceipt(
        { invitation: record, manual_code: invalid },
        null,
        'manual_code',
      ),
    )
  }
  assert.throws(() =>
    decodeInvitationReceipt(
      { invitation: { ...record, state: 'accepted' }, manual_code: sample },
      null,
      'manual_code',
    ),
  )
  const email = {
    ...record,
    delivery_method: 'email_link',
    delivery_state: 'queued',
  }
  assert.equal(
    decodeInvitationReceipt(
      { invitation: email, manual_code: null },
      null,
      'email_link',
    ).manual_code,
    null,
  )
  assert.throws(() =>
    decodeInvitationReceipt(
      { invitation: email, manual_code: sample },
      null,
      'email_link',
    ),
  )
  assert.throws(() =>
    decodeInvitationReceipt(
      { invitation: record, manual_code: sample },
      null,
      'email_link',
    ),
  )
})

test('invitation roles require a positive definition generation rather than grant revision', () => {
  const role = { id: '1', name: 'Synthetic role', definition_version: 3 }
  assert.deepEqual(decodeInvitationRole(role), role)
  assert.throws(() =>
    decodeInvitationRole({ id: '1', name: 'Synthetic role', version: 3 }),
  )
  assert.throws(() => decodeInvitationRole({ ...role, definition_version: 0 }))
})

test('workspace invitations route and cache remain exact-team scoped without application fallback', () => {
  assert.equal(
    invitationBase('team-123', 'workspace'),
    '/api/v1/workspace/team-123/invitations',
  )
  assert.equal(invitationBase('team-123'), '/api/v1/teams/team-123/invitations')
  assert.equal(invitationBase(null), '/api/v1/users/invitations')
  assert.throws(() => invitationBase(null, 'workspace'))
  assert.notEqual(
    invitationCacheNamespace('workspace'),
    invitationCacheNamespace('console'),
  )
})

test('new-account offer can lack identity before verified registration, registered offer cannot', () => {
  const offer = {
    ...record,
    recipient_kind: 'new_account',
    recipient_id: null,
    recipient_name: null,
  }
  assert.equal(decodeInvitation(offer, null).recipient_kind, 'new_account')
  assert.equal(decodeInvitation(offer, null).recipient_id, null)
  assert.throws(() =>
    decodeInvitation({ ...offer, recipient_kind: 'registered' }, null),
  )
  assert.throws(() =>
    decodeInvitation({ ...offer, recipient_name: 'Unexpected' }, null),
  )
})

import { exactRecipientEmail } from '../src/features/access-management/api/invitations-client.ts'

test('registered invitation lookup accepts only a complete exact email and normalizes casing', () => {
  for (const draft of [
    '',
    'Maya',
    'maya@',
    'maya@example',
    'maya@example.',
    'maya @example.test',
    'maya@@example.test',
  ])
    assert.equal(exactRecipientEmail(draft), '')
  assert.equal(
    exactRecipientEmail('  Maya@EXAMPLE.TEST  '),
    'maya@example.test',
  )
})
