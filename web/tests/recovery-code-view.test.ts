import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeRecoveryCodeView } from '../src/features/account/api/recovery-code-view.ts'
import {
  requestRecoveryView,
  consumeRecoveryView,
  clearRecoveryViewIntent,
} from '../src/features/account/components/recovery-view-intent.ts'

test('remaining code response accepts bounded distinct strings or empty list and fails closed otherwise', () => {
  assert.deepEqual(
    decodeRecoveryCodeView({ codes: ['synthetic-a', 'synthetic-b'] }),
    { codes: ['synthetic-a', 'synthetic-b'] },
  )
  assert.deepEqual(decodeRecoveryCodeView({ codes: [] }), { codes: [] })
  for (const payload of [
    null,
    [],
    { codes: 'not-array' },
    { codes: [''] },
    { codes: ['duplicate', 'duplicate'] },
    { codes: ['invalid\ncontrol'] },
    { codes: ['invalid\0control'] },
    { codes: ['x'.repeat(129)] },
    { codes: Array.from({ length: 21 }, (_, index) => 'synthetic-' + index) },
  ])
    assert.throws(
      () => decodeRecoveryCodeView(payload),
      /Invalid recovery code response/,
    )
})

test('receipt intent is single-use, exact account scoped, expires and clears', (context) => {
  context.after(clearRecoveryViewIntent)
  const now = context.mock.method(Date, 'now', () => 1000)
  requestRecoveryView('fixture-a')
  assert.equal(consumeRecoveryView('fixture-b'), false)
  assert.ok(!consumeRecoveryView('fixture-a'))
  requestRecoveryView('fixture-a')
  assert.equal(consumeRecoveryView('fixture-a'), true)
  assert.ok(!consumeRecoveryView('fixture-a'))
  requestRecoveryView('fixture-a')
  now.mock.mockImplementation(() => 61_000)
  assert.equal(consumeRecoveryView('fixture-a'), false)
  requestRecoveryView('fixture-a')
  clearRecoveryViewIntent()
  assert.ok(!consumeRecoveryView('fixture-a'))
})
