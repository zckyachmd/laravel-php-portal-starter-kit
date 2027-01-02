export function authFrameClass(
  split: boolean,
  intent?: 'login' | 'register',
  gate = false,
) {
  return (
    'auth-review-page min-h-dvh flex flex-col ' +
    (split
      ? 'auth-review-split ' +
        (intent === 'register' ? 'auth-review-register' : '')
      : 'auth-review-single ' + (gate ? 'auth-review-gate' : ''))
  )
}
export type AuthCardWidth = boolean | 'recovery' | 'compact'

export function authRouteGeometry(pathname: string) {
  const split = pathname === '/login' || pathname === '/register'
  return {
    split,
    intent: pathname === '/register' ? ('register' as const) : undefined,
    gate: [
      '/required-password',
      '/mfa-enrollment',
      '/mfa-recovery',
      '/access-required',
      '/invitation',
    ].includes(pathname),
    wide:
      pathname === '/two-factor-challenge' ? ('compact' as const) : undefined,
  }
}
