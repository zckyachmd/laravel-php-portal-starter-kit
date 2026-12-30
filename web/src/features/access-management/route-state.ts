import { validateRequestPageSearch } from './team-offer-filter-state.ts'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function validTeamId(id: unknown): id is string {
  return typeof id === 'string' && uuid.test(id)
}
const maxSignedBigInt = '9223372036854775807'
export function validUserId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    /^[1-9]\d{0,18}$/.test(id) &&
    (id.length < maxSignedBigInt.length || id <= maxSignedBigInt)
  )
}
export type UsersTab = 'users' | 'invitations' | 'requests'
export const invitationOptionalColumns = [
  'role',
  'delivery',
  'state',
  'expires',
] as const
export type UserInvitationTableSettings = {
  inviteTeam?: string
  inviteColumns?: string[]
  inviteQ?: string
  inviteStatus?:
    | 'all'
    | 'pending'
    | 'accepted'
    | 'declined'
    | 'revoked'
    | 'expired'
    | 'invalidated'
    | 'superseded'
  inviteSort?: 'recipient' | 'expires'
  inviteDirection?: 'asc' | 'desc'
  invitePage?: number
}
export type UserDirectoryTableSettings = {
  userQ?: string
  userStatus?: 'all' | 'active' | 'inactive'
  userRole?: string
  userSort?: 'name' | 'created_at'
  userDirection?: 'asc' | 'desc'
  userPage?: number
  userSize?: number
  userColumns?: string[]
}
export function safeInvitationColumns(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return invitationOptionalColumns.filter((column) => value.includes(column))
}
export function safeUserColumns(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return ['roles', 'teams', 'created_at', 'status'].filter(
    (column) =>
      value.includes(column) ||
      (column === 'created_at' && value.includes('last_sign_in')),
  )
}
function exactNumericId(value: unknown): string | undefined {
  const id =
    typeof value === 'number' && Number.isSafeInteger(value)
      ? String(value)
      : value
  return validUserId(id) ? id : undefined
}
function boundedSearch(value: unknown): string | undefined {
  const text =
    typeof value === 'number' && Number.isSafeInteger(value)
      ? String(value)
      : value
  return typeof text === 'string' &&
    text.length <= 100 &&
    text.length > 0 &&
    !/[\u0000-\u001f\u007f]/u.test(text)
    ? text
    : undefined
}
function positivePage(value: unknown): number | undefined {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 2 &&
    value <= 100000
    ? value
    : undefined
}
export function validateUsersSearch(input: Record<string, unknown>): {
  user?: string
  tab?: UsersTab
} & UserInvitationTableSettings &
  UserDirectoryTableSettings &
  ReturnType<typeof validateRequestPageSearch> {
  const user = exactNumericId(input.user)
  const tab =
    input.tab === 'users' ||
    input.tab === 'invitations' ||
    input.tab === 'requests'
      ? input.tab
      : undefined
  const inviteColumns = safeInvitationColumns(input.inviteColumns)
  const userColumns = safeUserColumns(input.userColumns)
  // Legacy UI links follow the replacement column; the API still accepts the
  // original last_sign_in sort with its original meaning.
  const userSort =
    input.userSort === 'last_sign_in' ? 'created_at' : input.userSort
  const inviteQ = boundedSearch(input.inviteQ)
  const userQ = boundedSearch(input.userQ)
  const userRole = exactNumericId(input.userRole)
  const invitePage = positivePage(input.invitePage)
  const userPage = positivePage(input.userPage)
  const settings: UserInvitationTableSettings & UserDirectoryTableSettings = {
    ...(validTeamId(input.inviteTeam) ? { inviteTeam: input.inviteTeam } : {}),
    ...(inviteColumns.length ? { inviteColumns } : {}),
    ...(inviteQ !== undefined ? { inviteQ } : {}),
    ...([
      'pending',
      'accepted',
      'declined',
      'revoked',
      'expired',
      'invalidated',
      'superseded',
    ].some((value) => input.inviteStatus === value)
      ? {
          inviteStatus:
            input.inviteStatus as UserInvitationTableSettings['inviteStatus'],
        }
      : {}),
    ...(input.inviteSort === 'recipient' ||
    (input.inviteSort === 'expires' && !inviteColumns.includes('expires'))
      ? { inviteSort: input.inviteSort }
      : {}),
    ...(input.inviteDirection === 'asc' || input.inviteDirection === 'desc'
      ? { inviteDirection: input.inviteDirection }
      : {}),
    ...(invitePage ? { invitePage } : {}),
    ...(userColumns.length ? { userColumns } : {}),
    ...(userQ !== undefined ? { userQ } : {}),
    ...(input.userStatus === 'active' || input.userStatus === 'inactive'
      ? { userStatus: input.userStatus }
      : {}),
    ...(userRole ? { userRole } : {}),
    ...(userSort === 'name' ||
    (userSort === 'created_at' && !userColumns.includes('created_at'))
      ? { userSort }
      : {}),
    ...(input.userDirection === 'asc' || input.userDirection === 'desc'
      ? { userDirection: input.userDirection }
      : {}),
    ...(userPage ? { userPage } : {}),
    ...(typeof input.userSize === 'number' &&
    [5, 10, 20, 25, 50, 100].includes(input.userSize) &&
    input.userSize !== 20
      ? { userSize: input.userSize }
      : {}),
  }
  // Deep links keep their table filters, but an account inspector belongs to Directory.
  return user
    ? {
        user,
        ...(tab === 'users' ? { tab } : {}),
        ...settings,
        ...validateRequestPageSearch(input),
      }
    : {
        ...(tab ? { tab } : {}),
        ...settings,
        ...validateRequestPageSearch(input),
      }
}
export function isTeamDetailPath(path: string) {
  return /^\/teams\/[^/]+$/.test(path)
}

