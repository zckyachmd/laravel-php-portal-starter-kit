import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeFixedChallenge,
  parseCompleteTotpPaste,
} from '../src/components/shared/challenge-format.ts'
test('normalizes fixed numeric paste without assuming a six digit descriptor', () => {
  assert.equal(
    normalizeFixedChallenge('１２٣۴ 5-6x', { length: 5, alphabet: 'digits' }),
    '12345',
  )
  assert.equal(
    normalizeFixedChallenge('12345678', { length: 8, alphabet: 'digits' }),
    '12345678',
  )
})
test('honors explicit case sensitivity policy', () => {
  assert.equal(
    normalizeFixedChallenge('aB-12', { length: 4, alphabet: 'alphanumeric' }),
    'aB12',
  )
  assert.equal(
    normalizeFixedChallenge('aB-12', {
      length: 4,
      alphabet: 'alphanumeric',
      caseSensitive: false,
    }),
    'AB12',
  )
})

test('auto-submit accepts only an explicit complete six-digit TOTP clipboard value', () => {
  for (const value of [
    '123456',
    ' 123456\n',
    '123 456',
    '123-456',
    '１２３４５６',
    '١٢٣٤٥٦',
  ]) {
    assert.equal(parseCompleteTotpPaste(value), '123456')
  }
  for (const value of [
    '',
    '123',
    '12345',
    '1234567',
    'code: 123456',
    '123456 789',
    '123abc456',
    '1-2-3-4-5-6',
    '123456\n123456',
    'x'.repeat(65),
  ]) {
    assert.equal(parseCompleteTotpPaste(value), null)
  }
})
