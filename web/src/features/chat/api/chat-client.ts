import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '@/services/api/client'
import { sessionMutation } from '@/services/api/session-mutation'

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
  const id = text(value, 20)
  if (!/^[1-9][0-9]{0,19}$/.test(id))
    throw new ApiResponseError('Invalid chat identity')
  return id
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
    canSend = flag(row.can_send)
  if (requiresReadmission && canSend)
    throw new ApiResponseError('Invalid chat admission')
  return {
    id: uuid(row.conversation_id),
    participantId: uuid(row.participant_id),
    epoch: positive(row.epoch),
    peer: identity(row.peer_identity, team),
    name: text(row.name, 255),
    requiresReadmission,
    canSend,
  }
}
export type ChatDirectory = ReturnType<typeof decodeDirectory>
export type ChatDirectoryEntry = ChatDirectory['entries'][number]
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
export function decodeHistory(value: unknown) {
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
) =>
  getJson(
    `${prefix(team)}/direct-conversations/${uuid(id)}/messages?${new URLSearchParams({ epoch: String(epoch), ...(cursor ? { cursor } : {}) })}`,
    decodeHistory,
    signal,
    'no-store',
  )
async function receipt(
  path: `/api/v1/${string}`,
  method: 'POST' | 'PATCH' | 'DELETE',
  data: Record<string, unknown>,
  expected: readonly number[],
) {
  const response = await sessionMutation(path, method, data, expected)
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
export async function readmitChat(
  team: string | undefined,
  entry: ChatDirectoryEntry,
) {
  const row = await receipt(
    `${prefix(team)}/direct-conversations/${uuid(entry.id)}/readmit`,
    'POST',
    { epoch: entry.epoch, confirmed: true },
    [200],
  )
  if (
    uuid(row.conversation_id) !== entry.id ||
    positive(row.epoch) !== entry.epoch + 1
  )
    throw new ApiResponseError('Invalid chat admission receipt')
}
export async function commitChatMessage(
  team: string | undefined,
  entry: ChatDirectoryEntry,
  operationId: string,
  body?: string,
  existing?: ChatHistoryMessage,
) {
  const path =
    `${prefix(team)}/direct-conversations/${uuid(entry.id)}/messages` as const
  const data = {
    epoch: entry.epoch,
    operation_id: uuid(operationId),
    ...(existing ? { version: existing.version } : {}),
    ...(body === undefined ? {} : { body }),
  }
  const row = existing
    ? await receipt(
        `${path}/${uuid(existing.id)}`,
        body === undefined ? 'DELETE' : 'PATCH',
        data,
        [200],
      )
    : await receipt(path, 'POST', data, [200, 201])
  const id = uuid(row.message_id)
  if (existing && id !== existing.id)
    throw new ApiResponseError('Invalid chat mutation receipt')
  return id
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
