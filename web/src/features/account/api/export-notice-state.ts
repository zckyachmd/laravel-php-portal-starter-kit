import type { PortalAccountNotification } from './account-notifications.ts'
/** A baseline is established on first successful hydration; old notifications never become new toasts. */
export type ExportNoticeCursor = { time: number; ids: ReadonlySet<string> }
export function exportNoticeEvents(
  previous: ExportNoticeCursor | null,
  items: readonly PortalAccountNotification[],
) {
  const latest = Math.max(
    previous?.time ?? 0,
    ...items.map((i) => Date.parse(i.created_at)).filter(Number.isFinite),
  )
  const fresh = previous
    ? items.filter(
        (i) =>
          i.type === 'account.export_ready' &&
          i.download_available === true &&
          i.read_at === null &&
          !previous.ids.has(i.id) &&
          Date.parse(i.created_at) >= previous.time,
      )
    : []
  // Track only the newest instant; older rows cannot cross the watermark even when pagination changes.
  const ids = new Set([
    ...(previous && previous.time === latest ? previous.ids : []),
    ...items
      .filter((i) => Date.parse(i.created_at) === latest)
      .map((i) => i.id),
  ])
  return { cursor: { time: latest, ids }, fresh: [...fresh].reverse() }
}
