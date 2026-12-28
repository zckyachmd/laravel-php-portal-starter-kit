const restrictedDestinations = new Set([
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/two-factor-challenge',
  '/verify-email',
  '/mfa-enrollment',
  '/mfa-recovery',
  '/passkey-challenge',
  '/access-required',
])

/** Session enforcement routes must never be held behind an unsaved-draft prompt. */
export function blocksAccountDraftNavigation(
  dirty: boolean,
  currentPath: string,
  nextPath: string,
): boolean {
  return (
    dirty && currentPath !== nextPath && !restrictedDestinations.has(nextPath)
  )
}
