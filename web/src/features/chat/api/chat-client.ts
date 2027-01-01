import { validUserId } from '../../../lib/user-id.ts'
import { decodeChatPresence } from '../chat-presence-state.ts'
import {
  ApiResponseError,
  ApiHttpError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'

type Raw = Record<string, unknown>
function record(value: unknown): Raw {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ApiResponseError('Invalid chat response')
  return value as Raw
}
function text(value: unknown, max = 2048): string {
  if (typeof value !== 'string' || value.length > max)
    throw new ApiResponseError('Invalid chat response')
  return value
}
function flag(value: unknown): boolean {
  if (typeof value !== 'boolean')
    throw new ApiResponseError('Invalid chat response')
  return value
}
function positive(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    throw new ApiResponseError('Invalid chat response')
  return value
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 25)
    throw new ApiResponseError('Invalid chat page')
  return value
}
function uuid(value: unknown): string {
  const id = text(value, 36)
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    throw new ApiResponseError('Invalid chat identity')
  return id
}
function identity(value: unknown, team?: string): string {
  if (team) return uuid(value)
  const id = text(value, 36)
  if (!validUserId(id)) throw new ApiResponseError('Invalid chat identity')
  return id
}
type ChatRecent = {
  lastMessageAt: string | null
  unreadCount: number
  readSequence: number
}
export function decodeChatRecent(
  value: unknown,
  admitted: boolean,
): ChatRecent | undefined {
  if (value === undefined) return undefined
  if (!admitted) throw new ApiResponseError('Unexpected private chat metadata')
  const row = record(value)
  const lastMessageAt =
    row.last_message_at === null ? null : text(row.last_message_at, 64)
  const unreadCount = row.unread_count,
    readSequence = row.read_sequence
  if (
    (lastMessageAt !== null && !Number.isFinite(Date.parse(lastMessageAt))) ||
    typeof unreadCount !== 'number' ||
    !Number.isSafeInteger(unreadCount) ||
    unreadCount < 0 ||
    unreadCount > 100 ||
    typeof readSequence !== 'number' ||
    !Number.isSafeInteger(readSequence) ||
    readSequence < 0
  )
    throw new ApiResponseError('Invalid chat recent metadata')
  return { lastMessageAt, unreadCount, readSequence }
}
export function decodeDirectory(value: unknown, team?: string) {
  const raw = record(value)
  const authority = text(raw.authority_revision, 64)
  const limit = positive(raw.message_max_characters)
  if (!/^[0-9a-f]{64}$/.test(authority) || limit < 256 || limit > 8000)
    throw new ApiResponseError('Invalid chat policy')
  return {
    authority,
    limit,
    markdown: flag(raw.markdown_enabled),
    links: flag(raw.links_enabled),
    canStart: flag(raw.can_start),
    hasMore: flag(raw.has_more),
    entries: list(raw.conversations).map((value) =>
      decodeDirectoryEntry(value, team),
    ),
    focused:
      raw.focused === null ? null : decodeDirectoryEntry(raw.focused, team),
  }
}
function decodeDirectoryEntry(value: unknown, team?: string) {
  const row = record(value),
    requiresReadmission = flag(row.requires_readmission),
    refreshOnOpen =
      row.refresh_on_open === undefined ? false : flag(row.refresh_on_open),
    canSend = flag(row.can_send)
  if (
    (requiresReadmission && canSend) ||
    (refreshOnOpen && !requiresReadmission)
  )
    throw new ApiResponseError('Invalid chat admission')
  return {
    kind: 'direct' as const,
    id: uuid(row.conversation_id),
    participantId: uuid(row.participant_id),
    epoch: positive(row.epoch),
    peer: identity(row.peer_identity, team),
    name: text(row.name, 255),
    requiresReadmission,
    refreshOnOpen,
    canSend,
    presence: decodeChatPresence(row.presence, requiresReadmission),
    recent: decodeChatRecent(row.recent, !requiresReadmission),
  }
}
type DirectDirectory = ReturnType<typeof decodeDirectory>
export type ChatSpaceKind = 'channel' | 'private_group'
export type ChatSpaceEntry = {
  kind: ChatSpaceKind
  id: string
  name: string
  participantId: string | null
  role: 'member' | 'manager' | null
  epoch: number
  requiresReadmission: boolean
  canSend: boolean
  visibility: 'team' | 'private'
  builtIn: boolean
  roster: number
  canJoin: boolean
  canReadmit: boolean
  canManage: boolean
  presence?: undefined
  recent?: ChatRecent
}
export type ChatDirectoryEntry =
  DirectDirectory['entries'][number] | ChatSpaceEntry
