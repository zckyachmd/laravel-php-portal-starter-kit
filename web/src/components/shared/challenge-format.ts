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
