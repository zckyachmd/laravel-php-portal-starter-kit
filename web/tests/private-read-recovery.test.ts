import test from 'node:test'
import assert from 'node:assert/strict'
import { ApiHttpError, ApiTransportError } from '../src/services/api/client.ts'
import { privateReadOutcome } from '../src/features/health/api/reconcile-private-reads.ts'

test('fresh active private reads alone can authorize revealing retained view', () => {
  const started = 100
  const fresh = {
    status: 'success' as const,
    fetchStatus: 'idle' as const,
    dataUpdatedAt: 101,
    error: null,
  }
  assert.equal(privateReadOutcome([fresh, fresh], started), 'ready')
  assert.equal(
    privateReadOutcome([fresh, { ...fresh, dataUpdatedAt: 99 }], started),
    'blocked',
  )
  assert.equal(
    privateReadOutcome([{ ...fresh, fetchStatus: 'fetching' }], started),
    'blocked',
  )
  assert.equal(
    privateReadOutcome([{ ...fresh, fetchStatus: 'paused' }], started),
    'blocked',
  )
  assert.equal(
    privateReadOutcome(
      [{ ...fresh, status: 'error', error: new ApiTransportError() }],
      started,
    ),
    'blocked',
  )
  assert.equal(
    privateReadOutcome(
      [{ ...fresh, status: 'error', error: new ApiHttpError(500) }],
      started,
    ),
    'blocked',
  )
  assert.equal(
    privateReadOutcome(
      [{ ...fresh, status: 'error', error: new ApiHttpError(429) }],
      started,
    ),
    'blocked',
  )
  for (const status of [401, 403, 404]) {
    assert.equal(
      privateReadOutcome(
        [fresh, { ...fresh, status: 'error', error: new ApiHttpError(status) }],
        started,
      ),
      'denied',
    )
  }
})

import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { reconcilePrivateReads } from '../src/features/health/api/reconcile-private-reads.ts'

test('an active no-data read started before reconciliation is explicitly canceled', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  let calls = 0
  let canceled = false
  const observer = new QueryObserver(client, {
    queryKey: ['team-workspace', 'synthetic', 'scope', 'detail'],
    queryFn: ({ signal }) => {
      calls++
      if (calls > 1) return Promise.resolve('fresh')
      return new Promise<string>((resolve, reject) => {
        signal.addEventListener('abort', () => {
          canceled = true
          reject(new DOMException('Interrupted', 'AbortError'))
        })
        setTimeout(() => resolve('pre-outage'), 50)
      })
    },
  })
  const unsubscribe = observer.subscribe(() => {})
  try {
    assert.equal(calls, 1)
    assert.equal(await reconcilePrivateReads(client), 'ready')
    assert.equal(canceled, true)
    assert.equal(calls, 2)
    assert.equal(client.getQueryData(observer.options.queryKey), 'fresh')
  } finally {
    unsubscribe()
    client.clear()
  }
})
