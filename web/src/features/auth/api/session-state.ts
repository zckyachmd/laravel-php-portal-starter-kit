import { validUserId } from '../../../lib/user-id.ts'
import { announcementManagementRouteKind } from '../../announcements/announcement-management-path.ts'
import {
  advertisedExportFormats,
  type ExportFormat,
} from '../../../services/api/export-file.ts'
import {
  filterText,
  pageFilterSchema,
} from '../../../lib/page-filter-schema.ts'
import { validAvatarRevision } from '../../account/components/avatar-state.ts'
import { isWorkspacePath } from '../../team-workspace/workspace-state.ts'
import { isTeamDetailPath } from '../../access-management/route-state.ts'
import { ApiResponseError } from '../../../services/api/client.ts'

import { AuthState } from '../../../services/api/generated/authState.ts'
import type { AuthSession } from '../../../services/api/generated/authSession.ts'

export const sessionStates = Object.values(AuthState)
export type SessionState = AuthState
export type Session = AuthSession & {
  export_formats?: ExportFormat[]
  chat_access?: { application: boolean; teams: string[]; settings: boolean }
}

export const sessionKey = ['auth', 'session'] as const
export function authBoundaryIdentity(session: Session | undefined) {
  return session
    ? session.state +
        ':' +
        (session.user?.id ?? '') +
        ':' +
        (session.user?.access_revision ?? '') +
        ':' +
        [...session.capabilities].sort().join(',')
    : ''
}

export function canUseBackgroundSessionCheck(session: Session | undefined) {
  return (
    session?.user?.email_verified === true &&
    (session.state === 'authenticated' ||
      session.state === 'team_workspace' ||
      session.state === 'access_required')
  )
}

export function shouldCheckRestrictedAccess(
  session: Session | undefined,
  visible: boolean,
  focused: boolean,
  online: boolean,
) {
  return (
    session?.state === 'access_required' &&
    canUseBackgroundSessionCheck(session) &&
    visible &&
    focused &&
    online
  )
}

export type AccessRevisionRequirement = { accountId: string; version: number }

export function accessRevisionPending(
  session: Session | undefined,
  requirement: AccessRevisionRequirement | null,
) {
  return (
    !!requirement &&
    !!session?.user &&
    (session.state === 'authenticated' || session.state === 'team_workspace') &&
    session.user.id === requirement.accountId &&
    session.user.access_revision < requirement.version
  )
}

