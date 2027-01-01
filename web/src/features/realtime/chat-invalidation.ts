/** In-process neutral signal from the current private portal subscription.
 *  No identity, scope, message data or persisted replay state is stored here.
 */
type ChatInvalidationReason = 'general' | 'read'
const listeners = new Set<(reason: ChatInvalidationReason) => void>()

export function subscribeChatInvalidation(
  listener: (reason: ChatInvalidationReason) => void,
) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function emitChatInvalidation(
  reason: ChatInvalidationReason = 'general',
) {
  for (const listener of [...listeners]) listener(reason)
}
