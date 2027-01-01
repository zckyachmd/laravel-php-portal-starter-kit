import { ApiResponseError } from '../../services/api/client.ts'

export type ChatAlertKind = 'direct' | 'channel' | 'private_group'
export type ChatAlertRoom = {
  key: string
  scope: string
  id: string
  kind: ChatAlertKind
  epoch: number
  authority: string
  unread: number
  timestamp: string
  incomingSequence: number
}
export type ChatAlertSummary = {
  rooms: ChatAlertRoom[]
  authorities: Map<string, string>
  count: number
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const digest = /^[0-9a-f]{64}$/
const kinds = ['direct', 'channel', 'private_group'] as const
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ApiResponseError('Invalid chat alert summary')
  return value as Record<string, unknown>
}
function validScope(value: unknown): value is string {
  return typeof value === 'string' && (value === 'app' || uuid.test(value))
}
function validKind(value: unknown): value is ChatAlertKind {
  return kinds.some((kind) => kind === value)
}
function validAuthority(value: unknown): value is string {
  return typeof value === 'string' && digest.test(value)
}
function validCounter(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= 9007199254740990
  )
}
function lane(room: Pick<ChatAlertRoom, 'scope' | 'kind'>) {
  return room.scope + ':' + room.kind
}

export function chatUnreadCount(rooms: readonly ChatAlertRoom[]) {
  return Math.min(
    100,
    [...new Map(rooms.map((room) => [room.key, room])).values()].reduce(
      (sum, room) => sum + room.unread,
      0,
    ),
  )
}

/** Only metadata from the exact already-authorized current reader windows. */
export function decodeChatAlertSummary(
  value: unknown,
  scopes: readonly string[],
): ChatAlertSummary {
  const raw = record(value)
  if (
    !Array.isArray(raw.authorities) ||
    !Array.isArray(raw.rooms) ||
    raw.rooms.length > 100
  )
    throw new ApiResponseError('Invalid chat alert summary')
  const authorities = new Map<string, string>()
  for (const value of raw.authorities) {
    const item = record(value)
    if (
      !validScope(item.scope) ||
      !validKind(item.kind) ||
      !validAuthority(item.authority) ||
      !scopes.includes(item.scope) ||
      (item.scope === 'app' && item.kind !== 'direct')
    )
      throw new ApiResponseError('Invalid chat alert authority')
    const key = lane({ scope: item.scope, kind: item.kind })
    if (authorities.has(key))
      throw new ApiResponseError('Duplicate chat alert authority')
    authorities.set(key, item.authority)
  }
  const keys = new Set<string>()
  const rooms = raw.rooms.map((value): ChatAlertRoom => {
    const item = record(value)
    if (
      !validScope(item.scope) ||
      !validKind(item.kind) ||
      !validAuthority(item.authority) ||
      typeof item.id !== 'string' ||
      !uuid.test(item.id) ||
      !validCounter(item.epoch) ||
      !validCounter(item.incoming_sequence) ||
      !validCounter(item.unread) ||
      item.unread > 100 ||
      typeof item.incoming_at !== 'string' ||
      !Number.isFinite(Date.parse(item.incoming_at)) ||
      authorities.get(lane({ scope: item.scope, kind: item.kind })) !==
        item.authority
    )
      throw new ApiResponseError('Invalid chat alert room')
    const key = `${item.scope}:${item.id}:${item.kind}`
    if (keys.has(key)) throw new ApiResponseError('Duplicate chat alert room')
    keys.add(key)
    return {
      key,
      id: item.id,
      scope: item.scope,
      kind: item.kind,
      epoch: item.epoch,
      authority: item.authority,
      unread: item.unread,
      timestamp: item.incoming_at,
      incomingSequence: item.incoming_sequence,
    }
  })
  if (raw.unread_count !== chatUnreadCount(rooms))
    throw new ApiResponseError('Inconsistent chat unread total')
  return { rooms, authorities, count: raw.unread_count as number }
}

/** Preserve high-water across read acknowledgements/room list churn; never replay a backlog. */
export function createChatAlertTracker() {
  const seen = new Map<string, ChatAlertRoom>()
  const watermarks = new Map<string, string>()
  let authorities: Map<string, string> | undefined
  return {
    observe(
      next: ChatAlertSummary,
      visible: ReadonlySet<string>,
      allowAlert: boolean,
    ) {
      const candidates: ChatAlertRoom[] = []
      for (const room of next.rooms) {
        const key = lane(room)
        const known = seen.get(room.key)
        const prior =
          known?.authority === room.authority && known.epoch === room.epoch
            ? known
            : undefined
        const stable = authorities?.get(key) === room.authority
        const watermark = watermarks.get(key)
        // Sequence detects equal-count read+new, capped counts, and exact same-time
        // messages; unknown rooms must be newer than the lane's prior snapshot.
        if (
          allowAlert &&
          stable &&
          !visible.has(room.key) &&
          (prior
            ? room.incomingSequence > prior.incomingSequence
            : !known && (!watermark || room.timestamp > watermark))
        )
          candidates.push(room)
        if (!prior || room.incomingSequence > prior.incomingSequence) {
          seen.delete(room.key)
          seen.set(room.key, room)
        }
      }
      for (const [key, before] of authorities ?? []) {
        if (next.authorities.get(key) !== before) {
          watermarks.delete(key)
          for (const [roomKey, room] of seen)
            if (
              lane(room) === key &&
              room.authority !== next.authorities.get(key)
            )
              seen.delete(roomKey)
        }
      }
      for (const room of next.rooms) {
        const key = lane(room)
        if (room.timestamp > (watermarks.get(key) ?? ''))
          watermarks.set(key, room.timestamp)
      }
      // Bounded ephemeral tracker. Evicted rooms cannot replay older than a lane's watermark.
      while (seen.size > 1000) seen.delete(seen.keys().next().value!)
      authorities = next.authorities
      return candidates.sort((a, b) =>
        b.timestamp.localeCompare(a.timestamp),
      )[0]
    },
  }
}
