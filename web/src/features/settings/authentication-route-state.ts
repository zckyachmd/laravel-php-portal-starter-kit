import { blocksAccountDraftNavigation } from '../account/components/account-draft-navigation.ts'

export const authenticationSettingsTabs = [
  'mfa',
  'registration',
  'recovery',
] as const

export type AuthenticationSettingsTab =
  (typeof authenticationSettingsTabs)[number]

export function validateAuthenticationSettingsSearch(
  search: Record<string, unknown>,
): { tab?: AuthenticationSettingsTab } {
  return {
    tab:
      typeof search.tab === 'string' &&
      authenticationSettingsTabs.includes(
        search.tab as AuthenticationSettingsTab,
      )
        ? (search.tab as AuthenticationSettingsTab)
        : undefined,
  }
}

export function availableAuthenticationSettingsTabs(
  capabilities: readonly string[],
): AuthenticationSettingsTab[] {
  const canMfa = capabilities.includes('settings.authentication.view')
  const canAccess = capabilities.includes('settings.access.view')
  return authenticationSettingsTabs.filter((tab) =>
    tab === 'mfa' ? canMfa : canAccess,
  )
}

export function resolveAuthenticationSettingsTab(
  requested: AuthenticationSettingsTab | undefined,
  capabilities: readonly string[],
): AuthenticationSettingsTab | undefined {
  const allowed = availableAuthenticationSettingsTabs(capabilities)
  return requested && allowed.includes(requested) ? requested : allowed[0]
}

function requestedTab(search: unknown): AuthenticationSettingsTab | undefined {
  return search !== null && typeof search === 'object'
    ? validateAuthenticationSettingsSearch(search as Record<string, unknown>)
        .tab
    : undefined
}

/** A dirty draft must not disappear when only the canonical tab search changes. */
export function blocksAuthenticationDraftNavigation(
  dirty: boolean,
  current: { fullPath: string; search: unknown },
  next: { fullPath: string; search: unknown },
): boolean {
  if (
    dirty &&
    current.fullPath === '/settings/authentication' &&
    next.fullPath === current.fullPath
  ) {
    return requestedTab(current.search) !== requestedTab(next.search)
  }
  return blocksAccountDraftNavigation(dirty, current.fullPath, next.fullPath)
}