export type RolesTab = 'application' | 'team'
export type RolesSearch = {
  tab?: RolesTab
  team?: string
  editor?: 'create' | 'edit' | 'duplicate'
  role?: string
  search?: string
  status?: 'all' | 'active' | 'archived'
  sort?: 'name' | 'assigned_users'
  direction?: 'asc' | 'desc'
  page?: number
}
export function validateRolesSearch(
  input: Record<string, unknown>,
): RolesSearch {
  const tab =
    input.tab === 'team' || input.tab === 'application' ? input.tab : undefined
  const filters: RolesSearch = {}
  if (
    typeof input.search === 'string' &&
    input.search.length <= (tab === 'team' ? 100 : 120) &&
    input.search !== ''
  )
    filters.search = input.search
  if (
    input.status === 'all' ||
    input.status === 'active' ||
    input.status === 'archived'
  )
    filters.status = input.status
  if (
    input.sort === 'name' ||
    (tab !== 'team' && input.sort === 'assigned_users')
  )
    filters.sort = input.sort
  if (input.direction === 'asc' || input.direction === 'desc')
    filters.direction = input.direction
  const page =
    typeof input.page === 'string' && /^\d{1,7}$/.test(input.page)
      ? Number(input.page)
      : input.page
  if (
    typeof page === 'number' &&
    Number.isSafeInteger(page) &&
    page >= 1 &&
    page <= (tab === 'team' ? 10000 : 1000000)
  )
    filters.page = page
  if (tab === 'team') {
    const team = validTeamId(input.team) ? input.team : undefined
    const base: RolesSearch = { ...filters, tab, ...(team ? { team } : {}) }
    if (input.editor === 'create') return { ...base, editor: 'create' }
    if (
      team &&
      validTeamId(input.role) &&
      (input.editor === 'edit' || input.editor === 'duplicate')
    )
      return { ...base, editor: input.editor, role: input.role }
    return base
  }
  const base: RolesSearch = { ...filters, ...(tab ? { tab } : {}) }
  if (input.editor === 'create') return { ...base, editor: 'create' }
  const id =
    typeof input.role === 'number' && Number.isSafeInteger(input.role)
      ? String(input.role)
      : input.role
  if (
    (input.editor === 'edit' || input.editor === 'duplicate') &&
    validUserId(id)
  )
    return { ...base, editor: input.editor, role: id }
  return base
}

export const canViewTeamRoles = (capabilities: readonly string[]) =>
  capabilities.includes('admin.console.enter') &&
  capabilities.includes('teams.view') &&
  capabilities.includes('teams.roles.manage')
