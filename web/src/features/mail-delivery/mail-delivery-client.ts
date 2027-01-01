import {
  routeFilterPage,
  routeFilterText,
} from '../../lib/page-filter-schema.ts'
import {
  accessGet,
  accessPath,
  accessSegment,
  bool,
  int,
  list,
  nullableString,
  record,
  string,
} from '../access-management/api/access-client.ts'
import {
  ApiResponseError,
  assertPortalPrefix,
} from '../../services/api/client.ts'
import { sessionMutation } from '../../services/api/session-mutation.ts'

export const mailSources = [
  'verify',
  'reset',
  'assisted_reset',
  'invitation',
  'pending',
  'changed',
  'announcement',
] as const
export const mailStates = [
  'queued',
  'processing',
  'accepted',
  'failed',
  'uncertain',
  'skipped',
] as const
export type MailSource = (typeof mailSources)[number]
export type MailState = (typeof mailStates)[number]
export type MailSearch = {
  search?: string
  source?: MailSource
  state?: MailState
  from?: string
  to?: string
  sort?: 'newest' | 'oldest'
  page?: number
  per_page?: 5 | 10 | 20 | 25 | 50
}
function choice<T extends string>(value: unknown, values: readonly T[]): T {
  if (typeof value !== 'string' || !values.includes(value as T))
    throw new ApiResponseError('Unknown mail delivery state')
  return value as T
}
function uuid(value: unknown) {
  const id = string(value)
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    throw new ApiResponseError('Invalid delivery identifier')
  return id
}
function summary(value: unknown) {
  const r = record(value)
  return {
    id: uuid(r.id),
    source: choice(r.source, mailSources),
    state: choice(r.state, mailStates),
    subject: nullableString(r.subject),
    attempt_count: int(r.attempt_count),
    created_at: string(r.created_at),
    updated_at: string(r.updated_at),
  }
}
function row(value: unknown) {
  const r = record(value)
  return {
    ...summary(r),
    recipient: nullableString(r.recipient),
    recipient_count: int(r.recipient_count),
  }
}
export type MailRow = ReturnType<typeof row>
function recipient(value: unknown) {
  const r = record(value)
  return { id: uuid(r.id), masked_address: string(r.masked_address) }
}
function paged<T>(value: unknown, decode: (value: unknown) => T) {
  const r = record(value)
  const result = {
    data: list(r.data, decode),
    page: int(r.page),
    per_page: int(r.per_page),
    total: int(r.total),
  }
  if (
    !result.page ||
    !result.per_page ||
    result.data.length > result.per_page ||
    result.data.length > result.total
  )
    throw new ApiResponseError('Invalid mail delivery page')
  return result
}
export function decodeMailDeliveryStats(value: unknown, expectedTotal: number) {
  const r = record(value)
  const stats = {
    total: int(r.total),
    accepted: int(r.accepted),
    pending: int(r.pending),
    failed: int(r.failed),
    uncertain: int(r.uncertain),
    skipped: int(r.skipped),
  }
  if (
    stats.total !== expectedTotal ||
    stats.total !==
      stats.accepted +
        stats.pending +
        stats.failed +
        stats.uncertain +
        stats.skipped
  )
    throw new ApiResponseError('Invalid mail delivery statistics')
  return stats
}
export type MailDeliveryStats = ReturnType<typeof decodeMailDeliveryStats>

