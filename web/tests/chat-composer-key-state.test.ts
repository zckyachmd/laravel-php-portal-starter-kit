import assert from 'node:assert/strict'
import test from 'node:test'
import { chatEnterAction } from '../src/features/chat/chat-composer-key-state.ts'

const enter = {
  key: 'Enter',
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  repeat: false,
  isComposing: false,
}

test('Enter sends valid messages while Shift+Enter leaves native newline', () => {
  assert.equal(chatEnterAction(enter, true, false), 'send')
  assert.equal(
    chatEnterAction({ ...enter, shiftKey: true }, true, false),
    'native',
  )
  assert.equal(chatEnterAction({ ...enter, key: 'a' }, true, false), 'native')
  for (const key of ['ctrlKey', 'metaKey', 'altKey'])
    assert.equal(
      chatEnterAction({ ...enter, [key]: true }, true, false),
      'native',
    )
})

test('IME, key repeat, invalid/pending and uncertain retry cannot submit accidentally', () => {
  assert.equal(
    chatEnterAction({ ...enter, isComposing: true }, true, false),
    'native',
  )
  assert.equal(
    chatEnterAction({ ...enter, keyCode: 229 }, true, false),
    'native',
  )
  assert.equal(
    chatEnterAction({ ...enter, repeat: true }, true, false),
    'block',
  )
  assert.equal(chatEnterAction(enter, false, false), 'block')
  assert.equal(chatEnterAction(enter, true, true), 'block')
})
