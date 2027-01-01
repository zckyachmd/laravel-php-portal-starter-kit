import assert from 'node:assert/strict'
import test from 'node:test'
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import {
  nextFilterRequest,
  filteredObserverKey,
  settleFilterRequest,
  waitForFilterStability,
  type FilterRequestState,
} from '../src/hooks/filter-request-delay.ts'

const initial = {
  scope: 'account:revision:team-a',
  key: 'search=none&sort=asc',
  generation: 0,
  waiting: false,
} satisfies FilterRequestState

test('first load is direct; each same-scope change, including reversing a filter, starts a new generation', () => {
  assert.equal(nextFilterRequest(initial, initial.scope, initial.key), initial)
  const desc = nextFilterRequest(
    initial,
    initial.scope,
    'search=none&sort=desc',
  )
  assert.equal(desc.waiting, true)
  const reversed = nextFilterRequest(desc, initial.scope, initial.key)
  assert.equal(reversed.waiting, true)
  assert.equal(reversed.generation, 2)
  assert.equal(settleFilterRequest(reversed, desc.generation), reversed)
  assert.deepEqual(settleFilterRequest(reversed, reversed.generation), {
    ...reversed,
    waiting: false,
  })
})

test('scope, account or authority replacement does not wait behind the earlier input generation', () => {
  const pending = nextFilterRequest(initial, initial.scope, 'search=member')
  for (const scope of [
    'account:revision:team-b',
    'other:revision:team-a',
    'account:revised:team-a',
  ]) {
    const changed = nextFilterRequest(pending, scope, pending.key)
    assert.equal(changed.waiting, false)
    assert.equal(settleFilterRequest(changed, pending.generation), changed)
  }
})

test('an already aborted or superseded wait never reaches its request', async () => {
  const prior = new AbortController()
  prior.abort()
  await assert.rejects(waitForFilterStability(prior.signal, 10), {
    name: 'AbortError',
  })
  const next = new AbortController()
  let sent = false
  const pending = waitForFilterStability(next.signal, 30).then(() => {
    sent = true
  })
  next.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(sent, false)
})

test('TanStack cancellation across exact raw query keys suppresses intermediate network reads and resolves only the final request', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const calls: string[] = []
  const opts = (input: string, debounce = true) => ({
    queryKey: ['fixture-directory', input],
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      if (debounce) await waitForFilterStability(signal, 40)
      calls.push(input)
      return input
    },
  })
  const observer = new QueryObserver(client, opts('initial', false))
  const unsub = observer.subscribe(() => {})
  try {
    await new Promise((resolve) => setTimeout(resolve, 5))
    assert.deepEqual(calls, ['initial'])
    observer.setOptions(opts('typed-a'))
    observer.setOptions(opts('typed-ab'))
    observer.setOptions(opts('typed-ab-sort-desc'))
    assert.deepEqual(calls, ['initial'])
    await new Promise((resolve) => setTimeout(resolve, 65))
    assert.deepEqual(calls, ['initial', 'typed-ab-sort-desc'])
    assert.equal(observer.getCurrentResult().data, 'typed-ab-sort-desc')
  } finally {
    unsub()
    client.clear()
  }
})

test('disabling a still-observed filter key detaches and cancels an unresolved read', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const rawKey = ['fixture-directory', 'same-input'] as const
  const calls: string[] = []
  const opts = (disabled: boolean) => ({
    queryKey: filteredObserverKey(rawKey, disabled),
    enabled: !disabled,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      await waitForFilterStability(signal, 40)
      calls.push('network')
      return []
    },
  })
  const observer = new QueryObserver(client, opts(false))
  const unsubscribe = observer.subscribe(() => {})
  try {
    observer.setOptions(opts(true))
    await new Promise((resolve) => setTimeout(resolve, 65))
    assert.deepEqual(calls, [])
    assert.equal(observer.getCurrentResult().data, undefined)
    assert.deepEqual(filteredObserverKey(rawKey, false), rawKey)
  } finally {
    unsubscribe()
    client.clear()
  }
})
