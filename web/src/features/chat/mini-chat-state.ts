import type { ChatFocusKind } from './chat-scope-state.ts'
/** Only a new, unsent draft; no message history or pending send is retained. */
export type MiniChatDraft = {
  scope: string
  conversation: string
  kind?: ChatFocusKind
  epoch: number
  authority: string
  text: string
}
export function miniDraftForScope(
  draft: MiniChatDraft | null | undefined,
  scope: string,
) {
  return draft?.scope === scope ? draft : null
}
export function matchesMiniChatDraft(
  draft: MiniChatDraft,
  authority: string,
  row:
    | {
        id: string
        kind?: string
        epoch: number
        requiresReadmission: boolean
        canSend: boolean
      }
    | undefined,
) {
  return (
    !!row &&
    draft.authority === authority &&
    row.id === draft.conversation &&
    (row.kind ?? 'direct') === (draft.kind ?? 'direct') &&
    row.epoch === draft.epoch &&
    !row.requiresReadmission &&
    row.canSend
  )
}

export type QuickChatRoom = {
  scope: string
  conversation: string
  kind?: ChatFocusKind
  label: string | null
  expanded: boolean
}
export const QUICK_CHAT_ROOM_LIMIT = 8
export function quickChatRoomKey(
  room: Pick<QuickChatRoom, 'scope' | 'conversation' | 'kind'>,
) {
  return JSON.stringify([
    room.scope,
    room.conversation,
    ...(room.kind ? [room.kind] : []),
  ])
}
export function quickChatCapacity(viewport: number): number {
  return viewport >= 1440 ? 3 : viewport >= 1024 ? 2 : 1
}
export function openQuickChatRoom(
  rooms: readonly QuickChatRoom[],
  room: Omit<QuickChatRoom, 'expanded'>,
): QuickChatRoom[] {
  const key = quickChatRoomKey(room)
  const existing = rooms.find((value) => quickChatRoomKey(value) === key)
  if (!existing && rooms.length >= QUICK_CHAT_ROOM_LIMIT) return [...rooms]
  return [
    ...rooms.filter((value) => quickChatRoomKey(value) !== key),
    { ...room, expanded: true },
  ]
}
export function setQuickChatExpanded(
  rooms: readonly QuickChatRoom[],
  key: string,
  expanded: boolean,
): QuickChatRoom[] {
  const room = rooms.find((value) => quickChatRoomKey(value) === key)
  if (!room) return [...rooms]
  if (expanded) return openQuickChatRoom(rooms, room)
  return rooms.map((value) =>
    quickChatRoomKey(value) === key ? { ...value, expanded: false } : value,
  )
}
export function visibleQuickChatRooms(
  rooms: readonly QuickChatRoom[],
  scope: string | undefined,
  capacity: number,
): QuickChatRoom[] {
  if (!scope || capacity < 1) return []
  return rooms
    .filter((room) => room.scope === scope && room.expanded)
    .slice(-Math.min(3, capacity))
}
export function miniDraftForRoom(
  draft: MiniChatDraft | null | undefined,
  room: Pick<QuickChatRoom, 'scope' | 'conversation' | 'kind'>,
) {
  return draft?.scope === room.scope &&
    draft.conversation === room.conversation &&
    draft.kind === room.kind
    ? draft
    : null
}

/** Back collapses just this room without removing the room or changing scope. */
export function backToQuickChatList(
  rooms: readonly QuickChatRoom[],
  scope: string,
  key: string,
): QuickChatRoom[] {
  if (
    !rooms.some(
      (room) => room.scope === scope && quickChatRoomKey(room) === key,
    )
  )
    return [...rooms]
  return setQuickChatExpanded(rooms, key, false)
}

export function quickChatScrollOffset(
  height: number,
  viewport: number,
  top: number,
): number {
  return Math.max(0, height - viewport - top)
}

export function quickChatRestoreTop(
  height: number,
  viewport: number,
  offset: number,
): number {
  return Math.max(0, height - viewport - Math.max(0, offset))
}

/** Dismissing is a tray-only operation. Draft storage is owned separately. */
export function dismissQuickChatRoom(
  rooms: readonly QuickChatRoom[],
  key: string,
): QuickChatRoom[] {
  return rooms.filter((room) => quickChatRoomKey(room) !== key)
}
