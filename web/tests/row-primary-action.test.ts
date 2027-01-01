import test from 'node:test'
import assert from 'node:assert/strict'
import {
  unmodifiedPrimary,
  rowPointerMoved,
  resolveRowPrimary,
} from '../src/components/shared/row-primary-action.ts'
const plain = {
  defaultPrevented: false,
  button: 0,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
}
test('primary rows ignore right-click, modified and already handled events', () => {
  assert.equal(unmodifiedPrimary(plain), true)
  assert.equal(unmodifiedPrimary({ ...plain, button: 2 }), false)
  assert.equal(unmodifiedPrimary({ ...plain, button: 1 }), false)
  for (const key of [
    'defaultPrevented',
    'altKey',
    'ctrlKey',
    'metaKey',
    'shiftKey',
  ] as const)
    assert.equal(unmodifiedPrimary({ ...plain, [key]: true }), false)
})
test('primary rows use movement tolerance without treating drag as click', () => {
  assert.equal(rowPointerMoved({ x: 0, y: 0 }, { x: 3, y: 4 }), false)
  assert.equal(rowPointerMoved({ x: 0, y: 0 }, { x: 7, y: 7 }), true)
  assert.equal(rowPointerMoved({ x: 50, y: 100 }, { x: 50, y: 109 }), true)
})

test('per-row opt-in primary action independently respects availability and refresh', () => {
  const row = { id: 'fixture', available: true }
  const action = {
    label: 'Open',
    available: (value: typeof row) => value.available,
  }
  assert.equal(resolveRowPrimary(row, false), undefined)
  assert.equal(
    resolveRowPrimary(row, false, () => action),
    action,
  )
  assert.equal(
    resolveRowPrimary({ ...row, available: false }, false, () => action),
    undefined,
  )
  assert.equal(
    resolveRowPrimary(row, true, () => {
      throw Error('busy must not call callback')
    }),
    undefined,
  )
  assert.equal(
    resolveRowPrimary(row, false, () => ({ ...action, destructive: true })),
    undefined,
  )
})
