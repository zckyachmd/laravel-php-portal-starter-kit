import { ApiHttpError } from '../../../services/api/client.ts'
export function accessDenied(error: unknown) {
  return error instanceof ApiHttpError && [401, 403, 404].includes(error.status)
}
