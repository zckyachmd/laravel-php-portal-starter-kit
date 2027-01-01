import {
  readExportFile,
  downloadExportFile,
  type ExportFile,
  type ExportFormat,
} from '../../../services/api/export-file.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { UserInvitationExportInput } from '../../../services/api/generated/userInvitationExportInput.ts'
import type { UserInvitationExportInputColumnsItem } from '../../../services/api/generated/userInvitationExportInputColumnsItem.ts'
import type { InvitationQuery } from './invitations-client.ts'

export const INVITATION_EXPORT_MAX_ROWS = 2000

export function invitationExportInput(
  teamId: string | null,
  query: InvitationQuery,
  hidden: readonly string[],
): UserInvitationExportInput {
  const columns: UserInvitationExportInputColumnsItem[] = [
    'recipient_name',
    'recipient_email',
  ]
  if (!hidden.includes('role')) columns.push('role')
  if (!hidden.includes('delivery'))
    columns.push('delivery_method', 'delivery_state')
  if (!hidden.includes('state')) columns.push('state')
  if (!hidden.includes('expires')) columns.push('expires_at')
  return {
    team_id: teamId,
    filters: {
      search: query.search?.trim(),
      state: query.state,
      sort: query.sort,
      direction: query.direction,
    },
    columns,
  }
}

export async function exportUserInvitations(
  input: UserInvitationExportInput,
  format: ExportFormat = 'csv',
): Promise<ExportFile> {
  const response = await sessionMutation(
    '/api/v1/users/invitations/export',
    'POST',
    { ...input, ...(format === 'xlsx' ? { format } : {}) },
    [200],
  )
  return readExportFile(response, ['users-invitations'], format)
}
export const downloadInvitations = downloadExportFile