export type ChatDirectory = Omit<DirectDirectory, 'entries' | 'focused'> & {
  entries: ChatDirectoryEntry[]
  focused: ChatDirectoryEntry | null
  spaces?: ReturnType<typeof decodeSpaceDirectory>
}
export function decodeSpaceDirectory(value: unknown) {
  const raw = record(value)
  const limit = positive(raw.message_max_characters)
  if (
    limit < 256 ||
    limit > 8000 ||
    !Array.isArray(raw.data) ||
    raw.data.length > 201
  )
    throw new ApiResponseError('Invalid chat space directory')
  const entries: ChatSpaceEntry[] = raw.data.map((value) => {
    const row = record(value)
    if (row.kind !== 'channel' && row.kind !== 'private_group')
      throw new ApiResponseError('Invalid space kind')
    if (
      (row.visibility !== 'team' && row.visibility !== 'private') ||
      (row.kind === 'private_group' && row.visibility !== 'private')
    )
      throw new ApiResponseError('Invalid space visibility')
    if (
      !['joined', 'not_joined', 'readmit_required'].includes(
        String(row.membership_state),
      )
    )
      throw new ApiResponseError('Invalid space membership')
    const participant =
      row.participant === null ? null : record(row.participant)
    if (
      participant &&
      participant.role !== 'member' &&
      participant.role !== 'manager'
    )
      throw new ApiResponseError('Invalid space role')
    const joined = row.membership_state === 'joined'
    const canSend = flag(row.can_send),
      canJoin = flag(row.can_join)
    const canManage = flag(row.can_manage),
      canReadmit = flag(row.can_readmit)
    const builtIn = flag(row.built_in)
    if (
      (joined && !participant) ||
      (!joined && (canSend || canManage)) ||
      (joined && (canJoin || canReadmit)) ||
      (canJoin && (row.kind !== 'channel' || row.visibility !== 'team')) ||
      (canReadmit && !participant) ||
      (canManage && (participant?.role !== 'manager' || builtIn)) ||
      (builtIn && row.kind !== 'channel') ||
      (row.membership_state === 'not_joined' && participant !== null) ||
      (row.membership_state === 'readmit_required' && participant === null)
    )
      throw new ApiResponseError('Invalid space admission')
    return {
      kind: row.kind,
      id: uuid(row.id),
      name: text(row.name, 80),
      participantId: participant ? uuid(participant.id) : null,
      role: participant ? (participant.role as 'member' | 'manager') : null,
      epoch: participant ? positive(participant.epoch) : 0,
      requiresReadmission: !joined,
      canSend,
      canJoin,
      canManage,
      canReadmit,
      roster: positive(row.roster_version),
      visibility: row.visibility,
      builtIn,
      recent: decodeChatRecent(row.recent, joined),
    }
  })
  const canViewChannels = flag(raw.can_view_channels),
    canViewGroups = flag(raw.can_view_groups)
  const canCreateChannel = flag(raw.can_create_channel),
    canCreateGroup = flag(raw.can_create_group)
  if (
    new Set(entries.map((row) => row.id)).size !== entries.length ||
    entries.some((row) =>
      row.kind === 'channel' ? !canViewChannels : !canViewGroups,
    ) ||
    (canCreateChannel && !canViewChannels) ||
    (canCreateGroup && !canViewGroups)
  )
    throw new ApiResponseError('Invalid chat space directory')
  return {
    entries,
    policyVersion: positive(raw.policy_version),
    limit,
    markdown: flag(raw.markdown_enabled),
    links: flag(raw.links_enabled),
    canCreateChannel,
    canCreateGroup,
    canViewChannels,
    canViewGroups,
  }
}
function decodeRecipients(value: unknown, team?: string) {
  const raw = record(value)
  return {
    hasMore: flag(raw.has_more),
    recipients: list(raw.recipients).map((value) => {
      const row = record(value)
      return { id: identity(row.identity, team), name: text(row.name, 255) }
    }),
  }
}
export function decodeHistory(value: unknown, space = false) {
  const raw = record(value)
  return {
    cursor: raw.next_cursor === null ? null : text(raw.next_cursor),
    messages: list(raw.messages).map((value) => {
      const row = record(value)
      const createdAt = text(row.created_at, 64)
      if (!Number.isFinite(Date.parse(createdAt)))
        throw new ApiResponseError('Invalid chat timestamp')
      const base = {
        id: uuid(row.id),
        author: uuid(row.author_participant_id),
        ...(space
          ? {
              authorLabel:
                row.author_label === null ? null : text(row.author_label, 255),
            }
          : { authorLabel: undefined }),
        version: positive(row.version),
        sequence: positive(row.sequence),
        own: flag(row.own),
        createdAt,
        edited: row.edited_at !== null,
      }
      if (row.state === 'deleted') {
        if ('body' in row || 'can_edit' in row || 'can_delete' in row)
          throw new ApiResponseError('Invalid chat tombstone')
        return { ...base, state: 'deleted' as const }
      }
      if (row.state !== 'active')
        throw new ApiResponseError('Invalid chat message state')
      const canEdit = flag(row.can_edit),
        canDelete = flag(row.can_delete)
      if (!base.own && (canEdit || canDelete))
        throw new ApiResponseError('Invalid chat capabilities')
      return {
        ...base,
        state: 'active' as const,
        body: text(row.body, 16000),
        canEdit,
        canDelete,
      }
    }),
  }
}
export type ChatHistory = ReturnType<typeof decodeHistory>
export type ChatHistoryMessage = ChatHistory['messages'][number]
function prefix(team?: string): `/api/v1/${string}` {
  return team ? `/api/v1/workspace/${uuid(team)}/chat` : '/api/v1/chat'
}
const paging = (search: string, page: number) =>
  new URLSearchParams({ search, page: String(page) })
