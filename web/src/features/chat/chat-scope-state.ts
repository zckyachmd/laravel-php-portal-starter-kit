import { validTeamId } from '../access-management/route-state.ts'

export type ChatFocusKind = 'channel' | 'private_group'
function focusKind(value: unknown): ChatFocusKind | undefined {
  return value === 'channel' || value === 'private_group' ? value : undefined
}

export function validateChatSearch(search: Record<string, unknown>): {
  team?: string
  conversation?: string
  kind?: ChatFocusKind
} {
  return {
    team: validTeamId(search.team) ? search.team : undefined,
    ...(validTeamId(search.conversation)
      ? {
          conversation: search.conversation,
          ...(focusKind(search.kind) ? { kind: focusKind(search.kind) } : {}),
        }
      : {}),
  }
}
export function validateWorkspaceChatSearch(search: Record<string, unknown>): {
  conversation?: string
  kind?: ChatFocusKind
} {
  return validTeamId(search.conversation)
    ? {
        conversation: search.conversation,
        ...(focusKind(search.kind) ? { kind: focusKind(search.kind) } : {}),
      }
    : {}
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
