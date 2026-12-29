export function canAcknowledgeRecoveryCodes(
  codeCount: number,
  exported: boolean,
  acknowledged: boolean,
): boolean {
  return codeCount > 0 && exported && acknowledged
}

// Export is a real user action, not proof of private storage or server-side activation.
export function canCompleteRecoveryEnrollment(
  codeCount: number,
  exported: boolean,
) {
  return codeCount > 0 && exported
}

/** Export action is a UI gate, not proof the file was saved safely. */
export function canFinishRecoveryRotation(
  codeCount: number,
  exported: boolean,
  expiresAt: string | null,
  now = Date.now(),
): boolean {
  return (
    codeCount === 8 &&
    exported &&
    expiresAt !== null &&
    Date.parse(expiresAt) > now
  )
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
