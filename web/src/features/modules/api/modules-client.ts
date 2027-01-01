import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '@/services/api/client'
import { sessionMutation } from '@/services/api/session-mutation'
import { orderedTree, type NavNode } from '../navigation-tree'
import { validModulePermissions } from '../module-permissions'
import type { ModuleRegistryItem } from '@/services/api/generated/moduleRegistryItem'
import type { ModulesRegistry } from '@/services/api/generated/modulesRegistry'
import type { NavigationUpdateInput } from '@/services/api/generated/navigationUpdateInput'
export type ModuleRecord = ModuleRegistryItem
export type ModuleRegistry = ModulesRegistry
const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const str = (value: unknown): value is string => typeof value === 'string'
const nullable = (value: unknown): value is string | null =>
  value === null || str(value)
const bool = (value: unknown): value is boolean => typeof value === 'boolean'
const integer = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
export function decodeRegistry(value: unknown): ModuleRegistry {
  if (
    !isObject(value) ||
    !integer(value.version) ||
    value.version < 1 ||
    value.version > Number.MAX_SAFE_INTEGER - 1 ||
    !bool(value.can_manage) ||
    !Array.isArray(value.icons) ||
    !value.icons.every(str) ||
    !Array.isArray(value.modules) ||
    !Array.isArray(value.navigation) ||
    value.navigation.length > 100
  )
    throw new ApiResponseError('Invalid module registry')
  const modules: ModuleRecord[] = value.modules.map((m: unknown) => {
    if (
      !isObject(m) ||
      !str(m.key) ||
      !str(m.label_en) ||
      !str(m.label_id) ||
      !str(m.description_en) ||
      !str(m.description_id) ||
      !['global', 'team_shared', 'own'].includes(String(m.scope)) ||
      !['available', 'unavailable'].includes(String(m.availability)) ||
      !nullable(m.route_key) ||
      !validModulePermissions(m.permission, m.permission_any_of) ||
      !str(m.icon) ||
      !bool(m.protected) ||
      !bool(m.shown)
    )
      throw new ApiResponseError('Invalid module')
    return m as unknown as ModuleRecord
  })
  const navigation: NavNode[] = value.navigation.map((n: unknown) => {
    if (
      !isObject(n) ||
      !str(n.id) ||
      !['group', 'folder', 'link'].includes(String(n.kind)) ||
      !nullable(n.parent_id) ||
      !integer(n.position) ||
      !str(n.label_en) ||
      !str(n.label_id) ||
      !nullable(n.icon) ||
      !nullable(n.module_key) ||
      !bool(n.shown) ||
      !bool(n.locked)
    )
      throw new ApiResponseError('Invalid navigation node')
    return n as unknown as NavNode
  })
  if (
    new Set(navigation.map((n) => n.id)).size !== navigation.length ||
    new Set(modules.map((m) => m.key)).size !== modules.length
  )
    throw new ApiResponseError('Duplicate module or navigation node')
  for (const n of navigation) {
    const p = navigation.find((x) => x.id === n.parent_id)
    if (
      (n.parent_id !== null && !p) ||
      (n.kind === 'group' && p) ||
      (n.kind === 'folder' && p?.kind !== 'group' && p) ||
      (n.kind === 'link' && p?.kind === 'link') ||
      (n.kind === 'link' && !modules.some((m) => m.key === n.module_key))
    )
      throw new ApiResponseError('Invalid navigation position')
  }
  const ordered = orderedTree(navigation)
  if (ordered.length !== navigation.length)
    throw new ApiResponseError('Invalid navigation tree')
  return {
    version: value.version,
    can_manage: value.can_manage,
    icons: value.icons,
    modules,
    navigation: ordered,
  }
}
export const getModules = (signal?: AbortSignal) =>
  getJson('/api/v1/modules', decodeRegistry, signal, 'no-store')
export async function saveNavigation(version: number, navigation: NavNode[]) {
  const input: NavigationUpdateInput = { version, navigation }
  const response = await sessionMutation(
    '/api/v1/modules/navigation',
    'PATCH',
    { ...input },
    [200],
  )
  assertPortalPrefix(response)
  return decodeRegistry(await response.json())
}
