import { assertPortalPrefix, getJson } from '@/services/api/client'
import { sessionMutation } from '@/services/api/session-mutation'
import {
  counter,
  identifier,
  decodeDiscoverableChannels,
  decodeIncomingInvitations,
  decodeInviteRecipients,
  decodeSpaceMembers,
  decodeRosterReceipt,
  decodeJoinReceipt,
  decodeInviteReceipt,
  type ChatSpaceKind,
  type LifecycleSpace,
  type IncomingInvitation,
  type InviteRecipient,
  type SpaceMember,
} from '../chat-space-lifecycle-state'

const base = (team: string): `/api/v1/${string}` =>
  `/api/v1/workspace/${identifier(team)}/chat/spaces`
const space = (team: string, id: string): `/api/v1/${string}` =>
  `${base(team)}/${identifier(id)}`

export const getDiscoverableChannels = (team: string, signal: AbortSignal) =>
  getJson(
    `${base(team)}/directory`,
    decodeDiscoverableChannels,
    signal,
    'no-store',
  )
export const getSpaceMembers = (
  team: string,
  entry: LifecycleSpace,
  signal: AbortSignal,
) =>
  getJson(
    `${space(team, entry.id)}/members?${new URLSearchParams({ kind: entry.kind, epoch: String(counter(entry.epoch)) })}`,
    decodeSpaceMembers,
    signal,
    'no-store',
  )
export const getSpaceInviteRecipients = (
  team: string,
  entry: LifecycleSpace,
  search: string,
  page: number,
  signal: AbortSignal,
) =>
  getJson(
    `${space(team, entry.id)}/recipients?${new URLSearchParams({ kind: entry.kind, epoch: String(counter(entry.epoch)), search, page: String(counter(page)) })}`,
    decodeInviteRecipients,
    signal,
    'no-store',
  )
export const getIncomingSpaceInvitations = (
  team: string,
  kind: ChatSpaceKind,
  signal: AbortSignal,
) =>
  getJson(
    `${base(team)}/invitations?kind=${kind}`,
    (value) => decodeIncomingInvitations(value, kind),
    signal,
    'no-store',
  )

async function mutate(
  path: `/api/v1/${string}`,
  method: 'POST' | 'PATCH' | 'DELETE',
  data: Record<string, unknown>,
  signal: AbortSignal,
) {
  const response = await sessionMutation(path, method, data, [200, 201], signal)
  assertPortalPrefix(response)
  return (await response.json()) as unknown
}

export async function joinDiscoveredChannel(
  team: string,
  entry: LifecycleSpace,
  signal: AbortSignal,
) {
  if (
    entry.kind !== 'channel' ||
    entry.visibility !== 'team' ||
    entry.builtIn ||
    !entry.canJoin
  )
    throw new Error('Chat channel unavailable')
  return decodeJoinReceipt(
    await mutate(
      `${space(team, entry.id)}/join`,
      'POST',
      { roster_version: counter(entry.roster), previous_epoch: entry.epoch },
      signal,
    ),
    entry.id,
    entry.roster,
    entry.epoch,
  )
}
export async function respondSpaceInvitation(
  team: string,
  invite: IncomingInvitation,
  action: 'accept' | 'decline',
  signal: AbortSignal,
) {
  const result = await mutate(
    `${space(team, invite.spaceId)}/invitations/${identifier(invite.id)}/${action}`,
    'POST',
    {
      kind: invite.kind,
      roster_version: counter(invite.roster),
      invite_revision: counter(invite.revision),
      ...(action === 'accept' ? { previous_epoch: invite.previousEpoch } : {}),
    },
    signal,
  )
  if (action === 'accept')
    return decodeJoinReceipt(
      result,
      invite.spaceId,
      invite.roster,
      invite.previousEpoch,
    )
  decodeRosterReceipt(result, invite.roster)
}

function own(entry: LifecycleSpace, roster: number) {
  if (
    entry.requiresReadmission ||
    !entry.participantId ||
    entry.epoch === null ||
    entry.role === null
  )
    throw new Error('Chat membership unavailable')
  return {
    kind: entry.kind,
    roster_version: counter(roster),
    epoch: counter(entry.epoch),
  }
}
function manager(entry: LifecycleSpace, roster: number) {
  if (!entry.canManage || entry.builtIn || entry.role !== 'manager')
    throw new Error('Chat management unavailable')
  return own(entry, roster)
}
export async function changeSpace(
  team: string,
  entry: LifecycleSpace,
  roster: number,
  action: 'rename' | 'archive' | 'leave',
  signal: AbortSignal,
  name?: string,
) {
  if (action === 'leave' && entry.role !== 'member')
    throw new Error('Chat membership unavailable')
  const payload =
    action === 'leave' ? own(entry, roster) : manager(entry, roster)
  const result = await mutate(
    action === 'rename'
      ? space(team, entry.id)
      : `${space(team, entry.id)}/${action}`,
    action === 'rename' ? 'PATCH' : 'POST',
    { ...payload, ...(action === 'rename' ? { name } : {}) },
    signal,
  )
  decodeRosterReceipt(result, roster)
}
export async function changeSpaceMember(
  team: string,
  entry: LifecycleSpace,
  roster: number,
  target: SpaceMember,
  action: 'transfer' | 'remove',
  signal: AbortSignal,
) {
  if (
    target.own ||
    target.role !== 'member' ||
    (action === 'transfer' ? !target.canTransferTo : !target.canRemove)
  )
    throw new Error('Chat member action unavailable')
  const payload = {
    ...manager(entry, roster),
    target_epoch: counter(target.epoch),
  }
  const result = await mutate(
    action === 'transfer'
      ? `${space(team, entry.id)}/transfer`
      : `${space(team, entry.id)}/members/${identifier(target.id)}`,
    action === 'transfer' ? 'POST' : 'DELETE',
    {
      ...payload,
      ...(action === 'transfer'
        ? { target_participant: identifier(target.id) }
        : {}),
    },
    signal,
  )
  decodeRosterReceipt(result, roster)
}
export async function changeSpaceInvitation(
  team: string,
  entry: LifecycleSpace,
  roster: number,
  target: InviteRecipient,
  action: 'invite' | 'revoke',
  signal: AbortSignal,
) {
  if (entry.visibility !== 'private')
    throw new Error('Chat invitation unavailable')
  const payload = manager(entry, roster)
  if (action === 'invite' && !target.pending) {
    const result = await mutate(
      `${space(team, entry.id)}/invitations`,
      'POST',
      {
        ...payload,
        recipient_identity: identifier(target.identity),
        previous_invite_revision: target.inviteRevision,
      },
      signal,
    )
    decodeInviteReceipt(result, roster, target.inviteRevision)
  } else if (
    action === 'revoke' &&
    target.pending &&
    target.inviteId &&
    target.inviteRevision
  ) {
    const result = await mutate(
      `${space(team, entry.id)}/invitations/${identifier(target.inviteId)}/revoke`,
      'POST',
      { ...payload, invite_revision: counter(target.inviteRevision) },
      signal,
    )
    decodeRosterReceipt(result, roster)
  } else throw new Error('Chat invitation unavailable')
}
