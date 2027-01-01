import { ApiHttpError } from '../../services/api/client.ts'

export const CHAT_POLL_INTERVAL_MS = 15000

/** Only the immediately preceding successful read in the same polling lifecycle
 *  can cover one short rate-limit response. A new scope/refresh/reconnect or a
 *  second failure cannot retain content; all definitive authorization errors
 *  still fail closed. */
export function chatPollFailure(error: unknown, lastReadSucceeded: boolean) {
  const limited = error instanceof ApiHttpError && error.status === 429
  const delay = limited
    ? Math.max(
        CHAT_POLL_INTERVAL_MS,
        Math.min(300000, (error.retryAfterSeconds ?? 0) * 1000),
      )
    : CHAT_POLL_INTERVAL_MS
  return {
    delay,
    retain: limited && lastReadSucceeded && delay === CHAT_POLL_INTERVAL_MS,
  }
}

/** A single replaceable read timer and a one-use freshness allowance, scoped to
 *  one effect lifecycle. A pause/reconnect discards both. */
export function createChatPollCycle() {
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastReadSucceeded = false
  return {
    schedule(read: () => void, delay = CHAT_POLL_INTERVAL_MS) {
      clearTimeout(timer)
      timer = setTimeout(read, delay)
    },
    verified() {
      lastReadSucceeded = true
    },
    failed(error: unknown) {
      const failure = chatPollFailure(error, lastReadSucceeded)
      lastReadSucceeded = false
      return failure
    },
    clear() {
      clearTimeout(timer)
      lastReadSucceeded = false
    },
  }
}
