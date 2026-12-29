export interface FixedChallenge {
  length: number
  alphabet: 'digits' | 'alphanumeric'
  caseSensitive?: boolean
}

/** Normalize only a fixed-format code supplied by a trusted challenge descriptor. */
export function normalizeFixedChallenge(value: string, format: FixedChallenge) {
  const normalized = value
    .normalize('NFKC')
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) =>
      String(digit.charCodeAt(0) % 16),
    )
  const allowed =
    format.alphabet === 'digits'
      ? normalized.replace(/[^0-9]/g, '')
      : normalized.replace(/[^a-zA-Z0-9]/g, '')
  return (
    format.caseSensitive === false ? allowed.toUpperCase() : allowed
  ).slice(0, format.length)
}

/** A complete TOTP clipboard value, without extracting or truncating digits from arbitrary text. */
export function parseCompleteTotpPaste(value: string): string | null {
  if (value.length > 64) return null
  const normalized = value
    .normalize('NFKC')
    .trim()
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) =>
      String(digit.charCodeAt(0) % 16),
    )
  return /^[0-9]{6}$/.test(normalized)
    ? normalized
    : /^[0-9]{3}[ -][0-9]{3}$/.test(normalized)
      ? normalized.replace(/[ -]/, '')
      : null
}
