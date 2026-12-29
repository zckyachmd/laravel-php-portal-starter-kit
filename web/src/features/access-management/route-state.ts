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
export function validateUsersSearch(input: Record<string, unknown>): {
  user?: string
} {
  // The router may parse an unquoted decimal URL query as a number; accept only
  // exact safe integers. Larger account IDs must remain strings to avoid rounding.
  const value =
    typeof input.user === 'number' && Number.isSafeInteger(input.user)
      ? String(input.user)
      : input.user
  return validUserId(value) ? { user: value } : {}
}
export function isTeamDetailPath(path: string) {
  return /^\/teams\/[^/]+$/.test(path)
}

export function validateRolesSearch(input: Record<string, unknown>): {
  editor?: 'create' | 'edit' | 'duplicate'
  role?: string
} {
  if (input.editor === 'create') return { editor: 'create' }
  const id =
    typeof input.role === 'number' && Number.isSafeInteger(input.role)
      ? String(input.role)
      : input.role
  if (
    (input.editor === 'edit' || input.editor === 'duplicate') &&
    validUserId(id)
  )
    return { editor: input.editor, role: id }
  return {}
}
