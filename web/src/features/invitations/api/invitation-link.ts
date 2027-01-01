export type InvitationFragment =
  { kind: 'code'; code: string } | { kind: 'invalid' }

const invitationCodePattern = /^[A-Za-z0-9_-]{43}$/

export function validInvitationCode(code: string): boolean {
  return invitationCodePattern.test(code)
}

/** Exact email-link transport only. Query-string codes are never submitted. */
export function readInvitationLink(
  href: string,
  base: string,
): { capture: InvitationFragment; cleanPath: string } | undefined {
  const location = new URL(href)
  const expected = base.replace(/\/+$/, '') + '/invitation'
  if (location.pathname.replace(/\/+$/, '') !== expected) return undefined
  if (!location.hash && !location.search) return undefined
  // A continuation marker is non-secret and is validated by the auth router.
  if (!location.hash && location.search === '?invitation=continue')
    return undefined
  const match = /^#code=([A-Za-z0-9_-]{43})$/.exec(location.hash)
  return {
    capture:
      match && !location.search
        ? { kind: 'code', code: match[1]! }
        : { kind: 'invalid' },
    cleanPath: location.pathname,
  }
}

let captured: InvitationFragment | undefined
let initialized = false
export const invitationLinkEvent = 'portal:invitation-link'

/** Run before router creation so the opaque fragment never enters router state.
 * The only copy is a one-shot, module-local memory value. */
export function initializeInvitationLinkCapture(base: string) {
  if (typeof window === 'undefined' || initialized) return
  initialized = true
  function capture() {
    const link = readInvitationLink(window.location.href, base)
    if (!link) return
    try {
      window.history.replaceState(window.history.state, '', link.cleanPath)
    } catch {
      // A failed history replacement must not submit or retain the fragment.
      window.location.replace(link.cleanPath)
      return
    }
    captured = link.capture
    window.dispatchEvent(new Event(invitationLinkEvent))
  }
  capture()
  window.addEventListener('hashchange', capture)
}

export function takeInvitationFragment(): InvitationFragment | undefined {
  const next = captured
  captured = undefined
  return next
}

/** Non-secret fixed continuation, accepted only by ordinary authentication gates. */
export function validateInvitationContinuation(
  search: Record<string, unknown>,
): { invitation?: 'continue' } {
  return search.invitation === 'continue' ? { invitation: 'continue' } : {}
}

const invitationGatePaths = new Set([
  '/login',
  '/register',
  '/two-factor-challenge',
  '/verify-email',
  '/required-password',
  '/mfa-enrollment',
  '/passkey-challenge',
  '/mfa-recovery',
])

export function hasInvitationContinuation(
  pathname: string,
  search: Record<string, unknown>,
): boolean {
  return (
    invitationGatePaths.has(pathname.replace(/\/+$/, '')) &&
    search.invitation === 'continue'
  )
}

/** A signed-in account opens invitations only from explicit in-memory links
 * or the fixed continuation marker. The server still validates the claim. */
export function shouldRedirectBareInvitation(
  state: string,
  fragmentRead: boolean,
  hasIntent: boolean,
): boolean {
  return (
    fragmentRead &&
    !hasIntent &&
    (state === 'authenticated' || state === 'team_workspace')
  )
}
