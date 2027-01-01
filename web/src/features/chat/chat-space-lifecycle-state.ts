export type ChatSpaceKind = 'channel' | 'private_group'

export type LifecycleSpace = {
  id: string
  kind: ChatSpaceKind
  name: string
  visibility: 'team' | 'private'
  builtIn: boolean
  roster: number
  participantId: string | null
  epoch: number | null
  role: 'member' | 'manager' | null
  requiresReadmission: boolean
  canSend: boolean
  canJoin: boolean
  canReadmit: boolean
  canManage: boolean
}

type RecordValue = Record<string, unknown>
function invalid(): never {
  throw new TypeError('Invalid chat space response')
}
export function object(value: unknown): RecordValue {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as RecordValue)
    : invalid()
}
export function identifier(value: unknown): string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
    ? value
    : invalid()
}
export function counter(value: unknown): number {
  return typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= 9007199254740990
    ? value
    : invalid()
}
const nullableCounter = (value: unknown) =>
  value === null ? null : counter(value)
const name = (value: unknown, max = 120) =>
  typeof value === 'string' && Array.from(value).length <= max
    ? value
    : invalid()
const flag = (value: unknown) =>
  typeof value === 'boolean' ? value : invalid()
const role = (value: unknown) =>
  value === 'member' || value === 'manager' ? value : invalid()
function unique<T>(
  value: unknown,
  max: number,
  decode: (raw: unknown) => T,
  key: (r: T) => string,
): T[] {
  if (!Array.isArray(value) || value.length > max) return invalid()
  const rows = value.map(decode)
  if (new Set(rows.map(key)).size !== rows.length) return invalid()
  return rows
}
export function decodeDiscoverableChannels(value: unknown): LifecycleSpace[] {
  const root = object(value)
  if (flag(root.can_view_channels) !== true) return invalid()
  return unique(
    root.data,
    100,
    (value): LifecycleSpace => {
      const r = object(value)
      if (
        r.kind !== 'channel' ||
        r.visibility !== 'team' ||
        r.built_in !== false
      )
        return invalid()
      if (
        r.membership_state !== 'joined' &&
        r.membership_state !== 'not_joined' &&
        r.membership_state !== 'readmit_required'
      )
        return invalid()
      const p = r.participant === null ? null : object(r.participant)
      const joined = r.membership_state === 'joined'
      const canJoin = flag(r.can_join),
        canReadmit = flag(r.can_readmit),
        canManage = flag(r.can_manage),
        canSend = flag(r.can_send)
      if (
        (joined && (!p || canJoin || canReadmit)) ||
        (!joined && (canSend || canManage)) ||
        (r.membership_state === 'not_joined' && p) ||
        (r.membership_state === 'readmit_required' && !p)
      )
        return invalid()
      return {
        id: identifier(r.id),
        kind: 'channel',
        name: name(r.name, 80),
        visibility: 'team',
        builtIn: false,
        roster: counter(r.roster_version),
        participantId: p ? identifier(p.id) : null,
        epoch: p ? counter(p.epoch) : null,
        role: p ? role(p.role) : null,
        requiresReadmission: r.membership_state === 'readmit_required',
        canSend,
        canJoin,
        canReadmit,
        canManage,
      }
    },
    (r) => r.id,
  )
}
export function decodeSpaceMembers(value: unknown) {
  const root = object(value)
  const data = unique(
    root.data,
    250,
    (value) => {
      const r = object(value),
        own = flag(r.own),
        memberRole = role(r.role)
      // Older staged API responses may omit capability projections; that grants nothing.
      const canRemove = r.can_remove === undefined ? false : flag(r.can_remove)
      const canTransferTo =
        r.can_transfer_to === undefined ? false : flag(r.can_transfer_to)
      if ((own || memberRole !== 'member') && (canRemove || canTransferTo))
        return invalid()
      return {
        id: identifier(r.id),
        identity: identifier(r.identity),
        name: name(r.name),
        role: memberRole,
        epoch: counter(r.epoch),
        own,
        canRemove,
        canTransferTo,
      }
    },
    (r) => r.id,
  )
  if (
    new Set(data.map((r) => r.identity)).size !== data.length ||
    data.filter((r) => r.own).length > 1
  )
    return invalid()
  return { data, roster: counter(root.roster_version) }
}
export type SpaceMember = ReturnType<typeof decodeSpaceMembers>['data'][number]

export function decodeInviteRecipients(value: unknown) {
  const root = object(value)
  const data = unique(
    root.data,
    25,
    (value) => {
      const r = object(value),
        inviteId = r.invite_id === null ? null : identifier(r.invite_id),
        inviteRevision = nullableCounter(r.invite_revision),
        pending = flag(r.pending)
      if (
        (inviteId === null) !== (inviteRevision === null) ||
        (pending && inviteId === null)
      )
        return invalid()
      return {
        identity: identifier(r.identity),
        name: name(r.name),
        inviteId,
        inviteRevision,
        pending,
      }
    },
    (r) => r.identity,
  )
  return {
    data,
    hasMore: flag(root.has_more),
    roster: counter(root.roster_version),
  }
}
export type InviteRecipient = ReturnType<
  typeof decodeInviteRecipients
>['data'][number]

export function decodeIncomingInvitations(value: unknown, kind: ChatSpaceKind) {
  return unique(
    object(value).data,
    100,
    (value) => {
      const r = object(value)
      if (r.kind !== kind) return invalid()
      const expiresAt = name(r.expires_at, 32)
      if (
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
          expiresAt,
        ) ||
        !Number.isFinite(Date.parse(expiresAt))
      )
        return invalid()
      return {
        id: identifier(r.id),
        kind,
        spaceId: identifier(r.space_id),
        name: name(r.name, 80),
        roster: counter(r.roster_version),
        revision: counter(r.revision),
        previousEpoch: nullableCounter(r.previous_epoch),
        expiresAt,
      }
    },
    (r) => r.id,
  )
}
export type IncomingInvitation = ReturnType<
  typeof decodeIncomingInvitations
>[number]

export function decodeRosterReceipt(value: unknown, expectedRoster: number) {
  if (counter(object(value).roster_version) !== expectedRoster + 1) invalid()
}
export function decodeJoinReceipt(
  value: unknown,
  expectedId: string,
  expectedRoster: number,
  previousEpoch: number | null,
) {
  const r = object(value)
  if (
    identifier(r.space_id) !== identifier(expectedId) ||
    counter(r.roster_version) !== expectedRoster + 1 ||
    counter(r.epoch) !== (previousEpoch ?? 0) + 1
  )
    return invalid()
  return {
    id: identifier(r.space_id),
    participantId: identifier(r.participant_id),
    epoch: counter(r.epoch),
  }
}
export function decodeInviteReceipt(
  value: unknown,
  expectedRoster: number,
  previousRevision: number | null,
) {
  const r = object(value)
  if (
    counter(r.roster_version) !== expectedRoster + 1 ||
    counter(r.revision) !== (previousRevision ?? 0) + 1
  )
    return invalid()
  return identifier(r.id)
}

export function lifecycleActions(entry?: LifecycleSpace) {
  const joined =
    !!entry &&
    entry.participantId !== null &&
    entry.epoch !== null &&
    entry.role !== null &&
    !entry.requiresReadmission
  const manage =
    joined && entry!.role === 'manager' && entry!.canManage && !entry!.builtIn
  return {
    members: joined,
    manage,
    invite: manage && entry!.visibility === 'private',
    leave: joined && entry!.role === 'member',
  }
}
