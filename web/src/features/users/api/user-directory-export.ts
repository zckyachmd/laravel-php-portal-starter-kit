import {
  ApiResponseError,
  assertPortalPrefix,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { UserDirectoryExportInput } from '@/services/api/generated/userDirectoryExportInput'
import type { UserDirectoryExportInputColumnsItem } from '@/services/api/generated/userDirectoryExportInputColumnsItem'
import type { UserQuery } from './users-client.ts'

export const DIRECTORY_EXPORT_MAX_ROWS = 2000
const MAX_BYTES = 8388608

export function directoryExportInput(
  query: UserQuery,
  hidden: readonly string[],
  teamsEnabled: boolean,
): UserDirectoryExportInput {
  const columns: UserDirectoryExportInputColumnsItem[] = [
    'name',
    'email',
    'email_verified',
  ]
  if (!hidden.includes('roles')) columns.push('app_roles')
  if (teamsEnabled && !hidden.includes('teams')) columns.push('team_count')
  if (!hidden.includes('created_at') && !hidden.includes('last_sign_in'))
    columns.push('created_at')
  if (!hidden.includes('status')) columns.push('status')
  return {
    filters: {
      q: query.q.trim(),
      status: query.status,
      ...(query.role_id ? { role_id: query.role_id } : {}),
      sort: query.sort,
      direction: query.direction,
    },
    columns,
  }
}
export async function exportUserDirectory(
  input: UserDirectoryExportInput,
): Promise<Blob> {
  const response = await sessionMutation(
    '/api/v1/users/export',
    'POST',
    { ...input },
    [200],
  )
  assertPortalPrefix(response)
  if (
    response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !==
      'text/csv' ||
    response.headers.get('Content-Disposition') !==
      'attachment; filename="users.csv"' ||
    !response.headers.get('Cache-Control')?.includes('no-store')
  )
    throw new ApiResponseError('Unexpected directory export response')
  const blob = await response.blob()
  if (blob.size === 0 || blob.size > MAX_BYTES)
    throw new ApiResponseError('Unexpected directory export size')
  return blob
}
export function downloadUserDirectory(blob: Blob) {
  const url = URL.createObjectURL(blob),
    anchor = document.createElement('a')
  try {
    anchor.href = url
    anchor.download = 'users.csv'
    anchor.style.display = 'none'
    document.body.append(anchor)
    anchor.click()
  } finally {
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