export const getChatDirectory = (
  team: string | undefined,
  search: string,
  page: number,
  signal: AbortSignal,
  focus?: string,
) =>
  getJson(
    `${prefix(team)}/direct-conversations?${new URLSearchParams({ ...Object.fromEntries(paging(search, page)), ...(focus ? { focus: uuid(focus) } : {}) })}`,
    (raw) => {
      const result = decodeDirectory(raw, team)
      if (result.focused && result.focused.id !== focus)
        throw new ApiResponseError('Invalid focused conversation')
      return result
    },
    signal,
    'no-store',
  )
export const getChatSpaces = (
  team: string,
  signal: AbortSignal,
  discover = false,
) =>
  getJson(
    `${prefix(team)}/spaces${discover ? '/directory' : ''}`,
    decodeSpaceDirectory,
    signal,
    'no-store',
  )
function unavailable(error: unknown) {
  return error instanceof ApiHttpError && [403, 404].includes(error.status)
}
export async function getCombinedChatDirectory(
  team: string | undefined,
  search: string,
  page: number,
  signal: AbortSignal,
  focus?: string,
  focusKind: 'direct' | ChatSpaceKind = 'direct',
): Promise<ChatDirectory> {
  if (!team) {
    if (focus && focusKind !== 'direct')
      throw new ApiResponseError('Invalid chat scope')
    return getChatDirectory(team, search, page, signal, focus)
  }
  const [direct, spaces] = await Promise.all([
    getChatDirectory(
      team,
      search,
      page,
      signal,
      focusKind === 'direct' ? focus : undefined,
    ).catch((error) => {
      if (unavailable(error)) return undefined
      throw error
    }),
    getChatSpaces(team, signal).catch((error) => {
      if (unavailable(error)) return undefined
      throw error
    }),
  ])
  if (!direct && !spaces) throw new ApiHttpError(404)
  if (
    direct &&
    spaces &&
    (direct.limit !== spaces.limit ||
      direct.markdown !== spaces.markdown ||
      direct.links !== spaces.links)
  )
    throw new ApiResponseError('Chat policy changed')
  const entries = [
    ...(page === 1
      ? (spaces?.entries.filter(
          (row) =>
            row.id === focus ||
            row.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
        ) ?? [])
      : []),
    ...(direct?.entries ?? []),
  ].sort((a, b) =>
    (b.recent?.lastMessageAt ?? '').localeCompare(
      a.recent?.lastMessageAt ?? '',
    ),
  )
  if (new Set(entries.map((row) => row.id)).size !== entries.length)
    throw new ApiResponseError('Ambiguous conversation identity')
  const focused =
    focusKind === 'direct'
      ? (direct?.focused ?? null)
      : (spaces?.entries.find(
          (row) => row.id === focus && row.kind === focusKind,
        ) ?? null)
  if (focused && direct?.focused && focused.kind !== 'direct')
    throw new ApiResponseError('Ambiguous focused conversation')
  return {
    authority: `${direct?.authority ?? 'space-only'}:${spaces?.policyVersion ?? 'no-spaces'}`,
    limit: direct?.limit ?? spaces!.limit,
    markdown: direct?.markdown ?? spaces!.markdown,
    links: direct?.links ?? spaces!.links,
    canStart: direct?.canStart ?? false,
    hasMore: direct?.hasMore ?? false,
    entries,
    focused,
    spaces,
  }
}
export const getChatRecipients = (
  team: string | undefined,
  search: string,
  page: number,
  signal: AbortSignal,
) =>
  getJson(
    `${prefix(team)}/direct-recipients?${paging(search, page)}`,
    (raw) => decodeRecipients(raw, team),
    signal,
    'no-store',
  )
