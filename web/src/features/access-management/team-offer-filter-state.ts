import type { UserInvitationTableSettings } from './route-state.ts'

export type InvitationListSettings = Pick<
  UserInvitationTableSettings,
  'inviteQ' | 'inviteStatus' | 'inviteSort' | 'inviteDirection' | 'invitePage'
>
function pick<const T extends string>(
  v: unknown,
  choices: readonly T[],
): T | undefined {
  return typeof v === 'string' && choices.includes(v as T)
    ? (v as T)
    : undefined
}
function text(v: unknown) {
  const value = typeof v === 'number' && Number.isSafeInteger(v) ? String(v) : v
  return typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 100 &&
    Array.from(value).every((char) => char >= ' ' && char !== '\u007f')
    ? value
    : undefined
}
function page(v: unknown) {
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 1 && n <= 10000
    ? n
    : undefined
}
export function validateRequestPageSearch(input: Record<string, unknown>) {
  const requestPage = page(input.requestPage)
  return requestPage === undefined ? {} : { requestPage }
}
export function validateTeamOfferSearch(input: Record<string, unknown>) {
  return {
    inviteMode: pick(input.inviteMode, ['join']),
    teamInviteQ: text(input.teamInviteQ),
    teamInviteStatus: pick(input.teamInviteStatus, [
      'pending',
      'accepted',
      'declined',
      'revoked',
      'expired',
      'invalidated',
      'superseded',
    ]),
    teamInviteSort: pick(input.teamInviteSort, ['recipient', 'expires']),
    teamInviteDirection: pick(input.teamInviteDirection, ['asc', 'desc']),
    teamInvitePage: page(input.teamInvitePage),
    joinQ: text(input.joinQ),
    joinStatus: pick(input.joinStatus, [
      'active',
      'exhausted',
      'expired',
      'revoked',
      'invalidated',
    ]),
    joinSort: pick(input.joinSort, ['name', 'expires']),
    joinDirection: pick(input.joinDirection, ['asc', 'desc']),
    joinPage: page(input.joinPage),
    ...validateRequestPageSearch(input),
  }
}
export function teamInvitationListSettings(
  input: Record<string, unknown>,
): InvitationListSettings {
  const valid = validateTeamOfferSearch(input)
  return {
    inviteQ: valid.teamInviteQ,
    inviteStatus: valid.teamInviteStatus,
    inviteSort: valid.teamInviteSort,
    inviteDirection: valid.teamInviteDirection,
    invitePage: valid.teamInvitePage,
  }
}
export function teamInvitationListPatch(patch: InvitationListSettings) {
  const result: Record<string, unknown> = {}
  if ('inviteQ' in patch) result.teamInviteQ = patch.inviteQ
  if ('inviteStatus' in patch) result.teamInviteStatus = patch.inviteStatus
  if ('inviteSort' in patch) result.teamInviteSort = patch.inviteSort
  if ('inviteDirection' in patch)
    result.teamInviteDirection = patch.inviteDirection
  if ('invitePage' in patch) result.teamInvitePage = patch.invitePage
  return result
}
