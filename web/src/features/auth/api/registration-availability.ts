type RegistrationOptionsState = {
  isFetching: boolean
  isError: boolean
  data?: { registration_enabled: boolean }
}

// A stale cached result or failed options check cannot prove registration is closed.
export function registrationAvailability(
  state: RegistrationOptionsState,
): 'pending' | 'error' | 'open' | 'closed' {
  if (state.isFetching) return 'pending'
  if (state.isError) return 'error'
  if (!state.data) return 'pending'
  return state.data.registration_enabled === true ? 'open' : 'closed'
}
