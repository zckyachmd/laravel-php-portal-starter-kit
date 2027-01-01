import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  CHAT_POLL_INTERVAL_MS,
  chatPollFailure,
  createChatPollCycle,
} from '../src/features/chat/chat-poll-state.ts'
import { ApiHttpError } from '../src/services/api/client.ts'

test('directory polling depends on a primitive translated label, not a render-local translator', () => {
  const runtime = readFileSync(
    new URL(
      '../src/features/chat/components/chat-direct-runtime.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const start = runtime.indexOf('let disposed = false')
  const end = runtime.indexOf('const threadId = thread?.id', start)
  const effect = runtime.slice(start, end)
  assert.match(effect, /title: unavailableConversationTitle/)
  assert.match(
    effect,
    /focusConversation,\s*unavailableConversationTitle,\s*\]\)/,
  )
  assert.doesNotMatch(effect, /title: t\(/)
  assert.doesNotMatch(effect, /focusConversation,\s*t,/)
  assert.match(effect, /poll.schedule\(request, nextPoll\)/)
  assert.match(effect, /poll.schedule\(request, 250\)/)
  assert.match(effect, /poll.clear\(\)/)
})

test('one short 429 retains only a previously verified polling lifecycle', () => {
  const limited = new ApiHttpError(429, [], 3)
  assert.deepEqual(chatPollFailure(limited, true), {
    delay: CHAT_POLL_INTERVAL_MS,
    retain: true,
  })
  assert.deepEqual(chatPollFailure(limited, false), {
    delay: CHAT_POLL_INTERVAL_MS,
    retain: false,
  })
  assert.deepEqual(chatPollFailure(new ApiHttpError(429, [], 45), true), {
    delay: 45000,
    retain: false,
  })
})

test('authorization, decode and transport failures cannot reveal stale content', () => {
  for (const error of [401, 403, 404, 409, 500]
    .map((status) => new ApiHttpError(status))
    .concat(new ApiHttpError(422))) {
    assert.equal(chatPollFailure(error, true).retain, false)
  }
  assert.equal(chatPollFailure(new Error('decode'), true).retain, false)
})

test('actual poll timer does not spin, respects Retry-After and cancels stale reads', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const poll = createChatPollCycle()
  let reads = 0
  const read = () => {
    reads++
    poll.verified()
    poll.schedule(read)
  }
  poll.schedule(read, 250)
  t.mock.timers.tick(249)
  assert.equal(reads, 0)
  t.mock.timers.tick(1)
  assert.equal(reads, 1)
  t.mock.timers.tick(14999)
  assert.equal(reads, 1)
  t.mock.timers.tick(1)
  assert.equal(reads, 2)
  const limited = new ApiHttpError(429, [], 2)
  assert.equal(poll.failed(limited).retain, true)
  assert.equal(poll.failed(limited).retain, false)
  // Replacing the outstanding fallback with the server cooldown leaves one timer.
  poll.schedule(read, poll.failed(new ApiHttpError(429, [], 45)).delay)
  t.mock.timers.tick(44999)
  assert.equal(reads, 2)
  t.mock.timers.tick(1)
  assert.equal(reads, 3)
  poll.clear()
  t.mock.timers.tick(60000)
  assert.equal(reads, 3)
  assert.equal(poll.failed(limited).retain, false)
})
