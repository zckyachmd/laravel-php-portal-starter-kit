/** Local UI contracts only. The future API must supply authorized projections and exact capabilities. */
export type AnnouncementContext =
  | { kind: 'console'; teamsEnabled: boolean }
  | { kind: 'team'; teamId: string; teamName: string }
export type AnnouncementScope =
  | { scope_kind: 'global'; team_ids: [] }
  | { scope_kind: 'teams'; team_ids: string[] }
export type AnnouncementDraft = AnnouncementScope & {
  title: string
  body_markdown: string
  pinned: boolean
  pinned_until?: string | null
  notify_recipients?: boolean
  notify_email?: boolean
  expiry_days: number
}
export type AnnouncementStatus =
  | 'draft'
  | 'scheduled'
  | 'schedule_failed'
  | 'published'
  | 'expired'
  | 'archived'
export type AnnouncementPolicy = {
  enabled: boolean
  default_expiry_days: number
  archive_retention_days: number
  version: number
  push_enabled: boolean
  email_enabled: boolean
}
export type AnnouncementPolicyCapabilities = {
  canView: boolean
  canManage: boolean
  canActivate: boolean
}
export type AnnouncementEmailReason =
  | 'off'
  | 'publisher_off'
  | 'policy_off'
  | 'smtp_unavailable'
  | 'no_opt_in'
  | 'eligible'
export type AnnouncementDeliveryPolicy = {
  push: 'unavailable' | 'available'
  email: 'unavailable' | 'off' | 'available'
}
export type AnnouncementTeamOption = {
  id: string
  name: string
  active: boolean
}
export type AnnouncementRowCapabilities = {
  canDetail: boolean
  canEdit: boolean
  canPublish: boolean
  canArchive: boolean
  canViewDelivery: boolean
  canViewReaders?: boolean
  canExportReaders?: boolean
  canSchedule?: boolean
  canCancelSchedule?: boolean
}
export type AnnouncementManagementRow = {
  id: string
  title: string
  status: AnnouncementStatus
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
  reader_count?: number | null
  scheduled_at?: string | null
  scheduled_timezone?: string | null
  schedule_failure?: 'review_required' | null
  capabilities: AnnouncementRowCapabilities
}
/** Reader projection contains only the authorized scope, never every target team. */
export type AnnouncementReaderItem = {
  id: string
  title: string
  excerpt: string
  scope: { kind: 'global' } | { kind: 'team'; teamId: string; label: string }
  pinned: boolean
  pinned_until?: string | null
  published_at: string
  updated_at: string
  expires_at: string | null
  actorLabel: string | null
  reader_count?: number | null
  publish_generation?: 1
  unread: boolean
  canDetail: boolean
}
export type AnnouncementReaderDetail = AnnouncementReaderItem & {
  body_markdown: string
}
export type AnnouncementView<T> =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'error' }
  | { kind: 'ready'; data: T }
