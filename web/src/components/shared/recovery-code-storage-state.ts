export function canAcknowledgeRecoveryCodes(
  codeCount: number,
  exported: boolean,
  acknowledged: boolean,
): boolean {
  return codeCount > 0 && exported && acknowledged
}

/** Request a local browser download without persisting codes in application storage. */
export function downloadRecoveryCodes(codes: readonly string[]) {
  if (codes.length === 0) throw new Error('No recovery codes available')
  const blob = new Blob([codes.join('\n') + '\n'], {
    type: 'text/plain;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  try {
    anchor.href = url
    anchor.download = 'portal-recovery-codes.txt'
    anchor.style.display = 'none'
    document.body.append(anchor)
    anchor.click()
  } finally {
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
