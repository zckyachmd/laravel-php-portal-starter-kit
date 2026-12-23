import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeFixedChallenge } from '../src/components/shared/challenge-format.ts'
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
