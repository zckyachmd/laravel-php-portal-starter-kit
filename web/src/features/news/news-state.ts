/** Local UI contracts only. The future API must supply authorized projections and exact capabilities. */
export type NewsContext =
  | { kind: 'console'; teamsEnabled: boolean }
  | { kind: 'team'; teamId: string; teamName: string }
export type NewsScope =
  | { scope_kind: 'global'; team_ids: [] }
  | { scope_kind: 'teams'; team_ids: string[] }
export type NewsDraft = NewsScope & {
  title: string
  body_markdown: string
  pinned: boolean
  expiry_days: number
}
export type NewsStatus = 'draft' | 'published' | 'expired' | 'archived'
export type NewsPolicy = {
  enabled: boolean
  default_expiry_days: number
  archive_retention_days: number
  version: number
  push_enabled: boolean
  email_enabled: boolean
}
export type NewsPolicyCapabilities = {
  canView: boolean
  canManage: boolean
  canActivate: boolean
}
export type NewsDeliveryPolicy = {
  push: 'unavailable' | 'available'
  email: 'unavailable' | 'off' | 'available'
}
export type NewsTeamOption = { id: string; name: string; active: boolean }
export type NewsRowCapabilities = {
  canDetail: boolean
  canEdit: boolean
  canPublish: boolean
  canArchive: boolean
  canViewDelivery: boolean
}
export type NewsManagementRow = {
  id: string
  title: string
  status: NewsStatus
  scope_kind: 'global' | 'teams'
  audienceLabel: string
  updated_at: string
  published_at: string | null
  archived_at: string | null
  revision: number
  publish_generation: 0 | 1
  expiry_days: number
  expires_at: string | null
  updatedAfterPublish: boolean
  capabilities: NewsRowCapabilities
}
/** Reader projection contains only the authorized scope, never every target team. */
export type NewsReaderItem = {
  id: string
  title: string
  excerpt: string
  scope: { kind: 'global' } | { kind: 'team'; teamId: string; label: string }
  pinned: boolean
  published_at: string
  updated_at: string
  expires_at: string | null
  actorLabel: string | null
  unread: boolean
  canDetail: boolean
}
export type NewsReaderDetail = NewsReaderItem & { body_markdown: string }
export type NewsView<T> =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'error' }
  | { kind: 'ready'; data: T }
