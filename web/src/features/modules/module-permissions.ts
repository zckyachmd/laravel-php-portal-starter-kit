// A shared module destination may declare alternatives, but never a synthetic or overlapping singular requirement.
export function validModulePermissions(
  permission: unknown,
  alternatives: unknown,
): boolean {
  if (alternatives === undefined)
    return permission === null || typeof permission === 'string'
  return (
    permission === null &&
    Array.isArray(alternatives) &&
    alternatives.length >= 2 &&
    alternatives.every(
      (value: unknown) =>
        typeof value === 'string' &&
        value.trim() !== '' &&
        value.trim() === value,
    ) &&
    new Set(alternatives).size === alternatives.length
  )
}
