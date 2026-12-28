export class ApiHttpError extends Error {
  readonly status: number

  readonly validationFields: readonly string[]
  readonly retryAfterSeconds?: number

  constructor(
    status: number,
    validationFields: readonly string[] = [],
    retryAfterSeconds?: number,
  ) {
    super(`HTTP ${status}`)
    this.name = 'ApiHttpError'
    this.status = status
    this.validationFields = validationFields
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export class ApiResponseError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ApiResponseError'
  }
}

/** Prevent a mismatched frontend deployment from authenticating under wrong URLs. */
export function assertPortalPrefix(
  response: Response,
  base = import.meta.env?.BASE_URL,
): void {
  // Node test consumers do not have Vite's environment transformation.
  if (base === undefined) return
  const expected = base === '/' ? '/' : base.replace(/\/$/, '')
  if (response.headers.get('X-Portal-Url-Prefix') !== expected) {
    throw new ApiResponseError('Portal deployment URL prefix mismatch')
  }
}

type ApiPath = `/api/v1/${string}`

export async function getJson<T>(
  path: ApiPath,
  decode: (body: unknown) => T,
  signal?: AbortSignal,
  cache?: RequestCache,
): Promise<T> {
  const response = await fetch(path, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
    signal,
    ...(cache ? { cache } : {}),
  })
  if (path !== '/api/v1/health' && response.ok) assertPortalPrefix(response)
  if (!response.ok) throw new ApiHttpError(response.status)
  if (response.status !== 200) {
    throw new ApiResponseError('Expected a 200 OK response')
  }

  const mediaType = response.headers
    .get('Content-Type')
    ?.split(';', 1)[0]
    .trim()
    .toLowerCase()
  if (mediaType !== 'application/json') {
    throw new ApiResponseError('Expected an application/json response')
  }

  let body: unknown
  try {
    body = await response.json()
  } catch (cause) {
    if (signal?.aborted) throw cause
    throw new ApiResponseError('Received invalid JSON', { cause })
  }
  return decode(body)
}