export const sessionRoutes = {
  guest: '/login',
  two_factor_challenge: '/two-factor-challenge',
  verification_required: '/verify-email',
  password_change_required: '/required-password',
  mfa_enrollment_required: '/mfa-enrollment',
  passkey_challenge_required: '/passkey-challenge',
  mfa_recovery_required: '/mfa-recovery',
  access_required: '/access-required',
  team_workspace: '/workspace',
  authenticated: '/dashboard',
} as const satisfies Record<SessionState, string>

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function decodeSession(value: unknown): Session {
  if (
    !isRecord(value) ||
    typeof value.state !== 'string' ||
    !sessionStates.includes(value.state as SessionState) ||
    typeof value.mfa_required !== 'boolean' ||
    !Array.isArray(value.capabilities) ||
    !value.capabilities.every((item) => typeof item === 'string')
  ) {
    throw new ApiResponseError('Invalid session response')
  }
  const state = value.state as SessionState
  const capabilities = value.capabilities as string[]
  const reason = value.password_change_reason
  const anonymous = state === 'guest' || state === 'two_factor_challenge'
  if (
    (anonymous && value.user !== null) ||
    (!anonymous &&
      (!isRecord(value.user) ||
        !validUserId(value.user.id) ||
        typeof value.user.name !== 'string' ||
        typeof value.user.username !== 'string' ||
        !validUsername(value.user.username) ||
        typeof value.user.email !== 'string' ||
        typeof value.user.email_verified !== 'boolean' ||
        typeof value.user.access_revision !== 'number' ||
        !Number.isSafeInteger(value.user.access_revision) ||
        value.user.access_revision < 1 ||
        (value.user.avatar_revision !== null &&
          (!validAvatarRevision(value.user.avatar_revision) ||
            (state !== 'authenticated' && state !== 'team_workspace'))))) ||
    (state === 'password_change_required' &&
      ((reason !== 'first_login' && reason !== 'expired') ||
        !(value.user as NonNullable<Session['user']>).email_verified)) ||
    (state !== 'password_change_required' && reason !== undefined) ||
    (value.default_access_pending !== undefined &&
      (value.default_access_pending !== true ||
        state !== 'access_required' ||
        !(value.user as NonNullable<Session['user']>).email_verified)) ||
    (state !== 'authenticated' && capabilities.length !== 0) ||
    (state === 'team_workspace' &&
      !(value.user as NonNullable<Session['user']>).email_verified) ||
    (state === 'authenticated' &&
      (!capabilities.includes('admin.console.enter') ||
        !(value.user as NonNullable<Session['user']>).email_verified))
  ) {
    throw new ApiResponseError('Invalid session boundary')
  }
  const chat = value.chat_access
  if (
    chat !== undefined &&
    (!isRecord(chat) ||
      !['authenticated', 'team_workspace'].includes(state) ||
      typeof chat.application !== 'boolean' ||
      typeof chat.settings !== 'boolean' ||
      !Array.isArray(chat.teams) ||
      !chat.teams.every(
        (id) =>
          typeof id === 'string' &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            id,
          ),
      ) ||
      new Set(chat.teams).size !== chat.teams.length ||
      (state === 'team_workspace' && (chat.application || chat.settings)))
  )
    throw new ApiResponseError('Invalid chat access response')
  return {
    ...(chat !== undefined
      ? { chat_access: chat as Session['chat_access'] }
      : {}),
    state,
    user: value.user as Session['user'],
    capabilities,
    ...((state === 'authenticated' || state === 'team_workspace') &&
    value.export_formats !== undefined
      ? { export_formats: [...advertisedExportFormats(value.export_formats)] }
      : {}),
    mfa_required: value.mfa_required,
    ...(value.default_access_pending === true
      ? { default_access_pending: true as const }
      : {}),
    ...(reason === 'first_login' || reason === 'expired'
      ? { password_change_reason: reason }
      : {}),
  }
}

export { readXsrfToken } from '../../../services/api/session-mutation.ts'

export function safeQrSource(svg: string): string {
  // This is an image resource, never parsed into the document's markup.
  if (!svg.trim().startsWith('<svg') && !svg.trim().startsWith('<?xml')) {
    throw new ApiResponseError('Invalid QR response')
  }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

/** Preserve only exact, non-sensitive cache keys when the identity boundary changes. */
export function isPrivateQueryKey(key: readonly unknown[]) {
  return (
    !(key.length === 1 && key[0] === 'health') &&
    !(key.length === 2 && key[0] === 'auth' && key[1] === 'session') &&
    !(key.length === 2 && key[0] === 'application' && key[1] === 'presentation')
  )
}

const guestPaths = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
]
const selfAccountPaths = [
  '/account/profile',
  '/account/profile/edit',
  '/account/preferences',
  '/account/security',
  '/account/security/totp',
  '/account/security/passkeys/add',
]
export function isSelfAccountPath(path: string) {
  return selfAccountPaths.includes(normalizePath(path))
}
const authenticatedPaths = [
  '/dashboard',
  '/announcements',
  '/announcements/manage',
  '/chat',
  '/settings/modules/chat',
  '/modules',
  '/logs',
  '/analytics',
  '/email-delivery',
  '/roles',
  '/teams',
  '/users',
  '/settings/application',
  '/settings/modules/announcements',
  '/settings/operations',
  '/settings/authentication',
  '/settings/access-registration',
  '/account/profile',
  '/account/profile/edit',
  '/account/preferences',
  '/account/security',
  '/account/security/totp',
  '/account/security/passkeys/add',
  '/guide',
]

function normalizePath(path: string) {
  return path === '/' ? path : path.replace(/\/+$/, '')
}

/** The auth boundary must never redirect a sibling route during lazy navigation. */
export function ownsAuthFlowPath(path: string) {
  const normalized = normalizePath(path)
  return (
    normalized === '/' ||
    normalized === '/help' ||
    normalized === '/invitation' ||
    normalized === '/access-request' ||
    guestPaths.includes(normalized) ||
    authenticatedPaths.includes(normalized) ||
    (!!announcementManagementRouteKind(normalized) &&
      normalized.startsWith('/announcements/')) ||
    isTeamDetailPath(normalized) ||
    isWorkspacePath(normalized) ||
    Object.values(sessionRoutes).some((route) => route === normalized)
  )
}

