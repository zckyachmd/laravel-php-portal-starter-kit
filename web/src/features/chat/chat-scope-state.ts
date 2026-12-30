import { validTeamId } from '../access-management/route-state.ts'

export function validateChatSearch(search: Record<string, unknown>): {
  team?: string
} {
  return { team: validTeamId(search.team) ? search.team : undefined }
}

/** Explicit scopes never fall back to another team, including after revocation. */
export function selectedChatTeam<T extends { id: string }>(
  authorized: readonly T[],
  requested: string | undefined,
) {
  return requested
    ? authorized.find((team) => team.id === requested)
    : authorized.length === 1
      ? authorized[0]
      : undefined
}
