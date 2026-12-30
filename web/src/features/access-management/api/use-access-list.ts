import { ApiHttpError } from '@/services/api/client'
export function accessDenied(error: unknown) {
  return error instanceof ApiHttpError && [401, 403, 404].includes(error.status)
}
