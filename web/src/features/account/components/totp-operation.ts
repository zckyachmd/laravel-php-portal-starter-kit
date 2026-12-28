export type TotpOperation = 'enroll' | 'resume' | 'regenerate' | 'disable'

/** Critical authenticator mutations always ask for a new explicit proof in the dialog. */
export function requiresDirectTotpProof(operation: TotpOperation): boolean {
  return operation === 'regenerate' || operation === 'disable'
}
