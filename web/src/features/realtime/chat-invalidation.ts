/** In-process neutral signal from the current private portal subscription.
 *  No identity, scope, message data or persisted replay state is stored here.
 */
const listeners = new Set<() => void>()

export function subscribeChatInvalidation(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function emitChatInvalidation() {
  for (const listener of [...listeners]) listener()
}
