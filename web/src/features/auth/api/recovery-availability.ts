type RecoveryOptionsState = {
  isFetching: boolean
  isError: boolean
  data?: { forgot_password_enabled: boolean; reset_email_enabled: boolean }
}

// Cached or failed availability never authorizes a recovery path.
export function recoveryAvailability(
  state: RecoveryOptionsState,
  flow: 'request' | 'redeem',
): 'pending' | 'error' | 'open' | 'closed' {
  if (state.isFetching) return 'pending'
  if (state.isError) return 'error'
  if (!state.data) return 'pending'
  return state.data.reset_email_enabled === true &&
    (flow === 'redeem' || state.data.forgot_password_enabled === true)
    ? 'open'
    : 'closed'
}
