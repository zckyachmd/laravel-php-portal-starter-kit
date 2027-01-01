export type RolePermission = {
  key: string
  label_en: string
  label_id: string
  requires: string[]
  grantable: boolean
}
export type PermissionGroup = {
  key: string
  label_en: string
  label_id: string
  permissions: RolePermission[]
}
export const permissionMap = (groups: readonly PermissionGroup[]) =>
  new Map(
    groups.flatMap((group) =>
      group.permissions.map(
        (permission) => [permission.key, permission] as const,
      ),
    ),
  )
function closure(
  key: string,
  catalog: ReadonlyMap<string, RolePermission>,
  result: Set<string>,
  visiting: Set<string>,
): boolean {
  if (result.has(key)) return true
  const p = catalog.get(key)
  if (!p || !p.grantable || visiting.has(key)) return false
  visiting.add(key)
  for (const required of p.requires)
    if (!closure(required, catalog, result, visiting)) return false
  visiting.delete(key)
  result.add(key)
  return true
}
export function isDependency(
  key: string,
  selected: readonly string[],
  catalog: ReadonlyMap<string, RolePermission>,
): boolean {
  const seen = new Set<string>()
  function needs(current: string): boolean {
    if (seen.has(current)) return false
    seen.add(current)
    return (catalog.get(current)?.requires ?? []).some(
      (required) => required === key || needs(required),
    )
  }
  return selected.some((current) => current !== key && needs(current))
}
export function togglePermission(
  selected: readonly string[],
  key: string,
  checked: boolean,
  catalog: ReadonlyMap<string, RolePermission>,
): string[] {
  const permission = catalog.get(key)
  if (!permission?.grantable) return [...selected]
  if (checked) {
    const next = new Set(selected)
    return closure(key, catalog, next, new Set())
      ? [...next].sort()
      : [...selected]
  }
  if (isDependency(key, selected, catalog)) return [...selected]
  return selected.filter((item) => item !== key).sort()
}
export function togglePermissionGroup(
  selected: readonly string[],
  group: PermissionGroup,
  checked: boolean,
  catalog: ReadonlyMap<string, RolePermission>,
): string[] {
  if (checked)
    return group.permissions.reduce(
      (current, p) => togglePermission(current, p.key, true, catalog),
      [...selected],
    )
  const removable = new Set(
    group.permissions.filter((p) => p.grantable).map((p) => p.key),
  )
  const remaining = new Set(selected.filter((key) => !removable.has(key)))
  // Keep prerequisites still needed by selected permissions outside this group.
  function retain(key: string) {
    for (const required of catalog.get(key)?.requires ?? []) {
      if (!remaining.has(required) && selected.includes(required)) {
        remaining.add(required)
        retain(required)
      }
    }
  }
  for (const key of [...remaining]) retain(key)
  return [...remaining].sort()
}
export function permissionGroupState(
  selected: readonly string[],
  group: PermissionGroup,
): boolean | 'indeterminate' {
  const count = group.permissions.filter((p) => selected.includes(p.key)).length
  return count === 0
    ? false
    : count === group.permissions.length
      ? true
      : 'indeterminate'
}
/** The master checkbox represents only permissions this actor can actually select or clear.
 * Permission counts still report every existing grant; the mutation helpers remain the authority.
 */
export function permissionGroupToggleState(
  selected: readonly string[],
  group: PermissionGroup,
  catalog: ReadonlyMap<string, RolePermission>,
): { checked: boolean | 'indeterminate'; canToggle: boolean } {
  const eligible = group.permissions.filter(
    (permission) =>
      permission.grantable &&
      (selected.includes(permission.key) ||
        togglePermission(selected, permission.key, true, catalog).includes(
          permission.key,
        )),
  )
  const count = eligible.filter((permission) =>
    selected.includes(permission.key),
  ).length
  const checked =
    count === 0 ? false : count === eligible.length ? true : 'indeterminate'
  const next = togglePermissionGroup(selected, group, checked !== true, catalog)
  const canToggle =
    JSON.stringify([...next].sort()) !== JSON.stringify([...selected].sort())
  return { checked, canToggle }
}

export function roleDraftSame(
  a: { name: string; description: string; permissions: string[] },
  b: { name: string; description: string; permissions: string[] },
) {
  return (
    a.name.trim() === b.name.trim() &&
    a.description.trim() === b.description.trim() &&
    JSON.stringify([...a.permissions].sort()) ===
      JSON.stringify([...b.permissions].sort())
  )
}