function listPage(value: unknown) {
  const page = paged(value, row)
  const r = record(value)
  return {
    ...page,
    stats: decodeMailDeliveryStats(r.stats, page.total),
    can_detail: bool(r.can_detail),
  }
}
function recipientPage(value: unknown) {
  return paged(value, recipient)
}
export type MailRecipientPage = ReturnType<typeof recipientPage>
function attempt(value: unknown) {
  const r = record(value)
  return {
    number: int(r.number),
    state: choice(r.state, mailStates),
    started_at: string(r.started_at),
    finished_at: nullableString(r.finished_at),
    failure_code: nullableString(r.failure_code),
  }
}
export function inertPreview(value: unknown) {
  const r = record(value)
  const html = string(r.html),
    text = string(r.text)
  // Server renders a code-owned redacted template. Reject unexpected tags or references before passing to the sandbox.
  const allowed = new Set([
    'html',
    'head',
    'meta',
    'title',
    'style',
    'body',
    'table',
    'tbody',
    'tr',
    'td',
    'h1',
    'p',
    'span',
    'img',
  ])
  const sourceAttrs = Array.from(html.matchAll(/\bsrc\s*=/gi))
  const images = Array.from(html.matchAll(/\bsrc\s*=\s*["']([^"']+)["']/gi))
  if (
    Array.from(html.matchAll(/<\s*\/?\s*([a-z][a-z0-9:-]*)\b/gi)).some(
      (match) => !allowed.has(match[1].toLowerCase()),
    ) ||
    sourceAttrs.length !== images.length ||
    /\b(?:srcset|srcdoc|action|formaction|background|poster)\s*=/i.test(html) ||
    /http-equiv\s*=\s*(?!["']Content-Security-Policy["'])/i.test(html) ||
    html.length > 400000 ||
    text.length > 16000 ||
    /<(?:script|a|iframe|object|embed|form|svg|link|base)\b|\bhref\s*=|\bon[a-z]+\s*=|\burl\s*\(|@import/i.test(
      html,
    ) ||
    images.some(
      (m) => !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(m[1]),
    ) ||
    !html.includes(
      "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none';",
    )
  ) {
    throw new ApiResponseError('Invalid inert email preview')
  }
  return { html, text, expires_at: string(r.expires_at) }
}
export type MailPreview = ReturnType<typeof inertPreview>
const historyEvents = ['requested', ...mailStates] as const
function historyEntry(value: unknown) {
  const r = record(value)
  const event = choice(r.event, historyEvents)
  const at = nullableString(r.at)
  if (
    (at === null && event !== 'requested') ||
    (at !== null && !Number.isFinite(Date.parse(at)))
  )
    throw new ApiResponseError('Invalid delivery history timestamp')
  return {
    event,
    at,
    attempt: r.attempt === null ? null : int(r.attempt),
    failure_code: nullableString(r.failure_code),
  }
}
export function decodeDeliveryHistory(value: unknown) {
  const events = list(value, historyEntry)
  if (
    events.length < 2 ||
    events.length > 43 ||
    events[0].event !== 'requested' ||
    events[1].event !== 'queued'
  )
    throw new ApiResponseError('Invalid delivery history')
  if (
    events[0].attempt !== null ||
    events[1].attempt !== null ||
    events[0].failure_code !== null ||
    events[1].failure_code !== null
  )
    throw new ApiResponseError('Invalid delivery request or queue event')
  let activeAttempt: number | null = null
  let lastAttempt = 0
  for (let i = 1; i < events.length; i++) {
    const previous = events[i - 1].at,
      current = events[i].at
    if (
      previous !== null &&
      current !== null &&
      Date.parse(previous) > Date.parse(current)
    )
      throw new ApiResponseError('Delivery history is out of order')
    if (i === 1) continue
    const event = events[i]
    if (event.event === 'processing') {
      if (
        activeAttempt !== null ||
        event.attempt === null ||
        event.attempt <= lastAttempt ||
        event.failure_code !== null
      )
        throw new ApiResponseError('Invalid delivery attempt start')
      activeAttempt = event.attempt
      lastAttempt = event.attempt
    } else if (
      event.event === 'skipped' &&
      event.attempt === null &&
      i === 2 &&
      events.length === 3
    ) {
      // Expired queued intent, never claimed.
    } else if (
      ['accepted', 'failed', 'uncertain', 'skipped'].includes(event.event) &&
      activeAttempt !== null &&
      event.attempt === activeAttempt
    ) {
      activeAttempt = null
    } else throw new ApiResponseError('Invalid delivery history transition')
  }
  return events
}
function detail(value: unknown) {
  const r = record(value),
    groups = record(r.recipients)
  if (
    'preview' in r ||
    Object.keys(groups).some((key) => key !== 'to' && key !== 'cc')
  )
    throw new ApiResponseError('Unexpected private recipients')
  return {
    ...summary(r),
    failure_code: nullableString(r.failure_code),
    preview_available: bool(r.preview_available),
    history: decodeDeliveryHistory(r.history),
    recipients: { to: recipientPage(groups.to), cc: recipientPage(groups.cc) },
    attempts: list(r.attempts, attempt),
    can_reveal: bool(r.can_reveal),
    can_view_bcc: bool(r.can_view_bcc),
    can_retry: bool(r.can_retry),
    can_resend: bool(r.can_resend),
  }
}
export type MailDetail = ReturnType<typeof detail>
const base = '/api/v1/operations/email-delivery' as const
const exact = (id: string) => `${base}/${accessSegment(id)}` as const
export const getMailDeliveries = (search: MailSearch, signal?: AbortSignal) =>
  accessGet(accessPath(base, search), listPage, signal)
export const getMailDelivery = (id: string, signal?: AbortSignal) =>
  accessGet(exact(id), detail, signal)
export const getMailRecipients = (
  id: string,
  kind: 'to' | 'cc',
  page: number,
  search?: string,
  signal?: AbortSignal,
) =>
  accessGet(
    accessPath(`${exact(id)}/recipients/${kind}`, { page, search }),
    recipientPage,
    signal,
  )
async function privateMutation<T>(
  path: `/api/v1/${string}`,
  body: Record<string, unknown>,
  decode: (value: unknown) => T,
  status = 200,
) {
  const response = await sessionMutation(path, 'POST', body, [status])
  assertPortalPrefix(response)
  if (
    !response.headers
      .get('Cache-Control')
      ?.split(',')
      .some((part) => part.trim().toLowerCase() === 'no-store') ||
    response.headers.get('Content-Type')?.split(';')[0].trim() !==
      'application/json'
  )
    throw new ApiResponseError('Invalid private delivery response')
  return decode(await response.json())
}
export const getMailPreview = (id: string) =>
  privateMutation(`${exact(id)}/preview`, {}, inertPreview)
export const getPrivateMailRecipients = (
  id: string,
  currentPassword: string,
  page: number,
  search?: string,
) =>
  privateMutation(
    `${exact(id)}/bcc`,
    { current_password: currentPassword, page, search },
    recipientPage,
  )
export const revealMailRecipient = (
  id: string,
  recipientId: string,
  currentPassword: string,
) =>
  privateMutation(
    `${exact(id)}/recipients/${accessSegment(recipientId)}/reveal`,
    { current_password: currentPassword },
    (r) => string(record(r).address),
  )
export const reissueMail = (
  id: string,
  action: 'retry' | 'resend',
  reason: string,
) =>
  privateMutation(
    `${exact(id)}/${action}`,
    { reason },
    (r) => uuid(record(r).id),
    202,
  )
export function validateMailSearch(input: Record<string, unknown>): MailSearch {
  const positiveInteger = (value: unknown) =>
    typeof value === 'number' && Number.isInteger(value)
      ? value
      : typeof value === 'string' && /^\d{1,5}$/.test(value)
        ? Number(value)
        : 0
  const size = positiveInteger(input.per_page)
  const date = (x: unknown) =>
    typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : undefined
  const from = date(input.from),
    to = date(input.to)
  return {
    search: routeFilterText(input.search, 100, { numeric: true }),
    source: mailSources.find((v) => v === input.source),
    state: mailStates.find((v) => v === input.state),
    from: from && to && from <= to ? from : undefined,
    to: from && to && from <= to ? to : undefined,
    sort: input.sort === 'oldest' ? 'oldest' : undefined,
    page: routeFilterPage(input.page),
    per_page:
      size === 5 || size === 10 || size === 25 || size === 50
        ? size
        : undefined,
  }
}
