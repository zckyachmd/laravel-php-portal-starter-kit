import assert from 'node:assert/strict'
import test from 'node:test'
import { validModulePermissions } from '../src/features/modules/module-permissions.ts'

test('accepts singular or explicit unique nonempty alternative module view permissions', () => {
  assert.equal(validModulePermissions('roles.view', undefined), true)
  assert.equal(validModulePermissions(null, undefined), true)
  assert.equal(
    validModulePermissions(null, [
      'settings.authentication.view',
      'settings.access.view',
    ]),
    true,
  )
  for (const value of [
    [],
    ['settings.access.view'],
    ['a', 'a'],
    ['a', ''],
    ['a', ' b'],
    ['a', 1],
    'a,b',
    null,
  ]) {
    assert.equal(validModulePermissions(null, value), false)
  }
  assert.equal(validModulePermissions('roles.view', ['a', 'b']), false)
  assert.equal(validModulePermissions(undefined, undefined), false)
})
