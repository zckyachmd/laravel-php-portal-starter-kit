import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeChatPresence } from '../src/features/chat/chat-presence-state.ts'

test('only explicit server presence at current admission is rendered, missing or unknown never infers offline', () => {
  for (const state of ['online', 'idle', 'offline'])
    assert.equal(decodeChatPresence(state, false), state)
  assert.equal(decodeChatPresence(undefined, false), undefined)
  assert.equal(decodeChatPresence('unknown', false), undefined)
  assert.equal(decodeChatPresence('online', true), undefined)
  assert.throws(() => decodeChatPresence('typing', false))
  assert.throws(() => decodeChatPresence(null, false))
})
