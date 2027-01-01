import {
  ApiResponseError,
  assertPortalPrefix,
  getJson,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { AppRole } from '@/services/api/generated/appRole'
import type { AppRolesPage } from '@/services/api/generated/appRolesPage'
import type { AppRoleInput } from '@/services/api/generated/appRoleInput'
import type { AppRoleUpdateInput } from '@/services/api/generated/appRoleUpdateInput'
import type { AppRoleVersionInput } from '@/services/api/generated/appRoleVersionInput'
import type { AppRoleAssignmentsPage } from '@/services/api/generated/appRoleAssignmentsPage'
import type { RolePermissionGroup } from '@/services/api/generated/rolePermissionGroup'
const obj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown): v is string => typeof v === 'string'
const bool = (v: unknown): v is boolean => typeof v === 'boolean'
const int = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const strings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(str) && new Set(v).size === v.length
function id(value: unknown): value is string {
  return str(value) && /^[1-9][0-9]{0,18}$/.test(value)
}
function invalid(): never {
  throw new ApiResponseError('Invalid role response')
}
export function decodeRole(v: unknown): AppRole {
  if (
    !obj(v) ||
    !id(v.id) ||
    !str(v.name) ||
    (v.description !== null && !str(v.description)) ||
    !bool(v.protected) ||
    !bool(v.archived) ||
    !int(v.version) ||
    v.version < 1 ||
    v.version > Number.MAX_SAFE_INTEGER - 1 ||
    !int(v.assigned_users) ||
    !strings(v.permissions)
  )
    return invalid()
  return {
    id: v.id,
    name: v.name,
    description: v.description,
    protected: v.protected,
    archived: v.archived,
    version: v.version,
    assigned_users: v.assigned_users,
    permissions: v.permissions,
  }
}
function decodeGroups(v: unknown): RolePermissionGroup[] {
  if (!Array.isArray(v)) return invalid()
  const groups: RolePermissionGroup[] = v.map((g) => {
    if (
      !obj(g) ||
      !str(g.key) ||
      !str(g.label_en) ||
      !str(g.label_id) ||
      !Array.isArray(g.permissions)
    )
      return invalid()
    return {
      key: g.key,
      label_en: g.label_en,
      label_id: g.label_id,
      permissions: g.permissions.map((p) => {
        if (
          !obj(p) ||
          !str(p.key) ||
          !str(p.label_en) ||
          !str(p.label_id) ||
          !strings(p.requires) ||
          !bool(p.grantable)
        )
          return invalid()
        return {
          key: p.key,
          label_en: p.label_en,
          label_id: p.label_id,
          requires: p.requires,
          grantable: p.grantable,
        }
      }),
    }
  })
  const keys = groups.flatMap((g) => g.permissions.map((p) => p.key))
  if (
    new Set(keys).size !== keys.length ||
    new Set(groups.map((g) => g.key)).size !== groups.length ||
    groups.some((g) =>
      g.permissions.some((p) =>
        p.requires.some(
          (required) => required === p.key || !keys.includes(required),
        ),
      ),
    )
  )
    return invalid()
  return groups
}
export function decodeRolesPage(v: unknown): AppRolesPage {
  if (
    !obj(v) ||
    !Array.isArray(v.items) ||
    !int(v.page) ||
    v.page < 1 ||
    !int(v.per_page) ||
    v.per_page < 1 ||
    !int(v.total) ||
    !bool(v.can_manage) ||
    !bool(v.can_view_assignments)
  )
    return invalid()
  const items = v.items.map(decodeRole)
  if (
    items.length > v.per_page ||
    new Set(items.map((r) => r.id)).size !== items.length
  )
    return invalid()
  return {
    items,
    page: v.page,
    per_page: v.per_page,
    total: v.total,
    permission_groups: decodeGroups(v.permission_groups),
    can_manage: v.can_manage,
    can_view_assignments: v.can_view_assignments,
  }
}
function decodeAssignments(v: unknown): AppRoleAssignmentsPage {
  if (
    !obj(v) ||
    !id(v.role_id) ||
    !Array.isArray(v.items) ||
    !int(v.page) ||
    v.page < 1 ||
    !int(v.per_page) ||
    v.per_page < 1 ||
    !int(v.total)
  )
    return invalid()
  const items = v.items.map((item) => {
    if (
      !obj(item) ||
      !id(item.id) ||
      !str(item.name) ||
      !str(item.email) ||
      (item.status !== 'active' && item.status !== 'inactive')
    )
      return invalid()
    return {
      id: item.id,
      name: item.name,
      email: item.email,
      status: item.status as 'active' | 'inactive',
    }
  })
  if (
    items.length > v.per_page ||
    new Set(items.map((item) => item.id)).size !== items.length
  )
    return invalid()
  return {
    role_id: v.role_id,
    items,
    page: v.page,
    per_page: v.per_page,
    total: v.total,
  }
}
export type RoleFilters = {
  status: 'all' | 'active' | 'archived'
  search: string
  sort: 'name' | 'assigned_users'
  direction: 'asc' | 'desc'
  page: number
}
function searchParams(filters: Record<string, string | number>) {
  return new URLSearchParams(
    Object.fromEntries(Object.entries(filters).map(([k, v]) => [k, String(v)])),
  ).toString()
}
const path = (roleId: string) => {
  if (!id(roleId)) return invalid()
  return ('/api/v1/roles/' + encodeURIComponent(roleId)) as `/api/v1/${string}`
}
export function getRoles(filters: RoleFilters, signal?: AbortSignal) {
  return getJson(
    `/api/v1/roles?${searchParams(filters)}`,
    decodeRolesPage,
    signal,
    'no-store',
  )
}
export function getRole(roleId: string, signal?: AbortSignal) {
  return getJson(
    path(roleId),
    (v) => {
      const role = decodeRole(v)
      if (role.id !== roleId) return invalid()
      return role
    },
    signal,
    'no-store',
  )
}
export function getRoleAssignments(
  roleId: string,
  search: string,
  page: number,
  signal?: AbortSignal,
) {
  return getJson(
    `${path(roleId)}/assignments?${searchParams({ search, page })}`,
    (v) => {
      const result = decodeAssignments(v)
      if (result.role_id !== roleId) return invalid()
      return result
    },
    signal,
    'no-store',
  )
}
async function mutate(
  endpoint: `/api/v1/${string}`,
  method: 'POST' | 'PATCH',
  body: Record<string, unknown>,
  expected: number,
  roleId?: string,
) {
  const response = await sessionMutation(endpoint, method, body, [expected])
  assertPortalPrefix(response)
  const role = decodeRole(await response.json())
  if (roleId && role.id !== roleId) return invalid()
  return role
}
export const createRole = (input: AppRoleInput) =>
  mutate('/api/v1/roles', 'POST', { ...input }, 201)
export const updateRole = (roleId: string, input: AppRoleUpdateInput) =>
  mutate(path(roleId), 'PATCH', { ...input }, 200, roleId)
export const archiveRole = (roleId: string, input: AppRoleVersionInput) =>
  mutate(`${path(roleId)}/archive`, 'POST', { ...input }, 200, roleId)
export const restoreRole = (roleId: string, input: AppRoleVersionInput) =>
  mutate(`${path(roleId)}/restore`, 'POST', { ...input }, 200, roleId)
