export const CHAT_ABSOLUTE_CHARACTER_LIMIT = 8000
export const CHAT_ABSOLUTE_BYTE_LIMIT = 32000

export type ChatInline =
  | { kind: 'text' | 'bold' | 'italic' | 'strike' | 'code'; text: string }
  | { kind: 'link'; text: string; href: string; domain: string }

export type ChatBlock =
  | { kind: 'text' | 'quote'; tokens: ChatInline[] }
  | { kind: 'code'; text: string }

export function chatTextSize(text: string) {
  return {
    characters: Array.from(text).length,
    bytes: new TextEncoder().encode(text).length,
  }
}

/** Advisory mirror of the inert server validation; the future server remains authoritative. */
export function chatTextIssue(
  text: string,
  limit: number,
): 'empty' | 'length' | 'unsupported' | null {
  if (
    !Number.isInteger(limit) ||
    limit < 256 ||
    limit > CHAT_ABSOLUTE_CHARACTER_LIMIT
  )
    return 'length'
  const size = chatTextSize(text)
  if (size.characters > limit || size.bytes > CHAT_ABSOLUTE_BYTE_LIMIT)
    return 'length'
  if (!text.trim()) return 'empty'
  const hasControl = Array.from(text).some((character) => {
    const code = character.charCodeAt(0)
    return (
      (code < 32 && ![9, 10, 13].includes(code)) || (code >= 127 && code <= 159)
    )
  })
  if (
    hasControl ||
    /\p{Cs}/u.test(text) ||
    /<\s*[\/?!]?\p{L}/u.test(text) ||
    text.includes('![')
  )
    return 'unsupported'
  return null
}

export function canSubmitChatText(text: string, limit: number): boolean {
  return chatTextIssue(text, limit) === null
}

/** Explicit web links only. No automatic link preview, URL fetch, or image rendering. */
export function safeChatLink(
  raw: string,
): { href: string; domain: string } | null {
  if (
    !/^https?:\/\//i.test(raw) ||
    raw.length > 2048 ||
    /\s/u.test(raw) ||
    Array.from(raw).some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    return null
  try {
    const url = new URL(raw)
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    )
      return null
    return { href: url.href, domain: url.host }
  } catch {
    return null
  }
}

const inlineMarkers = [
  { marker: '**', kind: 'bold' },
  { marker: '~~', kind: 'strike' },
  { marker: '`', kind: 'code' },
  { marker: '*', kind: 'italic' },
] as const

/**
 * Deliberately small, flat token grammar; not a general Markdown/HTML parser.
 * Unsupported syntax remains literal text. Only React text nodes render content.
 */
function parseInline(text: string, links: boolean): ChatInline[] {
  const result: ChatInline[] = []
  let plain = ''
  const flush = () => {
    if (plain) result.push({ kind: 'text', text: plain })
    plain = ''
  }
  for (let i = 0; i < text.length;) {
    // Once the result is dense, retain the rest as literal text rather than
    // allowing formatting to create an unbounded number of DOM elements.
    if (result.length >= 256) {
      plain += text.slice(i)
      break
    }
    if (
      text[i] === '\\' &&
      i + 1 < text.length &&
      /[*~`[\]\\]/.test(text[i + 1])
    ) {
      plain += text[i + 1]
      i += 2
      continue
    }
    if (text.startsWith('![', i)) {
      const end = text.indexOf(')', i + 2)
      if (end !== -1) {
        plain += text.slice(i, end + 1)
        i = end + 1
        continue
      }
    }
    if (links && text[i] === '[' && text[i - 1] !== '!') {
      const labelEnd = text.indexOf('](', i + 1)
      const end = labelEnd === -1 ? -1 : text.indexOf(')', labelEnd + 2)
      if (labelEnd > i + 1 && end > labelEnd + 2) {
        const link = safeChatLink(text.slice(labelEnd + 2, end))
        if (link) {
          flush()
          result.push({
            kind: 'link',
            text: text.slice(i + 1, labelEnd),
            ...link,
          })
          i = end + 1
          continue
        }
        // Failed link validation must not partially reparse its destination.
        plain += text.slice(i, end + 1)
        i = end + 1
        continue
      }
    }
    const marker = inlineMarkers.find(({ marker }) =>
      text.startsWith(marker, i),
    )
    if (marker) {
      const end = text.indexOf(marker.marker, i + marker.marker.length)
      if (end > i + marker.marker.length) {
        flush()
        result.push({
          kind: marker.kind,
          text: text.slice(i + marker.marker.length, end),
        })
        i = end + marker.marker.length
        continue
      }
      plain += marker.marker
      i += marker.marker.length
      continue
    }
    plain += text[i]
    i += 1
  }
  flush()
  return result
}

export function parseChatText(
  text: string,
  options: { markdown: boolean; links: boolean },
): ChatBlock[] {
  // Unexpected oversized data renders literally; no tokenization.
  if (!options.markdown || text.length > CHAT_ABSOLUTE_CHARACTER_LIMIT * 2) {
    return [{ kind: 'text', tokens: [{ kind: 'text', text }] }]
  }
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ChatBlock[] = []
  let plain: string[] = []
  const flush = () => {
    if (plain.length)
      blocks.push({
        kind: 'text',
        tokens: parseInline(plain.join('\n'), options.links),
      })
    plain = []
  }
  for (let i = 0; i < lines.length; i += 1) {
    if (blocks.length >= 128) {
      plain.push(...lines.slice(i))
      break
    }
    if (lines[i].startsWith('```')) {
      const close = lines.findIndex((line, j) => j > i && line.trim() === '```')
      if (close !== -1) {
        flush()
        blocks.push({
          kind: 'code',
          text: lines.slice(i + 1, close).join('\n'),
        })
        i = close
        continue
      }
    }
    if (lines[i].startsWith('> ')) {
      flush()
      const quote = [lines[i].slice(2)]
      while (i + 1 < lines.length && lines[i + 1].startsWith('> ')) {
        i += 1
        quote.push(lines[i].slice(2))
      }
      blocks.push({
        kind: 'quote',
        tokens: parseInline(quote.join('\n'), options.links),
      })
    } else {
      plain.push(lines[i])
    }
  }
  flush()
  return blocks
}

export function replaceChatSelection(
  value: string,
  start: number,
  end: number,
  prefix: string,
  suffix = '',
  placeholder = '',
) {
  const selected = value.slice(start, end) || placeholder
  const text =
    value.slice(0, start) + prefix + selected + suffix + value.slice(end)
  return {
    text,
    selectionStart: start + prefix.length,
    selectionEnd: start + prefix.length + selected.length,
  }
}
