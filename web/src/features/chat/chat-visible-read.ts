export type VisibleReadMessage = { id: string; sequence: number }
type Candidate = VisibleReadMessage & {
  top: number
  bottom: number
  height: number
}

/** No read acknowledgment unless a persisted incoming message actually overlaps the visible history viewport. */
export function visibleReadMessage(
  active: boolean,
  viewport: { top: number; bottom: number },
  candidates: readonly Candidate[],
): VisibleReadMessage | undefined {
  if (!active || viewport.bottom <= viewport.top) return undefined
  let highest: VisibleReadMessage | undefined
  for (const row of candidates) {
    const overlap =
      Math.min(row.bottom, viewport.bottom) - Math.max(row.top, viewport.top)
    if (
      row.height > 0 &&
      overlap >= Math.min(24, row.height / 2) &&
      row.id &&
      Number.isSafeInteger(row.sequence) &&
      row.sequence > (highest?.sequence ?? 0)
    ) {
      highest = { id: row.id, sequence: row.sequence }
    }
  }
  return highest
}