export const getChatHistory = (
  team: string | undefined,
  id: string,
  epoch: number,
  cursor: string | null,
  signal: AbortSignal,
  kind: 'direct' | ChatSpaceKind = 'direct',
) =>
  getJson(
    `${prefix(team)}/${kind === 'direct' ? 'direct-conversations' : 'spaces'}/${uuid(id)}/messages?${new URLSearchParams({ epoch: String(epoch), ...(kind === 'direct' ? {} : { kind }), ...(cursor ? { cursor } : {}) })}`,
    (value) => decodeHistory(value, kind !== 'direct'),
    signal,
    'no-store',
  )
async function receipt(
  path: `/api/v1/${string}`,
  method: 'POST' | 'PATCH' | 'DELETE',
  data: Record<string, unknown>,
  expected: readonly number[],
  signal?: AbortSignal,
) {
  const response = await sessionMutation(path, method, data, expected, signal)
  assertPortalPrefix(response)
  return record(await response.json())
}
export async function createChat(team: string | undefined, peer: string) {
  const row = await receipt(
    `${prefix(team)}/direct-conversations`,
    'POST',
    { peer_identity: identity(peer, team) },
    [200, 201],
  )
  return { id: uuid(row.conversation_id), epoch: positive(row.epoch) }
}
export async function createChatSpace(
  team: string,
  kind: ChatSpaceKind,
  name: string,
  visibility: 'team' | 'private',
  policyVersion: number,
) {
  const row = await receipt(
    `${prefix(team)}/spaces`,
    'POST',
    { kind, name, visibility, policy_version: policyVersion },
    [201],
  )
  return { id: uuid(row.id) }
}
export async function joinChatSpace(team: string, entry: ChatSpaceEntry) {
  if (!entry.canJoin) throw new ApiResponseError('Space admission unavailable')
  const row = await receipt(
    `${prefix(team)}/spaces/${uuid(entry.id)}/join`,
    'POST',
    { roster_version: entry.roster, previous_epoch: entry.epoch || null },
    [200],
  )
  if (
    uuid(row.space_id) !== entry.id ||
    positive(row.epoch) !== entry.epoch + 1 ||
    positive(row.roster_version) !== entry.roster + 1
  )
    throw new ApiResponseError('Invalid space admission receipt')
}
export async function readmitChatSpace(team: string, entry: ChatSpaceEntry) {
  if (!entry.canReadmit || !entry.epoch)
    throw new ApiResponseError('Space readmission unavailable')
  const row = await receipt(
    `${prefix(team)}/spaces/${uuid(entry.id)}/readmit`,
    'POST',
    {
      kind: entry.kind,
      roster_version: entry.roster,
      previous_epoch: entry.epoch,
      confirmed: true,
    },
    [200],
  )
  if (
    uuid(row.space_id) !== entry.id ||
    positive(row.epoch) !== entry.epoch + 1 ||
    positive(row.roster_version) !== entry.roster + 1
  )
    throw new ApiResponseError('Invalid space readmission receipt')
}
export async function readmitChat(
  team: string | undefined,
  entry: ChatDirectoryEntry,
) {
  if (entry.kind !== 'direct')
    throw new ApiResponseError('Invalid direct readmission')
  const row = await receipt(
    `${prefix(team)}/direct-conversations/${uuid(entry.id)}/readmit`,
    'POST',
    { epoch: entry.epoch, confirmed: true },
    [200],
  )
  if (
    uuid(row.conversation_id) !== entry.id ||
    uuid(row.participant_id) !== entry.participantId ||
    positive(row.epoch) !== entry.epoch + 1
  )
    throw new ApiResponseError('Invalid chat admission receipt')
}
export async function markChatRead(
  team: string | undefined,
  entry: ChatDirectoryEntry,
  message: { id: string; sequence: number },
) {
  if (
    entry.requiresReadmission ||
    !entry.participantId ||
    (entry.kind !== 'direct' && !team)
  )
    throw new ApiResponseError('Chat read unavailable')
  const row = await receipt(
    `${prefix(team)}/${entry.kind === 'direct' ? 'direct-conversations' : 'spaces'}/${uuid(entry.id)}/read`,
    'POST',
    {
      ...(entry.kind === 'direct' ? {} : { kind: entry.kind }),
      epoch: entry.epoch,
      message_id: uuid(message.id),
      sequence: positive(message.sequence),
    },
    [200],
  )
  const sequence = positive(row.read_sequence)
  if (sequence < message.sequence)
    throw new ApiResponseError('Invalid read receipt')
  return sequence
}
export async function commitChatMessage(
  team: string | undefined,
  entry: ChatDirectoryEntry,
  operationId: string,
  body?: string,
  existing?: ChatHistoryMessage,
) {
  const path =
    `${prefix(team)}/${entry.kind === 'direct' ? 'direct-conversations' : 'spaces'}/${uuid(entry.id)}/messages` as const
  const data = {
    epoch: entry.epoch,
    ...(entry.kind === 'direct' ? {} : { kind: entry.kind }),
    operation_id: uuid(operationId),
    ...(existing ? { version: existing.version } : {}),
    ...(body === undefined ? {} : { body }),
  }
  // Bound the CSRF request, mutation and receipt read with the same deadline.
  // A timed-out request may already have committed; callers retain the operation ID.
  const signal = AbortSignal.timeout(15_000)
  const row = existing
    ? await receipt(
        `${path}/${uuid(existing.id)}`,
        body === undefined ? 'DELETE' : 'PATCH',
        data,
        [200],
        signal,
      )
    : await receipt(path, 'POST', data, [200, 201], signal)
  const id = uuid(row.message_id)
  if (existing && id !== existing.id)
    throw new ApiResponseError('Invalid chat mutation receipt')
  return id
}
export type ChatTyping = { count: number; names: string[]; expiresIn: number }
export function decodeChatTyping(
  value: unknown,
  kind: ChatDirectoryEntry['kind'],
): ChatTyping {
  const row = record(value)
  if (
    typeof row.expires_in_ms !== 'number' ||
    !Number.isInteger(row.expires_in_ms) ||
    row.expires_in_ms < 0 ||
    row.expires_in_ms > 5000
  )
    throw new ApiResponseError('Invalid typing duration')
  if (kind === 'direct') {
    const active = flag(row.typing)
    if (active !== row.expires_in_ms > 0)
      throw new ApiResponseError('Invalid typing state')
    return { count: active ? 1 : 0, names: [], expiresIn: row.expires_in_ms }
  }
  if (
    typeof row.typing_count !== 'number' ||
    !Number.isInteger(row.typing_count) ||
    row.typing_count < 0 ||
    row.typing_count > 12 ||
    !Array.isArray(row.names) ||
    row.names.length > Math.min(3, row.typing_count) ||
    row.typing_count > 0 !== row.expires_in_ms > 0
  )
    throw new ApiResponseError('Invalid typing state')
  return {
    count: row.typing_count,
    names: row.names.map((name) => text(name, 80)),
    expiresIn: row.expires_in_ms,
  }
}
function typingPath(
  team: string | undefined,
  entry: ChatDirectoryEntry,
): `/api/v1/${string}` {
  if (
    entry.requiresReadmission ||
    entry.epoch < 1 ||
    (entry.kind !== 'direct' && !team)
  )
    throw new ApiResponseError('Typing unavailable')
  return `${prefix(team)}/${entry.kind === 'direct' ? 'direct-conversations' : 'spaces'}/${uuid(entry.id)}/typing`
}
export const getChatTyping = (
  team: string | undefined,
  entry: ChatDirectoryEntry,
  signal: AbortSignal,
) =>
  getJson(
    `${typingPath(team, entry)}?${new URLSearchParams({ epoch: String(entry.epoch), ...(entry.kind === 'direct' ? {} : { kind: entry.kind }) })}`,
    (value) => decodeChatTyping(value, entry.kind),
    signal,
    'no-store',
  )
export async function setChatTyping(
  team: string | undefined,
  entry: ChatDirectoryEntry,
  clientId: string,
  active: boolean,
  signal: AbortSignal,
) {
  if (!entry.canSend) return
  const response = await sessionMutation(
    typingPath(team, entry),
    'POST',
    {
      epoch: entry.epoch,
      client_id: uuid(clientId),
      active,
      ...(entry.kind === 'direct' ? {} : { kind: entry.kind }),
    },
    [204],
    signal,
  )
  assertPortalPrefix(response)
}
/** RFC 9562 UUIDv7 operation identity. Never a credential. */
export function chatOperationId(now = Date.now()): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  let stamp = BigInt(now)
  for (let index = 5; index >= 0; index--) {
    bytes[index] = Number(stamp & 255n)
    stamp >>= 8n
  }
  bytes[6] = (bytes[6] & 15) | 112
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, (value) =>
    value.toString(16).padStart(2, '0'),
  ).join('')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}
