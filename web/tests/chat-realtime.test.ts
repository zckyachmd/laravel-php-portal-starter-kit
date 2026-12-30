import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  decodeChatInvalidation,
  decodeNewsInvalidation,
} from '../src/features/realtime/policy-realtime-state.ts'
import {
  subscribeChatInvalidation,
  emitChatInvalidation,
} from '../src/features/realtime/chat-invalidation.ts'

test('Chat realtime accepts only an exact neutral topic, not identifiers or content', () => {
  assert.equal(decodeChatInvalidation({ topic: 'chat' }), true)
  for (const malformed of [
    null,
    'chat',
    { topic: 'chat', message: 'private text' },
    { topic: 'chat', conversation: 'private-id' },
    { topic: 'chat', version: 1 },
    { topic: 'news', version: 1 },
  ])
    assert.equal(decodeChatInvalidation(malformed), false)
  assert.equal(decodeNewsInvalidation({ topic: 'news', version: 1 }), 1)
})
test('only currently subscribed Chat runtime receives neutral signals and unsubscribe is final', () => {
  let first = 0,
    second = 0
  const detachFirst = subscribeChatInvalidation(() => first++)
  const detachSecond = subscribeChatInvalidation(() => second++)
  emitChatInvalidation()
  detachFirst()
  emitChatInvalidation()
  detachSecond()
  emitChatInvalidation()
  assert.equal(first, 1)
  assert.equal(second, 2)
})
