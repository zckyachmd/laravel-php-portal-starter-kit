import type { PolicyRealtimeStatus } from '../../realtime/policy-realtime-status.ts'

export type ConnectionNotice =
  'interrupted' | 'restored' | 'live-delayed' | 'live-restored'

type Observation = {
  browserOnline: boolean
  api: 'checking' | 'available' | 'unavailable'
  realtime: PolicyRealtimeStatus
  blocked: boolean
}

type FeedbackState = {
  confirmed: boolean
  interrupted: boolean
  liveDelayed: boolean
}

export const initialConnectionFeedback: FeedbackState = {
  confirmed: false,
  interrupted: false,
  liveDelayed: false,
}

/** Reachability and private subscription are independent. Startup/connecting
 * are not an outage, and only an actual admitted outage can recover. */
export function observeConnectionFeedback(
  previous: FeedbackState,
  input: Observation,
): {
  state: FeedbackState
  notice?: ConnectionNotice
} {
  const unavailable =
    input.blocked || !input.browserOnline || input.api === 'unavailable'
  if (unavailable) {
    return {
      state: {
        ...previous,
        interrupted: previous.confirmed || previous.interrupted,
        liveDelayed: false,
      },
      notice:
        previous.confirmed && !previous.interrupted ? 'interrupted' : undefined,
    }
  }
  if (input.api !== 'available') return { state: previous }
  if (previous.interrupted) {
    return {
      state: { confirmed: true, interrupted: false, liveDelayed: false },
      notice: 'restored',
    }
  }
  if (
    input.realtime === 'degraded' &&
    previous.confirmed &&
    !previous.liveDelayed
  ) {
    return {
      state: { confirmed: true, interrupted: false, liveDelayed: true },
      notice: 'live-delayed',
    }
  }
  if (input.realtime === 'connected' && previous.liveDelayed) {
    return {
      state: { confirmed: true, interrupted: false, liveDelayed: false },
      notice: 'live-restored',
    }
  }
  return {
    state: {
      ...previous,
      confirmed: true,
      liveDelayed:
        input.realtime === 'not-applicable' ? false : previous.liveDelayed,
    },
  }
}
