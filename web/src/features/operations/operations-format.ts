import type { Analytics, LogRow } from './api/operations-client'

export type DateWindow = { from: string; to: string }
export function dayInZone(now: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  return ['year', 'month', 'day']
    .map((type) => parts.find((p) => p.type === type)?.value)
    .join('-')
}
export function dateOffset(day: string, offset: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}
export function initialDateWindow(
  timezone: string,
  now = new Date(),
): DateWindow {
  const to = dayInZone(now, timezone)
  return { from: dateOffset(to, -6), to }
}
export function dateWindowValid(
  range: DateWindow,
  historyDays = 90,
  today = range.to,
): boolean {
  const valid = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + 'T00:00:00Z')) &&
    dateOffset(value, 0) === value
  return (
    valid(range.from) &&
    valid(range.to) &&
    range.from <= range.to &&
    range.to <= today &&
    range.from >= dateOffset(today, -(historyDays - 1))
  )
}
export function operationDateTime(
  value: string,
  zone: string,
  locale: 'en' | 'id',
): string {
  try {
    return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-GB', {
      timeZone: zone,
      dateStyle: 'medium',
      timeStyle: 'medium',
    }).format(new Date(value))
  } catch {
    return '—'
  }
}
export function dateLabel(day: string, locale: 'en' | 'id'): string {
  return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(day + 'T12:00:00Z'))
}

// Dates are API-local calendar days, not UTC conversions of event times.
export function dailyTrend(
  range: DateWindow,
  points: ReadonlyArray<{
    date: string
    actions: number
    eligible_requests: number
  }>,
): Array<{
  date: string
  actions: number | null
  eligible_requests: number | null
}> {
  if (!dateWindowValid(range, 90)) return []
  const observed = new Map(points.map((point) => [point.date, point]))
  const daily = []
  for (let day = range.from; day <= range.to; day = dateOffset(day, 1)) {
    daily.push(
      observed.get(day) ?? {
        date: day,
        actions: null,
        eligible_requests: null,
      },
    )
  }
  return daily
}

// A missing probe timestamp is not evidence of an outage (or of health).
export function operationHealthPresentation(
  entry: Analytics['health'][number],
  t: (en: string, id: string) => string,
) {
  const localTransport =
    entry.service === 'Mail' || entry.service === 'WebSocket'
  if (entry.status === 'not_configured') {
    return {
      label: t('Not configured', 'Belum dikonfigurasi'),
      detail: t(
        'Monitoring is not configured for this service.',
        'Pemantauan layanan ini belum dikonfigurasi.',
      ),
      tone: 'neutral' as const,
    }
  }
  if (!entry.checked_at) {
    return {
      label: t('Not verified', 'Belum terverifikasi'),
      detail: localTransport
        ? t(
            'No verified local reachability check.',
            'Belum ada pemeriksaan koneksi lokal terverifikasi.',
          )
        : t(
            'No verified probe result yet.',
            'Belum ada hasil pemeriksaan terverifikasi.',
          ),
      tone: 'neutral' as const,
    }
  }
  switch (entry.status) {
    case 'healthy':
      return {
        label: t('Healthy', 'Sehat'),
        detail:
          entry.service === 'Queue'
            ? t('Worker heartbeat verified.', 'Heartbeat worker terverifikasi.')
            : t(
                'Service check verified.',
                'Pemeriksaan layanan terverifikasi.',
              ),
        tone: 'success' as const,
      }
    case 'available':
      return {
        label: t('Available', 'Tersedia'),
        detail:
          entry.service === 'API'
            ? t(
                'Current API request succeeded.',
                'Permintaan API saat ini berhasil.',
              )
            : localTransport
              ? t(
                  'Local transport reachable.',
                  'Koneksi transport lokal dapat dijangkau.',
                )
              : t(
                  'Verified check succeeded.',
                  'Pemeriksaan terverifikasi berhasil.',
                ),
        tone: 'success' as const,
      }
    case 'degraded':
      return {
        label: t('Degraded', 'Terganggu'),
        detail:
          entry.service === 'Queue'
            ? t('Worker heartbeat was delayed.', 'Heartbeat worker terlambat.')
            : localTransport
              ? t(
                  'Local transport check failed.',
                  'Pemeriksaan koneksi transport lokal gagal.',
                )
              : t(
                  'Verified check reported a problem.',
                  'Pemeriksaan terverifikasi melaporkan gangguan.',
                ),
        tone: 'warning' as const,
      }
    default:
      return {
        label: t('Unavailable', 'Tidak tersedia'),
        detail: t(
          'No current verified result.',
          'Tidak ada hasil terverifikasi saat ini.',
        ),
        tone: 'neutral' as const,
      }
  }
}

