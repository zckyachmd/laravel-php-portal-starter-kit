import test from 'node:test'
import assert from 'node:assert/strict'
import {
  chatRetryOperation,
  chatPendingOperation,
  isChatDeliveryUncertain,
  unseenChatReceipts,
} from '../src/features/chat/chat-send-state.ts'

test('ambiguous timeout and server failures do not assert non-delivery', () => {
  for (const status of [undefined, 408, 500, 502, 503, 504])
    assert.equal(isChatDeliveryUncertain(status), true)
  for (const status of [401, 403, 404, 409, 422, 429])
    assert.equal(isChatDeliveryUncertain(status), false)
})

test('same operation is retained only for exact authority, room and payload', () => {
  let generated = 0
  const create = () => `op-${++generated}`
  const first = chatRetryOperation(null, 'scope:epoch:room:body', create)
  assert.equal(chatRetryOperation(first, first.key, create), first)
  assert.equal(generated, 1)
  assert.equal(
    chatRetryOperation(first, 'scope:epoch2:room:body', create).operation,
    'op-2',
  )
})

test('confirmed local receipts disappear when authoritative history observes them, never cross scope', () => {
  const receipts = [
    { key: 'scope-a', message: { id: 'a' } },
    { key: 'scope-a', message: { id: 'b' } },
    { key: 'scope-b', message: { id: 'c' } },
  ]
  assert.deepEqual(unseenChatReceipts(receipts, 'scope-a', new Set(['a'])), [
    receipts[1],
  ])
  assert.deepEqual(unseenChatReceipts(receipts, null, new Set()), [])
})

test('session mutation passes one abort signal through CSRF and write and releases active guard', async () => {
  const { sessionMutation, hasActiveSessionMutation } =
    await import('../src/services/api/session-mutation.ts')
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const originalFetch = globalThis.fetch
  const controller = new AbortController()
  const calls: Array<{ path: string; signal?: AbortSignal | null }> = []
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { cookie: 'XSRF-TOKEN=synthetic' },
  })
  globalThis.fetch = async (url, options) => {
    calls.push({ path: String(url), signal: options?.signal })
    if (calls.length === 1) return new Response(null, { status: 204 })
    return new Promise((_resolve, reject) => {
      options?.signal?.addEventListener(
        'abort',
        () => reject(options.signal?.reason),
        { once: true },
      )
      controller.abort(new Error('Synthetic deadline'))
    })
  }
  try {
    const request = sessionMutation(
      '/api/v1/chat/synthetic',
      'POST',
      { operation_id: 'fixture' },
      [201],
      controller.signal,
    )
    assert.equal(hasActiveSessionMutation(), true)
    await assert.rejects(request, /Synthetic deadline/)
    assert.equal(hasActiveSessionMutation(), false)
    assert.equal(calls.length, 2)
    assert.ok(calls.every((item) => item.signal === controller.signal))
  } finally {
    globalThis.fetch = originalFetch
    if (prior) Object.defineProperty(globalThis, 'document', prior)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})

test('retry retains original operation and body while next draft can change', () => {
  const initial = chatPendingOperation(
    null,
    false,
    'scope-a',
    'first',
    null,
    () => 'op-1',
  )!
  const retry = chatPendingOperation(
    initial,
    true,
    'scope-a',
    'next draft',
    null,
    () => 'unexpected',
  )
  assert.equal(retry, initial)
  assert.equal(retry?.body, 'first')
  assert.equal(retry?.operation, 'op-1')
  assert.equal(
    chatPendingOperation(
      initial,
      true,
      'scope-b',
      'other',
      null,
      () => 'unexpected',
    ),
    null,
  )
  const next = chatPendingOperation(
    null,
    false,
    'scope-a',
    'next draft',
    null,
    () => 'op-2',
  )
  assert.equal(next?.operation, 'op-2')
  assert.equal(next?.body, 'next draft')
})
