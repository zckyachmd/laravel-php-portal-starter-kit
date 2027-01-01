type Intent = { accountId: string; targetId: string; serial: number }
/** Only an explicit selector action creates an intent; destination must confirm exact current authority. */
export function createContextSwitchTracker() {
  let serial = 0
  let current: Intent | null = null
  return {
    begin(accountId: string, targetId: string) {
      current = { accountId, targetId, serial: ++serial }
      return current
    },
    cancel(intent: Intent) {
      if (current?.serial === intent.serial) current = null
    },
    reject(accountId: string, targetId: string) {
      if (current?.accountId === accountId && current.targetId === targetId)
        current = null
    },
    observe(accountId: string | null) {
      if (current && current.accountId !== accountId) current = null
    },
    clear() {
      current = null
    },
    pending(accountId: string, targetId: string) {
      return current?.accountId === accountId && current.targetId === targetId
    },
    consume(accountId: string, targetId: string) {
      if (current?.accountId !== accountId || current.targetId !== targetId)
        return false
      current = null
      return true
    },
  }
}
export const contextSwitchTracker = createContextSwitchTracker()
export async function requestContextSwitch(
  accountId: string,
  targetId: string,
  expectedPath: string,
  navigate: () => Promise<unknown>,
  currentPath: () => string,
) {
  const intent = contextSwitchTracker.begin(accountId, targetId)
  try {
    await navigate()
    if (currentPath() !== expectedPath) contextSwitchTracker.cancel(intent)
  } catch {
    // The router owns its existing failure/blocked navigation UI.
    contextSwitchTracker.cancel(intent)
  }
}
