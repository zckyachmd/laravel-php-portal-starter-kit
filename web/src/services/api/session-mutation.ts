import {
  getTabSyncScope,
  mutationTabTopic,
  publishTabSignal,
} from './tab-sync.ts'
import {
  ApiHttpError,
  ApiResponseError,
  ApiTransportError,
  assertPortalPrefix,
  retryAfterSeconds,
} from './client.ts'

export async function ensureCsrf(signal?: AbortSignal) {
  const response = await fetch('/sanctum/csrf-cookie', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal,
  })
  if (response.status !== 204) throw new ApiHttpError(response.status)
  assertPortalPrefix(response)
  const token = readXsrfToken(document.cookie)
  if (!token) throw new ApiResponseError('CSRF cookie unavailable')
  return token
}

let activeMutations = 0
export function hasActiveSessionMutation() {
  return activeMutations > 0
}

export async function sessionMutation(
  path: `/api/v1/${string}`,
  method: 'POST' | 'PATCH' | 'DELETE',
  body: Record<string, unknown> | undefined,
  expected: readonly number[],
  signal?: AbortSignal,
) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false)
    throw new ApiTransportError()
  const tabScope = getTabSyncScope()
  const tabTopic = mutationTabTopic(path, method)
  activeMutations += 1
  try {
    const token = await ensureCsrf(signal)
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
      signal,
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
      throw new ApiHttpError(
        response.status,
        fields,
        retryAfterSeconds(response.headers.get('Retry-After')),
      )
    }
    if (!expected.includes(response.status))
      throw new ApiResponseError('Unexpected authentication response')
    // A successful mutation only signals a fresh read in peer tabs; no response or request payload crosses tabs.
    if (tabTopic) publishTabSignal(tabTopic, tabScope)
    return response
  } finally {
    activeMutations -= 1
  }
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

export { retryAfterSeconds } from './client.ts'
