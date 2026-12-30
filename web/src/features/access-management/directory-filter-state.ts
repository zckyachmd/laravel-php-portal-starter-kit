import { validTeamId } from './route-state.ts'
import {
  filterChoice,
  filterText,
  pageFilterSchema,
} from '../../lib/page-filter-schema.ts'

function oneOf<const T extends string>(
  value: unknown,
  values: readonly T[],
): T | undefined {
  return typeof value === 'string' && values.includes(value as T)
    ? (value as T)
    : undefined
}
function text(value: unknown, limit: number) {
  const candidate =
    typeof value === 'number' && Number.isSafeInteger(value)
      ? String(value)
      : value
  return typeof candidate === 'string' &&
    candidate.length > 0 &&
    candidate.length <= limit
    ? candidate
    : undefined
}
function page(value: unknown) {
  const n =
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 1 && n <= 10000
    ? n
    : undefined
}
export const moduleDirectoryFilters = pageFilterSchema({
  search: filterText(120),
  availability: filterChoice('all', ['all', 'available', 'unavailable']),
  scope: filterChoice('all', ['all', 'global', 'team_shared', 'own']),
  sort: filterChoice('name-asc', ['name-asc', 'name-desc']),
})
export const validateModuleDirectorySearch = moduleDirectoryFilters.validate
export type ModuleDirectorySearch = ReturnType<
  typeof validateModuleDirectorySearch
>
export function validateTeamDirectorySearch(input: Record<string, unknown>) {
  return {
    search: text(input.search, 100),
    status: oneOf(input.status, ['active', 'archived']),
    sort: oneOf(input.sort, ['name', 'members', 'effective_admins', 'created']),
    direction: oneOf(input.direction, ['asc', 'desc']),
    page: page(input.page),
  }
}
export type TeamDirectorySearch = ReturnType<typeof validateTeamDirectorySearch>
export function validateTeamMemberSearch(input: Record<string, unknown>) {
  return {
    memberSearch: text(input.memberSearch, 100),
    memberStatus: oneOf(input.memberStatus, ['active', 'inactive']),
    memberRole: validTeamId(input.memberRole) ? input.memberRole : undefined,
    memberPage: page(input.memberPage),
  }
}
export type TeamMemberSearch = ReturnType<typeof validateTeamMemberSearch>
export function encodeTeamDirectoryContext(input: TeamDirectorySearch) {
  return {
    teamsSearch: input.search,
    teamsStatus: input.status,
    teamsSort: input.sort,
    teamsDirection: input.direction,
    teamsPage: input.page,
  }
}
export function decodeTeamDirectoryContext(input: Record<string, unknown>) {
  return validateTeamDirectorySearch({
    search: input.teamsSearch,
    status: input.teamsStatus,
    sort: input.teamsSort,
    direction: input.teamsDirection,
    page: input.teamsPage,
  })
}
export function validateTeamDirectoryContext(input: Record<string, unknown>) {
  return encodeTeamDirectoryContext(decodeTeamDirectoryContext(input))
}
