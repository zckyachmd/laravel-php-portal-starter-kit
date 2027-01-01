import { ApiResponseError } from '../../../services/api/client.ts'
import type { AccountProfileAvatar } from '@/services/api/generated/accountProfileAvatar'
export function validAvatarRevision(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  )
}
export function decodeProfileAvatar(input: unknown): AccountProfileAvatar {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new ApiResponseError('Invalid profile avatar')
  const { custom, revision, upload_available } = input as Record<
    string,
    unknown
  >
  if (
    typeof custom !== 'boolean' ||
    typeof upload_available !== 'boolean' ||
    (revision !== null && !validAvatarRevision(revision)) ||
    (custom && revision === null)
  )
    throw new ApiResponseError('Invalid profile avatar')
  return { custom, revision, upload_available }
}
export function avatarSource(
  revision: string | null | undefined,
  draft?: string | null,
) {
  if (typeof draft === 'string') return 'data:image/jpeg;base64,' + draft
  if (draft === null || !validAvatarRevision(revision)) return undefined
  return (
    '/api/v1/account/profile/avatar?revision=' + encodeURIComponent(revision)
  )
}
export function avatarDraftDirty(
  avatar: AccountProfileAvatar,
  draft: string | null | undefined,
) {
  return draft !== undefined && (draft !== null || avatar.custom)
}