export function outcomeLabel(
  value: LogRow['outcome'],
  t: (en: string, id: string) => string,
) {
  switch (value) {
    case 'succeeded':
      return t('Succeeded', 'Berhasil')
    case 'failed':
      return t('Failed', 'Gagal')
    case 'queued':
      return t('Queued', 'Dalam antrean')
    case 'cancelled':
      return t('Cancelled', 'Dibatalkan')
    default:
      return '—'
  }
}
export function displayActor(
  row: LogRow,
  t: (en: string, id: string) => string,
) {
  return (
    row.actor.label ??
    (row.actor.kind === 'system'
      ? t('System', 'Sistem')
      : t('Unavailable', 'Tidak tersedia'))
  )
}

export function operationModuleLabel(
  module: string,
  t: (en: string, id: string) => string,
) {
  const labels: Record<string, [string, string]> = {
    users: ['Users', 'Pengguna'],
    teams: ['Teams', 'Tim'],
    roles: ['Roles', 'Peran'],
    modules: ['Modules', 'Modul'],
    settings: ['Settings', 'Pengaturan'],
    account: ['Account', 'Akun'],
    authentication: ['Authentication', 'Autentikasi'],
    logs: ['Logs', 'Log'],
    analytics: ['Analytics', 'Analitik'],
    news: ['Announcements', 'Pengumuman'],
    announcements: ['Announcements', 'Pengumuman'],
  }
  const label = labels[module]
  return label ? t(...label) : module
}

/** Only known, recorded action taxonomy gets an action-specific sentence.
 * Other events retain their explicit actor, action and target labels. */
export function operationEventSummary(
  event: LogRow,
  t: (en: string, id: string) => string,
) {
  const actor = displayActor(event, t)
  const target =
    event.target.label || t('Unavailable target', 'Target tidak tersedia')
  const labels: Record<string, [string, string]> = {
    'user.account_deactivated': ['deactivated', 'menonaktifkan'],
    'user.account_activated': ['activated', 'mengaktifkan'],
    'role.role_created': ['created', 'membuat'],
    'role.role_updated': ['updated', 'memperbarui'],
    'role.role_archived': ['archived', 'mengarsipkan'],
    'role.role_restored': ['restored', 'memulihkan'],
    'team.team.created': ['created', 'membuat'],
    'team.team.updated': ['updated', 'memperbarui'],
    'team.team.archived': ['archived', 'mengarsipkan'],
    'team.team.restored': ['restored', 'memulihkan'],
    'team.role.created': ['created', 'membuat'],
    'team.role.updated': ['updated', 'memperbarui'],
    'team.role.archived': ['archived', 'mengarsipkan'],
    'team.role.restored': ['restored', 'memulihkan'],
    'settings_runtime.updated': ['updated', 'memperbarui'],
    'settings_auth.updated': ['updated', 'memperbarui'],
    'settings_access.updated': ['updated', 'memperbarui'],
    'settings_mfa.updated': ['updated', 'memperbarui'],
    'settings_app.updated': ['updated', 'memperbarui'],
    'navigation.updated': ['updated', 'memperbarui'],
    'catalog.updated': ['updated', 'memperbarui'],
  }
  const verb = labels[event.action]
  if (verb && (event.outcome === 'succeeded' || event.outcome === null)) {
    return actor + ' ' + t(...verb) + ' ' + target + '.'
  }
  return t(
    actor + ' · ' + event.action_label + ' · ' + target,
    actor + ' · ' + event.action_label + ' · ' + target,
  )
}
