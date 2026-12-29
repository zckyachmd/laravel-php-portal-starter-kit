import { ApiResponseError, getJson } from '../../../services/api/client.ts'
import type { GetHealth200 } from '../../../services/api/generated/getHealth200.ts'

const healthPath = '/api/v1/health'

function decodeHealth(body: unknown): GetHealth200 {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    !Object.hasOwn(body, 'status') ||
    !('status' in body) ||
    body.status !== 'ok' ||
    Object.keys(body).length !== 1
  ) {
    throw new ApiResponseError('Received an invalid health payload')
  }
  return { status: body.status }
}

export function getHealth(signal?: AbortSignal): Promise<GetHealth200> {
  return getJson(healthPath, decodeHealth, signal, 'no-store')
}
