import { ApiHttpError, ApiResponseError, assertPortalPrefix } from './client.ts'

export async function ensureCsrf() {
  const response = await fetch('/sanctum/csrf-cookie', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  })
  if (response.status !== 204) throw new ApiHttpError(response.status)
  assertPortalPrefix(response)
  const token = readXsrfToken(document.cookie)
  if (!token) throw new ApiResponseError('CSRF cookie unavailable')
  return token
}

export async function sessionMutation(
  path: `/api/v1/${string}`,
  method: 'POST' | 'PATCH' | 'DELETE',
  body: Record<string, unknown> | undefined,
  expected: readonly number[],
) {
  const token = await ensureCsrf()
  const response = await fetch(path, {
    method,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': token,
      'X-Requested-With': 'XMLHttpRequest',
    },
    credentials: 'same-origin',
    cache: 'no-store',
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    let fields: string[] = []
    if (
      response.status === 422 &&
      response.headers.get('Content-Type')?.startsWith('application/json')
    ) {
      const data: unknown = await response.json().catch(() => null)
      if (
        data &&
        typeof data === 'object' &&
        'errors' in data &&
        data.errors &&
        typeof data.errors === 'object' &&
        !Array.isArray(data.errors)
      ) {
        fields = Object.keys(data.errors)
      }
    }
    throw new ApiHttpError(response.status, fields)
  }
  if (!expected.includes(response.status))
    throw new ApiResponseError('Unexpected authentication response')
  return response
}

export function readXsrfToken(cookie: string): string | undefined {
  const item = cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('XSRF-TOKEN='))
  if (!item) return undefined
  try {
    return decodeURIComponent(item.slice('XSRF-TOKEN='.length)) || undefined
  } catch {
    return undefined
  }
}
