import type { ChatMessage, ChatTranslate } from './chat-presentation'

export function continuesChatMessage(
  previous: ChatMessage | undefined,
  next: ChatMessage,
  unreadBoundary?: string,
) {
  if (
    !previous ||
    previous.state !== 'sent' ||
    next.state !== 'sent' ||
    next.dayLabel ||
    unreadBoundary === next.id ||
    previous.own !== next.own ||
    previous.author !== next.author ||
    ((previous.authorKey || next.authorKey) &&
      previous.authorKey !== next.authorKey)
  )
    return false
  // Group only exact observed nearby messages. Preview fixtures without a server timestamp group within the same displayed minute.
  if (!previous.createdAt || !next.createdAt)
    return previous.timeLabel === next.timeLabel
  const elapsed = Date.parse(next.createdAt) - Date.parse(previous.createdAt)
  return Number.isFinite(elapsed) && elapsed >= 0 && elapsed <= 5 * 60_000
}

/** Derive visible calendar separators only from observed message timestamps. */
export function withChatDayLabels(
  messages: readonly ChatMessage[],
  t: ChatTranslate,
  now = new Date(),
) {
  const locale = t('en', 'id-ID')
  const key = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  })
  const short = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
  })
  const full = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
  let previous: string | undefined
  return messages.map((message) => {
    if (!message.createdAt) return message
    const date = new Date(message.createdAt)
    if (!Number.isFinite(date.getTime())) return message
    const day = key.format(date)
    const changed = day !== previous
    previous = day
    if (!changed || message.dayLabel) return message
    const label =
      day === key.format(now)
        ? `${t('Today', 'Hari ini')}, ${short.format(date)}`
        : date.getFullYear() === now.getFullYear()
          ? short.format(date)
          : full.format(date)
    return { ...message, dayLabel: label }
  })
}
