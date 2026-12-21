export class ApiHttpError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`HTTP ${status}`)
    this.name = 'ApiHttpError'
    this.status = status
  }
}

export class ApiResponseError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ApiResponseError'
  }
}

type ApiPath = `/api/v1/${string}`

export async function getJson<T>(
  path: ApiPath,
  decode: (body: unknown) => T,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
    signal,
  })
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
