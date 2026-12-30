import {
  ApiResponseError,
  assertPortalPrefix,
} from '../../../services/api/client.ts'
import { sessionMutation } from '../../../services/api/session-mutation.ts'
import type { UserInvitationExportInput } from '../../../services/api/generated/userInvitationExportInput.ts'
import type { UserInvitationExportInputColumnsItem } from '../../../services/api/generated/userInvitationExportInputColumnsItem.ts'
import type { InvitationQuery } from './invitations-client.ts'

export const INVITATION_EXPORT_MAX_ROWS = 2000
const MAX_BYTES = 8388608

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
): Promise<Blob> {
  const response = await sessionMutation(
    '/api/v1/users/invitations/export',
    'POST',
    { ...input },
    [200],
  )
  assertPortalPrefix(response)
  if (
    response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !==
      'text/csv' ||
    response.headers.get('Content-Disposition') !==
      'attachment; filename="invitations.csv"' ||
    !response.headers.get('Cache-Control')?.includes('no-store')
  )
    throw new ApiResponseError('Unexpected invitation export response')
  const blob = await response.blob()
  if (!blob.size || blob.size > MAX_BYTES)
    throw new ApiResponseError('Unexpected invitation export size')
  return blob
}

export function downloadInvitations(blob: Blob) {
  const url = URL.createObjectURL(blob),
    anchor = document.createElement('a')
  try {
    anchor.href = url
    anchor.download = 'invitations.csv'
    anchor.style.display = 'none'
    document.body.append(anchor)
    anchor.click()
  } finally {
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
