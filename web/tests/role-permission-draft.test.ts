import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  permissionMap,
  togglePermission,
  togglePermissionGroup,
  isDependency,
  permissionGroupState,
  permissionGroupToggleState,
  roleDraftSame,
  type PermissionGroup,
} from '../src/features/roles/permission-draft.ts'
const groups: PermissionGroup[] = [
  {
    key: 'a',
    label_en: 'A',
    label_id: 'A',
    permissions: [
      {
        key: 'a.view',
        label_en: 'View A',
        label_id: 'Lihat A',
        requires: [],
        grantable: true,
      },
      {
        key: 'a.edit',
        label_en: 'Edit A',
        label_id: 'Edit A',
        requires: ['a.view'],
        grantable: true,
      },
      {
        key: 'a.protected',
        label_en: 'Protected',
        label_id: 'Protected',
        requires: [],
        grantable: false,
      },
    ],
  },
  {
    key: 'b',
    label_en: 'B',
    label_id: 'B',
    permissions: [
      {
        key: 'b.view',
        label_en: 'View B',
        label_id: 'Lihat B',
        requires: [],
        grantable: true,
      },
      {
        key: 'b.export',
        label_en: 'Export B',
        label_id: 'Ekspor B',
        requires: ['b.view', 'a.edit'],
        grantable: true,
      },
      {
        key: 'b.locked',
        label_en: 'Locked B',
        label_id: 'Locked B',
        requires: ['a.protected'],
        grantable: true,
      },
    ],
  },
]
const catalog = permissionMap(groups)
test('selecting action closes transitive dependencies and locks required view', () => {
  const selected = togglePermission([], 'b.export', true, catalog)
  assert.deepEqual(selected, ['a.edit', 'a.view', 'b.export', 'b.view'])
  assert.equal(isDependency('a.view', selected, catalog), true)
  assert.deepEqual(
    togglePermission(selected, 'a.view', false, catalog),
    selected,
  )
  assert.deepEqual(togglePermission([], 'b.locked', true, catalog), [])
})
test('group toggle retains cross-group dependencies and existing locked grants, cannot silently revoke or add', () => {
  const initial = ['a.protected', 'b.export', 'a.edit', 'a.view', 'b.view']
  assert.deepEqual(
    togglePermissionGroup(initial, groups[0], false, catalog),
    [...initial].sort(),
  )
  const result = togglePermissionGroup([], groups[0], true, catalog)
  assert.deepEqual(result, ['a.edit', 'a.view'])
  assert.equal(permissionGroupState(result, groups[0]), 'indeterminate')
  assert.equal(permissionGroupState([], groups[0]), false)
})
test('draft dirty compares normalized names, description and unordered permissions', () => {
  assert.ok(
    roleDraftSame(
      { name: 'role ', description: 'test', permissions: ['b.view', 'a.view'] },
      { name: 'role', description: 'test ', permissions: ['a.view', 'b.view'] },
    ),
  )
  assert.equal(
    roleDraftSame(
      { name: 'role', description: '', permissions: [] },
      { name: 'role', description: '', permissions: ['a.view'] },
    ),
    false,
  )
})

test('master checkbox selects all selectable grants and allows clearing without touching non-grantable grants', () => {
  assert.deepEqual(permissionGroupToggleState([], groups[0], catalog), {
    checked: false,
    canToggle: true,
  })
  const partial = togglePermission([], 'a.view', true, catalog)
  assert.deepEqual(permissionGroupToggleState(partial, groups[0], catalog), {
    checked: 'indeterminate',
    canToggle: true,
  })
  const all = togglePermissionGroup(['a.protected'], groups[0], true, catalog)
  assert.deepEqual(permissionGroupToggleState(all, groups[0], catalog), {
    checked: true,
    canToggle: true,
  })
  assert.deepEqual(togglePermissionGroup(all, groups[0], false, catalog), [
    'a.protected',
  ])
  const required = togglePermission([], 'b.export', true, catalog)
  assert.deepEqual(permissionGroupToggleState(required, groups[0], catalog), {
    checked: true,
    canToggle: false,
  })
  assert.deepEqual(permissionGroupToggleState(required, groups[1], catalog), {
    checked: true,
    canToggle: true,
  })
  assert.deepEqual(togglePermissionGroup(required, groups[1], false, catalog), [
    'a.edit',
    'a.view',
  ])
})
