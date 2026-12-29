import assert from 'node:assert/strict'
import test from 'node:test'
import { getHealth } from '../src/features/health/api/get-health.ts'
import {
  ApiHttpError,
  ApiResponseError,
  ApiTransportError,
} from '../src/services/api/client.ts'

test('calls same-origin no-store health with JSON Accept and forwards abort signal', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ status: 'ok' }),
  )
  const { signal } = new AbortController()
  assert.deepEqual(await getHealth(signal), { status: 'ok' })
  assert.deepEqual(fetch.mock.calls[0]?.arguments, [
    '/api/v1/health',
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    },
  ])
})

test('rejects non-success status with a typed HTTP error', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(null, { status: 503 }),
  )
  await assert.rejects(
    getHealth(),
    (error: unknown) => error instanceof ApiHttpError && error.status === 503,
  )
})

test('rejects success statuses other than the contracted 200', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ status: 'ok' }, { status: 201 }),
  )
  await assert.rejects(getHealth(), ApiResponseError)
})

test('rejects an HTML fallback rather than reporting healthy', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response('<html></html>', {
        headers: { 'content-type': 'text/html' },
      }),
  )
  await assert.rejects(getHealth(), ApiResponseError)
})

test('rejects malformed JSON', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response('not JSON', {
        headers: { 'content-type': 'application/json' },
      }),
  )
  await assert.rejects(getHealth(), ApiResponseError)
})

test('rejects JSON that does not match the exact health schema', async (t) => {
  for (const payload of [
    null,
    {},
    [],
    { status: 'down' },
    { status: 'ok', extra: true },
  ]) {
    await t.test(JSON.stringify(payload), async (t) => {
      t.mock.method(globalThis, 'fetch', async () => Response.json(payload))
      await assert.rejects(getHealth(), ApiResponseError)
    })
  }
})

test('propagates fetch failures instead of returning an OK payload', async (t) => {
  const failure = new TypeError('Failed to fetch')
  t.mock.method(globalThis, 'fetch', async () => {
    throw failure
  })
  await assert.rejects(
    getHealth(),
    (error: unknown) =>
      error instanceof ApiTransportError && error.cause === failure,
  )
})