export function permitsSessionPath(state: SessionState, path: string) {
  const normalized = normalizePath(path)
  // Invitation entry is a public prepare-only surface; its review/decision
  // require the authoritative normal identity gates on the server.
  if (normalized === '/invitation') return true
  if (normalized === '/help')
    return state !== 'authenticated' && state !== 'team_workspace'
  if (state === 'guest') return guestPaths.includes(normalized)
  if (state === 'authenticated')
    return (
      authenticatedPaths.includes(normalized) ||
      (!!announcementManagementRouteKind(normalized) &&
        normalized.startsWith('/announcements/')) ||
      isTeamDetailPath(normalized) ||
      isWorkspacePath(normalized)
    )
  if (state === 'team_workspace')
    return (
      isWorkspacePath(normalized) ||
      isSelfAccountPath(normalized) ||
      normalized === '/guide'
    )
  return sessionRoutes[state] === normalized
}

/**
 * Reserve the destination footprint while the confirmed authority changes.
 * This is presentation only; navigation still uses the authoritative route rules.
 */
export function authPendingPath(
  state: SessionState | undefined,
  pathname: string,
  invitationContinuation = false,
): string {
  if (!state) return pathname
  const normalized = normalizePath(pathname)
  if (
    (state === 'authenticated' || state === 'team_workspace') &&
    normalized === '/help'
  )
    return '/guide'
  if (
    invitationContinuation &&
    (state === 'authenticated' ||
      state === 'team_workspace' ||
      state === 'access_required')
  )
    return '/invitation'
  return permitsSessionPath(state, normalized) ? pathname : sessionRoutes[state]
}

/** The requested URL can advance while the previous lazy route's Outlet is still mounted. */
export function blocksStaleAuthOutlet(
  state: SessionState,
  requested: string,
  committed: string,
): boolean {
  return (
    normalizePath(requested) !== normalizePath(committed) &&
    permitsSessionPath(state, requested) &&
    !permitsSessionPath(state, committed)
  )
}

export const publicHelpTopics = [
  'install',
  'signin',
  'recovery',
  'email',
  'access',
  'support',
] as const
export const helpTopics = [
  ...publicHelpTopics,
  'profile',
  'preferences',
  'security',
  'navigation',
  'keyboard-shortcuts',
  'notifications',
  'workspace',
  'users',
  'teams',
  'roles',
  'modules',
  'announcements',
  'chat',
  'logs',
  'analytics',
  'email-delivery',
  'application-settings',
  'authentication-settings',
  'access-settings',
  'operations-settings',
] as const
export type HelpTopic = (typeof helpTopics)[number]

export const helpPageFilters = pageFilterSchema({ q: filterText(120) })

export function validateHelpSearch(search: Record<string, unknown>): {
  topic?: HelpTopic
  q?: string
} {
  const { q } = helpPageFilters.validate(search)
  return {
    ...(q ? { q } : {}),
    topic:
      typeof search.topic === 'string' &&
      helpTopics.includes(search.topic as HelpTopic)
        ? (search.topic as HelpTopic)
        : undefined,
  }
}

export function validatePublicHelpSearch(search: Record<string, unknown>): {
  topic?: HelpTopic
  q?: string
} {
  const { topic, ...validated } = validateHelpSearch(search)
  return {
    ...validated,
    topic: publicHelpTopics.some((value) => value === topic)
      ? topic
      : undefined,
  }
}

export function validateResetSearch(search: Record<string, unknown>) {
  const email =
    typeof search.email === 'string' && search.email.length <= 254
      ? search.email
      : undefined
  const token =
    typeof search.token === 'string' && search.token.length <= 512
      ? search.token
      : undefined
  return { email, token }
}

export function validNewPassword(value: string) {
  return (
    Array.from(value).length >= 8 &&
    new TextEncoder().encode(value).length <= 72
  )
}

/** Canonical username syntax also enforced on the server; availability is server-owned. */
export function validUsername(value: string) {
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value.toLowerCase())
}