export type NewsReview = {
  id: string
  revision: number
  publish_generation: 0 | 1
  title: string
  audienceLabel: string
  eligibleAccounts: number | null
  expiresAt: string | null
  delivery: NewsDeliveryPolicy
}
export type NewsDeliverySummary = {
  eligible: number
  inboxCreated: number
  queued: number
  accepted: number
  skipped: number
  failed: number
  unknown: number
  pending: number
}
export const newsPolicyDefaults: NewsPolicy = {
  enabled: false,
  default_expiry_days: 30,
  archive_retention_days: 180,
  version: 1,
  push_enabled: false,
  email_enabled: false,
}
export const NEWS_TITLE_MAX = 120
export const NEWS_BODY_MAX = 12_000
export const NEWS_BODY_BYTES = 48_000
export const NEWS_TEAM_MAX = 50
export function validNewsPolicy(value: NewsPolicy) {
  return (
    Number.isSafeInteger(value.version) &&
    value.version >= 1 &&
    value.version < Number.MAX_SAFE_INTEGER &&
    typeof value.enabled === 'boolean' &&
    typeof value.push_enabled === 'boolean' &&
    typeof value.email_enabled === 'boolean' &&
    Number.isInteger(value.default_expiry_days) &&
    value.default_expiry_days >= 1 &&
    value.default_expiry_days <= 365 &&
    Number.isInteger(value.archive_retention_days) &&
    value.archive_retention_days >= 30 &&
    value.archive_retention_days <= 365
  )
}
export function sameNewsPolicy(a: NewsPolicy, b: NewsPolicy) {
  return (
    a.enabled === b.enabled &&
    a.default_expiry_days === b.default_expiry_days &&
    a.archive_retention_days === b.archive_retention_days &&
    a.push_enabled === b.push_enabled &&
    a.email_enabled === b.email_enabled
  )
}
export function defaultNewsScope(context: NewsContext): NewsScope {
  return context.kind === 'team'
    ? { scope_kind: 'teams', team_ids: [context.teamId] }
    : { scope_kind: 'global', team_ids: [] }
}
export type NewsDraftErrors = {
  title: boolean
  body: boolean
  audience: boolean
  expiry: boolean
}
export function newsDraftErrors(
  draft: NewsDraft,
  context: NewsContext,
  activeTeamIds: readonly string[],
): NewsDraftErrors {
  const title = Array.from(draft.title.trim()).length
  const body = Array.from(draft.body_markdown.trim()).length
  const distinct = new Set(draft.team_ids)
  const audience =
    context.kind === 'team'
      ? draft.scope_kind !== 'teams' ||
        draft.team_ids.length !== 1 ||
        draft.team_ids[0] !== context.teamId ||
        !activeTeamIds.includes(context.teamId)
      : draft.scope_kind === 'global'
        ? draft.team_ids.length !== 0
        : !context.teamsEnabled ||
          !distinct.size ||
          distinct.size > NEWS_TEAM_MAX ||
          distinct.size !== draft.team_ids.length ||
          draft.team_ids.some((id) => !activeTeamIds.includes(id))
  return {
    title: title < 1 || Array.from(draft.title).length > NEWS_TITLE_MAX,
    body:
      body < 1 ||
      Array.from(draft.body_markdown).length > NEWS_BODY_MAX ||
      new TextEncoder().encode(draft.body_markdown).length > NEWS_BODY_BYTES,
    audience,
    expiry:
      !Number.isInteger(draft.expiry_days) ||
      draft.expiry_days < 1 ||
      draft.expiry_days > 365,
  }
}
export function validNewsDraft(errors: NewsDraftErrors) {
  return !Object.values(errors).some(Boolean)
}
export function sameNewsScope(a: NewsScope, b: NewsScope) {
  return (
    a.scope_kind === b.scope_kind &&
    a.team_ids.length === b.team_ids.length &&
    [...a.team_ids].sort().every((id, i) => id === [...b.team_ids].sort()[i])
  )
}
/** Defense in depth for an already authorized server projection. This is NOT authorization. */
export function visibleNewsItems(
  items: readonly NewsReaderItem[],
  context: NewsContext,
  now: number,
) {
  const seen = new Set<string>()
  return items.filter((item) => {
    const published = Date.parse(item.published_at),
      expiry = item.expires_at === null ? NaN : Date.parse(item.expires_at)
    if (
      !Number.isFinite(published) ||
      published > now ||
      !Number.isFinite(expiry) ||
      !(expiry > now) ||
      seen.has(item.id)
    )
      return false
    if (
      item.scope.kind === 'team' &&
      (context.kind !== 'team' || item.scope.teamId !== context.teamId)
    )
      return false
    seen.add(item.id)
    return true
  })
}
/** A detail is usable only for the exact currently authorized row and scope. */
export function authorizedNewsDetail(
  selected: NewsReaderItem | undefined,
  detail: NewsView<NewsReaderDetail> | null,
  context: NewsContext,
  now: number,
): NewsReaderDetail | null {
  if (
    !selected?.canDetail ||
    detail?.kind !== 'ready' ||
    detail.data.id !== selected.id ||
    !detail.data.canDetail
  )
    return null
  const actual = detail.data.scope
  if (
    actual.kind !== selected.scope.kind ||
    (actual.kind === 'team' &&
      (selected.scope.kind !== 'team' ||
        actual.teamId !== selected.scope.teamId))
  )
    return null
  return visibleNewsItems([detail.data], context, now).length === 1
    ? detail.data
    : null
}
export function dashboardNewsItems(
  view: NewsView<readonly NewsReaderItem[]>,
  context: NewsContext,
  now: number,
) {
  if (view.kind !== 'ready') return []
  return visibleNewsItems(view.data, context, now)
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        Date.parse(b.published_at) - Date.parse(a.published_at) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, 3)
}
/** Explicit HTTPS Markdown links only; no automatic linking/media/HTML/embed. */
export function safeNewsLink(value: string) {
  if (
    !value.toLowerCase().startsWith('https://') ||
    Array.from(value).some(
      (char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127,
    )
  )
    return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' &&
      url.hostname &&
      !url.username &&
      !url.password
      ? url.href
      : null
  } catch {
    return null
  }
}
export type NewsInline =
  | { kind: 'text' | 'strong' | 'emphasis' | 'strike' | 'code'; value: string }
  | { kind: 'link'; value: string; href: string }
/** Minimal bounded Markdown; unsupported syntax remains literal text. React renders every token as text. */
export function parseNewsInline(line: string): NewsInline[] {
  const result: NewsInline[] = []
  const pattern =
    /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|~~([^~\n]+)~~|(?<!!)\[([^\]\n]+)\]\(([^\s)]+)\)/g
  let cursor = 0
  for (const match of line.matchAll(pattern)) {
    if (match.index > cursor)
      result.push({ kind: 'text', value: line.slice(cursor, match.index) })
    if (match[1]) result.push({ kind: 'code', value: match[1] })
    else if (match[2]) result.push({ kind: 'strong', value: match[2] })
    else if (match[3]) result.push({ kind: 'emphasis', value: match[3] })
    else if (match[4]) result.push({ kind: 'strike', value: match[4] })
    else {
      const href = safeNewsLink(match[6])
      result.push(
        href
          ? { kind: 'link', value: match[5], href }
          : { kind: 'text', value: match[0] },
      )
    }
    cursor = match.index + match[0].length
  }
  if (cursor < line.length)
    result.push({ kind: 'text', value: line.slice(cursor) })
  return result
}
