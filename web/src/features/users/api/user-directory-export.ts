import {
  readExportFile,
  downloadExportFile,
  type ExportFile,
  type ExportFormat,
} from '../../../services/api/export-file.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { UserDirectoryExportInput } from '@/services/api/generated/userDirectoryExportInput'
import type { UserDirectoryExportInputColumnsItem } from '@/services/api/generated/userDirectoryExportInputColumnsItem'
import type { UserQuery } from './users-client.ts'

export const DIRECTORY_EXPORT_MAX_ROWS = 2000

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
  format: ExportFormat = 'csv',
): Promise<ExportFile> {
  const response = await sessionMutation(
    '/api/v1/users/export',
    'POST',
    { ...input, ...(format === 'xlsx' ? { format } : {}) },
    [200],
  )
  return readExportFile(response, ['users-directory'], format)
}
export const downloadUserDirectory = downloadExportFile
