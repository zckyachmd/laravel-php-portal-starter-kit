import {
  canViewTeamRoles,
  isTeamDetailPath,
} from '../../access-management/route-state.ts'
import { availableAuthenticationSettingsTabs } from '../../settings/authentication-route-state.ts'
import { useQuery } from '@tanstack/react-query'
import {
  matchesPreparedRead,
  preparedReadFreshness,
  type PreparedRead,
} from '../../team-workspace/prepared-read.ts'
import {
  ScrollText,
  Mail,
  ChartNoAxesCombined,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react'
import {
  canonicalNavigationIconKey,
  iconChoice,
} from '../../../components/shared/navigation-icon-catalog.ts'
import { ApiResponseError, getJson } from '../../../services/api/client.ts'
import type {
  PortalNavGroup,
  PortalNavItem,
} from '../../../components/shared/portal-shell.tsx'

import type { NavigationProjection } from '@/services/api/generated/navigationProjection'
import type { ProjectedNavigationNode } from '@/services/api/generated/projectedNavigationNode'

const routes = {
  logs: {
    path: '/logs',
    capability: 'activity.view',
    en: 'Logs',
    id: 'Log',
    icon: ScrollText,
  },
  analytics: {
    path: '/analytics',
    capability: 'analytics.view',
    en: 'Analytics',
    id: 'Analitik',
    icon: ChartNoAxesCombined,
  },
  'email-delivery': {
    path: '/email-delivery',
    capability: 'mail-delivery.view',
    en: 'Email Delivery',
    id: 'Pengiriman Email',
    icon: Mail,
  },
  dashboard: {
    path: '/dashboard',
    capability: 'admin.console.enter',
    en: 'Dashboard',
    id: 'Dasbor',
    icon: iconChoice('dashboard')!.Icon,
  },
  modules: {
    path: '/modules',
    capability: 'modules.view',
    en: 'Modules',
    id: 'Modul',
    icon: iconChoice('modules')!.Icon,
  },
  teams: {
    path: '/teams',
    capability: 'teams.view',
    en: 'Teams',
    id: 'Tim',
    icon: iconChoice('teams')!.Icon,
  },
  roles: {
    path: '/roles',
    capability: 'roles.view',
    en: 'Roles',
    id: 'Peran',
    icon: iconChoice('roles')!.Icon,
  },
  users: {
    path: '/users',
    capability: 'users.view',
    en: 'Users',
    id: 'Pengguna',
    icon: iconChoice('users')!.Icon,
  },
  'settings-operations': {
    path: '/settings/operations',
    capability: 'settings.operations.view',
    en: 'Operations',
    id: 'Operasi',
    icon: SlidersHorizontal,
  },
  'settings-application': {
    path: '/settings/application',
    capability: 'settings.application.view',
    en: 'Application',
    id: 'Aplikasi',
    icon: iconChoice('cog')!.Icon,
  },
  'settings-authentication': {
    path: '/settings/authentication',
    capability: 'settings.authentication.view',
    en: 'Authentication',
    id: 'Autentikasi',
    icon: iconChoice('shield')!.Icon,
  },
  'settings-access-registration': {
    path: '/settings/access-registration',
    capability: 'settings.access.view',
    en: 'Access & registration',
    id: 'Akses & pendaftaran',
    icon: iconChoice('user-plus')!.Icon,
  },
} as const satisfies Record<
  string,
  {
    path: string
    capability: string
    en: string
    id: string
    icon: LucideIcon
  }
>

type RouteKey = keyof typeof routes
export type { ProjectedNavigationNode }
export type AuthorizedNavigation = NavigationProjection
type Translate = (en: string, id: string) => string
function invalid(): never {
  throw new ApiResponseError('Invalid authorized navigation')
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
function label(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= max &&
    Array.from(value).every((character) => {
      const code = character.charCodeAt(0)
      return code >= 32 && code !== 127
    })
  )
}
function knownRoute(value: string): value is RouteKey {
  return Object.hasOwn(routes, value)
}

// The API supplies presentation only. No response field is interpreted as a URL,
// and unknown future registered route keys never become navigable links.
export function decodeAuthorizedNavigation(
  value: unknown,
): AuthorizedNavigation {
  if (
    !record(value) ||
    typeof value.version !== 'number' ||
    !Number.isSafeInteger(value.version) ||
    value.version < 1 ||
    value.version > Number.MAX_SAFE_INTEGER - 1 ||
    !Array.isArray(value.navigation) ||
    value.navigation.length > 100
  )
    invalid()
  const parsed: ProjectedNavigationNode[] = []
  const ids = new Set<string>()
  const siblings = new Set<string>()
  const routeKeys = new Set<string>()
  for (const node of value.navigation) {
    if (
      !record(node) ||
      !label(node.id, 128) ||
      ids.has(node.id) ||
      (node.kind !== 'group' &&
        node.kind !== 'folder' &&
        node.kind !== 'link') ||
      (node.parent_id !== null && !label(node.parent_id, 128)) ||
      typeof node.position !== 'number' ||
      !Number.isSafeInteger(node.position) ||
      node.position < 0 ||
      node.position > 99 ||
      !label(node.label_en, 80) ||
      !label(node.label_id, 80) ||
      (node.icon !== null && !label(node.icon, 80)) ||
      (node.route_key !== null && !label(node.route_key, 128)) ||
      typeof node.locked !== 'boolean' ||
      (node.kind === 'link' ? node.route_key === null : node.route_key !== null)
    )
      invalid()
    const positionKey = JSON.stringify([node.parent_id, node.position])
    if (siblings.has(positionKey)) invalid()
    siblings.add(positionKey)
    if (node.route_key !== null) {
      if (routeKeys.has(node.route_key)) invalid()
      routeKeys.add(node.route_key)
    }
    ids.add(node.id)
    parsed.push({
      id: node.id,
      kind: node.kind,
      parent_id: node.parent_id,
      position: node.position,
      label_en: node.label_en,
      label_id: node.label_id,
      icon: node.icon,
      route_key: node.route_key,
      locked: node.locked,
    })
  }
  const byId = new Map(parsed.map((n) => [n.id, n]))
  for (const node of parsed) {
    const parent = node.parent_id === null ? null : byId.get(node.parent_id)
    if (node.parent_id !== null && !parent) invalid()
    if (node.kind === 'group' && parent) invalid()
    if (node.kind === 'folder' && parent && parent.kind !== 'group') invalid()
    if (node.kind === 'link' && parent && parent.kind === 'link') invalid()
  }
  return { version: value.version, navigation: parsed }
}

const byPosition = (a: ProjectedNavigationNode, b: ProjectedNavigationNode) =>
  a.position - b.position

function routePermitted(key: RouteKey, caps: ReadonlySet<string>): boolean {
  if (key === 'roles')
    return caps.has('roles.view') || canViewTeamRoles([...caps])
  if (key === 'logs') return caps.has('activity.view') || caps.has('audit.view')
  if (key === 'settings-authentication')
    return availableAuthenticationSettingsTabs([...caps]).length > 0
  return caps.has(routes[key].capability)
}

function routeItem(
  key: RouteKey,
  caps: ReadonlySet<string>,
  t: Translate,
): PortalNavItem | undefined {
  const route = routes[key]
  return routePermitted(key, caps)
    ? { id: route.path, label: t(route.en, route.id), icon: route.icon }
    : undefined
}

function defined<T>(item: T | undefined): item is T {
  return item !== undefined
}

export function projectAuthorizedNavigation(
  input: AuthorizedNavigation,
  capabilities: readonly string[],
  t: Translate,
): PortalNavGroup[] {
  const caps = new Set(capabilities)
  const canonicalAuthenticationPresent = input.navigation.some(
    (node) => node.route_key === 'settings-authentication',
  )
  const childNodes = new Map<string | null, ProjectedNavigationNode[]>()
  for (const node of input.navigation) {
    const list = childNodes.get(node.parent_id) ?? []
    list.push(node)
    childNodes.set(node.parent_id, list)
  }
  for (const list of childNodes.values()) list.sort(byPosition)
  const children = (id: string) => childNodes.get(id) ?? []
  const item = (node: ProjectedNavigationNode): PortalNavItem | undefined => {
    const name = t(node.label_en, node.label_id)
    if (node.kind === 'link') {
      if (!node.route_key || !knownRoute(node.route_key)) return undefined
      if (!routePermitted(node.route_key, caps)) return undefined
      // A pre-migration server may still project the protected legacy child.
      // It maps to the same page for an access-only account, never two links.
      if (node.route_key === 'settings-access-registration') {
        if (canonicalAuthenticationPresent) return undefined
        return routeItem('settings-authentication', caps, t)
      }
      const route = routes[node.route_key]
      return {
        id: route.path,
        label: name,
        icon: iconChoice(node.icon)?.Icon ?? route.icon,
        iconKey: canonicalNavigationIconKey(node.icon) ? node.icon : undefined,
      }
    }
    if (node.kind !== 'folder') return undefined
    const leaves = children(node.id).map(item).filter(defined)
    if (!leaves.length) return undefined
    return {
      id: 'navigation-folder:' + node.id,
      label: name,
      icon: iconChoice(node.icon)?.Icon ?? iconChoice('folder')!.Icon,
      iconKey: canonicalNavigationIconKey(node.icon) ? node.icon : undefined,
      children: leaves,
    }
  }
  const result: PortalNavGroup[] = []
  let rootItems: PortalNavItem[] = []
  let rootId = ''
  const flush = () => {
    if (rootItems.length)
      result.push({
        id: 'navigation-root:' + rootId,
        label: '',
        items: rootItems,
      })
    rootItems = []
  }
  for (const node of childNodes.get(null) ?? []) {
    if (node.kind === 'group') {
      flush()
      const items = children(node.id).map(item).filter(defined)
      if (items.length)
        result.push({
          id: 'navigation-group:' + node.id,
          label: t(node.label_en, node.label_id),
          items,
        })
    } else {
      const leaf = item(node)
      if (leaf) {
        if (!rootItems.length) rootId = node.id
        rootItems.push(leaf)
      }
    }
  }
  flush()
  return result
}

/** Only registered, capability-bearing essentials remain reachable on projection failure. */
export function protectedNavigationFallback(
  capabilities: readonly string[],
  t: Translate,
): PortalNavGroup[] {
  const caps = new Set(capabilities)
  const groups: PortalNavGroup[] = []
  const dashboard = routeItem('dashboard', caps, t)
  if (dashboard)
    groups.push({
      id: 'navigation-group:workspace',
      label: t('Workspace', 'Ruang kerja'),
      items: [dashboard],
    })
  const settings = (
    [
      'settings-application',
      'settings-authentication',
      'settings-operations',
    ] as const
  )
    .map((key) => routeItem(key, caps, t))
    .filter(defined)
  const modules = routeItem('modules', caps, t)
  if (modules)
    groups.push({
      id: 'navigation-group:administration',
      label: t('Management', 'Manajemen'),
      items: [modules],
    })
  const system: PortalNavItem[] = []
  if (settings.length)
    system.push({
      id: 'navigation-folder:settings',
      label: t('Settings', 'Pengaturan'),
      icon: iconChoice('settings')!.Icon,
      children: settings,
    })
  if (system.length)
    groups.push({
      id: 'navigation-group:operations',
      label: t('System', 'Sistem'),
      items: system,
    })
  return groups
}

export function projectedNavigationLabel(
  groups: readonly PortalNavGroup[],
  active: string,
): string | undefined {
  function find(
    items: readonly PortalNavItem[],
    parents: string[],
  ): string | undefined {
    for (const item of items) {
      if (item.id === active) return [...parents, item.label].join(' / ')
      if (item.children) {
        const found = find(item.children, [...parents, item.label])
        if (found) return found
      }
    }
  }
  for (const group of groups) {
    const found = find(group.items, [])
    if (found) return found
  }
}

export function canNavigateRegisteredPath(
  path: string,
  capabilities: readonly string[],
): boolean {
  const key = (Object.keys(routes) as RouteKey[]).find(
    (key) => routes[key].path === path,
  )
  return key !== undefined && routePermitted(key, new Set(capabilities))
}

export function registeredNavigationLabel(
  path: string,
  t: Translate,
): string | undefined {
  if (isTeamDetailPath(path))
    return t('Teams / Team details', 'Tim / Detail tim')
  if (path === '/settings/access-registration')
    path = '/settings/authentication'
  const entry = Object.entries(routes).find(([, route]) => route.path === path)
  if (!entry) return undefined
  const [key, route] = entry
  return (
    (key.startsWith('settings-') ? t('Settings', 'Pengaturan') + ' / ' : '') +
    t(route.en, route.id)
  )
}

export const authorizedNavigationKey = (accountId: string) =>
  ['account', accountId, 'navigation'] as const

export function useAuthorizedNavigation(
  accountId: string,
  prepared?: PreparedRead,
) {
  return useQuery({
    queryKey: authorizedNavigationKey(accountId),
    queryFn: ({ signal }) =>
      getJson(
        '/api/v1/navigation',
        decodeAuthorizedNavigation,
        signal,
        'no-store',
      ),
    enabled: Boolean(accountId),
    retry: false,
    retryOnMount: !prepared,
    refetchOnMount: (query) => !matchesPreparedRead(query.state, prepared),
    staleTime: (query) => preparedReadFreshness(query.state, prepared),
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
}
