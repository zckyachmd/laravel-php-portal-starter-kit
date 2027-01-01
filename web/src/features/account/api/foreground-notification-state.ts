import { ApiResponseError } from '../../../services/api/client.ts'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (value: unknown): value is string =>
  typeof value === 'string' && uuid.test(value)
const isInstant = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T/.test(value) &&
  value.endsWith('Z') &&
  Number.isFinite(Date.parse(value))
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ApiResponseError('Invalid foreground notification')
  return value as Record<string, unknown>
}

type Base = { id: string; created_at: string }
export type ForegroundNotice =
  | (Base & {
      type: 'account.chat_message'
      conversation: string
      teamId: string | null
      kind: 'direct' | 'channel' | 'private_group'
    })
  | (Base & {
      type: 'account.news_published'
      announcement: string
      teamId: string | null
      title?: string
      scope: 'global' | 'teams'
      expiry: string
    })

export function decodeForegroundNotice(value: unknown): ForegroundNotice {
  const item = record(value)
  const { id, created_at, type } = item
  if (!isId(id) || !isInstant(created_at))
    throw new ApiResponseError('Invalid foreground notification identity')
  if (type === 'account.chat_message') {
    const allowed = [
      'id',
      'created_at',
      'type',
      'chat_conversation_id',
      'chat_space_id',
      'chat_space_kind',
      'chat_team_id',
    ]
    if (Object.keys(item).some((key) => !allowed.includes(key)))
      throw new ApiResponseError('Invalid foreground chat fields')
    const {
      chat_conversation_id,
      chat_space_id,
      chat_space_kind,
      chat_team_id,
    } = item
    if (
      isId(chat_conversation_id) &&
      chat_space_id === undefined &&
      chat_space_kind === undefined &&
      (chat_team_id === null || isId(chat_team_id))
    )
      return {
        id,
        created_at,
        type,
        conversation: chat_conversation_id,
        teamId: chat_team_id,
        kind: 'direct',
      }
    if (
      chat_conversation_id === undefined &&
      isId(chat_space_id) &&
      (chat_space_kind === 'channel' || chat_space_kind === 'private_group') &&
      isId(chat_team_id)
    )
      return {
        id,
        created_at,
        type,
        conversation: chat_space_id,
        teamId: chat_team_id,
        kind: chat_space_kind,
      }
  } else if (type === 'account.news_published') {
    const allowed = [
      'id',
      'created_at',
      'type',
      'news_announcement_id',
      'news_team_id',
      'news_title',
      'news_scope_kind',
      'news_expires_at',
    ]
    if (Object.keys(item).some((key) => !allowed.includes(key)))
      throw new ApiResponseError('Invalid foreground announcement fields')
    const {
      news_announcement_id,
      news_team_id,
      news_title,
      news_scope_kind,
      news_expires_at,
    } = item
    if (
      isId(news_announcement_id) &&
      (news_team_id === null || isId(news_team_id)) &&
      (news_scope_kind === 'global' ||
        (news_scope_kind === 'teams' && isId(news_team_id))) &&
      isInstant(news_expires_at) &&
      (news_title === undefined ||
        (typeof news_title === 'string' &&
          news_title.trim() !== '' &&
          Array.from(news_title).length <= 120 &&
          !/[\p{Cc}\p{Cf}]/u.test(news_title)))
    )
      return {
        id,
        created_at,
        type,
        announcement: news_announcement_id,
        teamId: news_team_id,
        title: news_title,
        scope: news_scope_kind,
        expiry: news_expires_at,
      }
  }
  throw new ApiResponseError('Invalid foreground notification destination')
}

export function decodeForegroundNotices(value: unknown): ForegroundNotice[] {
  const data = record(value)
  if (!Array.isArray(data.items) || data.items.length > 20)
    throw new ApiResponseError('Invalid foreground notifications')
  const items = data.items.map(decodeForegroundNotice)
  if (new Set(items.map((item) => item.id)).size !== items.length)
    throw new ApiResponseError('Duplicate foreground notification')
  return items
}

function order(item: ForegroundNotice) {
  return (
    Date.parse(item.created_at).toString().padStart(16, '0') +
    ':' +
    item.id.toLowerCase()
  )
}

/** Baseline/reconnect is silent. Exact receipt IDs and a high-water mark
 * prevent a previously unseen, older page item resurfacing after read churn. */
export function createForegroundNoticeTracker() {
  let watermark: string | undefined
  const seen = new Set<string>()
  let ready = false
  return {
    observe(items: readonly ForegroundNotice[], baseline: boolean) {
      const ordered = [...items].sort((a, b) =>
        order(b).localeCompare(order(a)),
      )
      const candidates =
        ready && !baseline
          ? ordered.filter(
              (item) =>
                !seen.has(item.id) && (!watermark || order(item) > watermark),
            )
          : []
      for (const item of ordered) {
        seen.add(item.id)
        if (!watermark || order(item) > watermark) watermark = order(item)
      }
      while (seen.size > 100) seen.delete(seen.values().next().value!)
      ready = true
      return candidates
    },
  }
}

export function foregroundRoomKey(item: ForegroundNotice) {
  return item.type === 'account.chat_message'
    ? `${item.teamId ?? 'app'}:${item.conversation}:${item.kind}`
    : null
}

export function sameForegroundDestination(
  a: ForegroundNotice,
  b: ForegroundNotice,
) {
  if (
    a.id !== b.id ||
    a.type !== b.type ||
    a.created_at !== b.created_at ||
    a.teamId !== b.teamId
  )
    return false
  return a.type === 'account.chat_message' && b.type === 'account.chat_message'
    ? a.conversation === b.conversation && a.kind === b.kind
    : a.type === 'account.news_published' &&
        b.type === 'account.news_published' &&
        a.announcement === b.announcement &&
        a.scope === b.scope
}

export function foregroundAllowed(
  item: ForegroundNotice,
  context: {
    kind: 'console' | 'team'
    teamId?: string
    chatScopes: readonly string[]
  },
  now = Date.now(),
) {
  if (item.type === 'account.chat_message')
    return (
      context.chatScopes.includes(item.teamId ?? 'app') &&
      (context.kind === 'console' || context.teamId === item.teamId)
    )
  return (
    Date.parse(item.expiry) > now &&
    (context.kind === 'console' ||
      (!!context.teamId && context.teamId === item.teamId))
  )
}

export function foregroundFocusEligible(state: {
  visible: boolean
  focused: boolean
  online: boolean
  checkingSession: boolean
}) {
  return (
    state.visible && state.focused && state.online && !state.checkingSession
  )
}
