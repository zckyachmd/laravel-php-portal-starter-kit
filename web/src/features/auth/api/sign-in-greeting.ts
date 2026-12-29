import type { Session } from './session-state.ts'

type Ticket = { accountId: string | null }
const completed = (session: Session) =>
  session.state === 'authenticated' || session.state === 'team_workspace'
const eligible = (session: Session) =>
  session.state !== 'guest' && session.state !== 'access_required'

/** A process-local, one-shot indication of a successful explicit credential action.
 * Never serialize it, derive it from a restored session, or store credential data.
 */
export function createSignInGreetingTracker() {
  let ticket: Ticket | null = null
  const listeners = new Set<() => void>()
  function change(next: Ticket | null) {
    if (
      ticket?.accountId === next?.accountId &&
      Boolean(ticket) === Boolean(next)
    )
      return
    ticket = next
    listeners.forEach((listener) => listener())
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    snapshot: () => ticket,
    clear: () => change(null),
    begin(session: Session) {
      if (!eligible(session)) return change(null)
      if (session.user?.id) return change({ accountId: session.user.id })
      if (session.state === 'two_factor_challenge')
        return change({ accountId: null })
      change(null)
    },
    completeChallenge(session: Session) {
      // Anonymous TOTP challenge is bound only by this explicit successful action.
      if (!ticket) return
      if (!eligible(session) || !session.user?.id) return change(null)
      if (ticket.accountId !== null && ticket.accountId !== session.user.id)
        return change(null)
      change({ accountId: session.user.id })
    },
    observe(session: Session) {
      if (!ticket) return
      if (
        !eligible(session) ||
        (ticket.accountId !== null &&
          session.user &&
          ticket.accountId !== session.user.id)
      )
        change(null)
    },
    consume(session: Session) {
      if (
        !ticket?.accountId ||
        !completed(session) ||
        session.user?.id !== ticket.accountId
      )
        return false
      change(null)
      return true
    },
  }
}
export const signInGreetingTracker = createSignInGreetingTracker()