export type AnnouncementReview = {
  id: string
  revision: number
  publish_generation: 0 | 1
  title: string
  audienceLabel: string
  eligibleAccounts: number | null
  pinned: boolean
  pinnedUntil: string | null
  notifyRecipients: boolean
  notificationAccounts: number | null
  notifyEmail?: boolean
  emailAccounts?: number | null
  emailReason?: AnnouncementEmailReason
  expiresAt: string | null
  delivery: AnnouncementDeliveryPolicy
}
export type AnnouncementDeliverySummary = {
  eligible: number
  inboxCreated: number
  queued: number
  accepted: number
  skipped: number
  failed: number
  unknown: number
  pending: number
}
export const announcementPolicyDefaults: AnnouncementPolicy = {
  enabled: false,
  default_expiry_days: 30,
  archive_retention_days: 180,
  version: 1,
  push_enabled: false,
  email_enabled: false,
}
export const ANNOUNCEMENT_TITLE_MAX = 120
export const ANNOUNCEMENT_BODY_MAX = 12_000
export const ANNOUNCEMENT_BODY_BYTES = 48_000
export const ANNOUNCEMENT_TEAM_MAX = 50
export function validAnnouncementPolicy(value: AnnouncementPolicy) {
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
export function sameAnnouncementPolicy(
  a: AnnouncementPolicy,
  b: AnnouncementPolicy,
) {
  return (
    a.enabled === b.enabled &&
    a.default_expiry_days === b.default_expiry_days &&
    a.archive_retention_days === b.archive_retention_days &&
    a.push_enabled === b.push_enabled &&
    a.email_enabled === b.email_enabled
  )
}
export function defaultAnnouncementScope(
  context: AnnouncementContext,
): AnnouncementScope {
  return context.kind === 'team'
    ? { scope_kind: 'teams', team_ids: [context.teamId] }
    : { scope_kind: 'global', team_ids: [] }
}
export type AnnouncementDraftErrors = {
  title: boolean
  body: boolean
  audience: boolean
  expiry: boolean
}
/** Validate a new timed pin against the current announcement lifetime. */
export function validAnnouncementPin(
  value: string | null | undefined,
  expiry: string | null,
  expiryDays: number,
  now: number,
) {
  const pin = value ? Date.parse(value) : NaN
  const limit = expiry ? Date.parse(expiry) : now + expiryDays * 86400000
  return (
    Number.isFinite(pin) && Number.isFinite(limit) && pin > now && pin <= limit
  )
}
export function announcementDraftErrors(
  draft: AnnouncementDraft,
  context: AnnouncementContext,
  activeTeamIds: readonly string[],
): AnnouncementDraftErrors {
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
          distinct.size > ANNOUNCEMENT_TEAM_MAX ||
          distinct.size !== draft.team_ids.length ||
          draft.team_ids.some((id) => !activeTeamIds.includes(id))
  return {
    title: title < 1 || Array.from(draft.title).length > ANNOUNCEMENT_TITLE_MAX,
    body:
      body < 1 ||
      Array.from(draft.body_markdown).length > ANNOUNCEMENT_BODY_MAX ||
      new TextEncoder().encode(draft.body_markdown).length >
        ANNOUNCEMENT_BODY_BYTES,
    audience,
    expiry:
      !Number.isInteger(draft.expiry_days) ||
      draft.expiry_days < 1 ||
      draft.expiry_days > 365,
  }
}
export function validAnnouncementDraft(errors: AnnouncementDraftErrors) {
  return !Object.values(errors).some(Boolean)
}
export function sameAnnouncementScope(
  a: AnnouncementScope,
  b: AnnouncementScope,
) {
  return (
    a.scope_kind === b.scope_kind &&
    a.team_ids.length === b.team_ids.length &&
    [...a.team_ids].sort().every((id, i) => id === [...b.team_ids].sort()[i])
  )
}
/** Defense in depth for an already authorized server projection. This is NOT authorization. */
/** Table audience presentation must not hide an already authorized own-team row. */
export function visibleAnnouncementManagementRows<
  T extends Pick<AnnouncementManagementRow, 'scope_kind'>,
>(rows: readonly T[], context: AnnouncementContext) {
  return rows.filter((row) =>
    context.kind === 'team'
      ? row.scope_kind === 'teams'
      : context.teamsEnabled || row.scope_kind === 'global',
  )
}
export function visibleAnnouncementItems<T extends AnnouncementReaderItem>(
  items: readonly T[],
  context: AnnouncementContext,
  now: number,
) {
  const seen = new Set<string>()
  return items
    .filter((item) => {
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
    .map((item) =>
      item.pinned && item.pinned_until && Date.parse(item.pinned_until) <= now
        ? { ...item, pinned: false }
        : item,
    )
}
/** A detail is usable only for the exact currently authorized row and scope. */
export function authorizedAnnouncementDetail(
  selected: AnnouncementReaderItem | undefined,
  detail: AnnouncementView<AnnouncementReaderDetail> | null,
  context: AnnouncementContext,
  now: number,
): AnnouncementReaderDetail | null {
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
  return visibleAnnouncementItems([detail.data], context, now)[0] ?? null
}
/** A successful reader body is eligible for an explicit receipt, never a list preview. */
export function eligibleAnnouncementReadReceipt(
  detail: AnnouncementReaderDetail,
  expectedId: string,
  visible: boolean,
  now: number,
) {
  const expires = Date.parse(detail.expires_at ?? '')
  const published = Date.parse(detail.published_at)
  return (
    visible &&
    detail.id === expectedId &&
    detail.canDetail &&
    detail.publish_generation === 1 &&
    Number.isFinite(expires) &&
    expires > now &&
    Number.isFinite(published) &&
    published <= now
  )
}
/** Pinned global announcements precede pinned team announcements, then newest ordinary items. */
export function orderedAnnouncementItems(
  items: readonly AnnouncementReaderItem[],
) {
  return [...items].sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      (a.pinned && b.pinned
        ? Number(b.scope.kind === 'global') - Number(a.scope.kind === 'global')
        : 0) ||
      Date.parse(b.published_at) - Date.parse(a.published_at) ||
      a.id.localeCompare(b.id),
  )
}
export function dashboardAnnouncementItems(
  view: AnnouncementView<readonly AnnouncementReaderItem[]>,
  context: AnnouncementContext,
  now: number,
) {
  if (view.kind !== 'ready') return []
  return orderedAnnouncementItems(
    visibleAnnouncementItems(view.data, context, now),
  ).slice(0, 3)
}
/** Explicit HTTPS Markdown links only; no automatic linking/media/HTML/embed. */
export function safeAnnouncementLink(value: string) {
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
export type AnnouncementInline =
  | { kind: 'text' | 'strong' | 'emphasis' | 'strike' | 'code'; value: string }
  | { kind: 'link'; value: string; href: string }
/** Minimal bounded Markdown; unsupported syntax remains literal text. React renders every token as text. */
export function parseAnnouncementInline(line: string): AnnouncementInline[] {
  const result: AnnouncementInline[] = []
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
      const href = safeAnnouncementLink(match[6])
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

export function emailReviewLabel(
  reason: AnnouncementEmailReason | undefined,
  count: number | null | undefined,
  t: (en: string, id: string) => string,
) {
  switch (reason) {
    case 'policy_off':
      return t('Off · module email policy', 'Nonaktif · kebijakan email modul')
    case 'smtp_unavailable':
      return t(
        'Unavailable · SMTP is not configured',
        'Tidak tersedia · SMTP belum dikonfigurasi',
      )
    case 'no_opt_in':
      return t(
        '0 · no eligible recipients opted in',
        '0 · tidak ada penerima yang menyetujui',
      )
    case 'eligible':
      return count == null
        ? t('Count unavailable', 'Jumlah tidak tersedia')
        : count +
            ' ' +
            t(
              'opted-in recipients (estimated)',
              'penerima yang menyetujui (perkiraan)',
            )
    default:
      return t('Off · email not selected', 'Nonaktif · email tidak dipilih')
  }
}
