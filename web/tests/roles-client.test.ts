import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  decodeRole,
  decodeRolesPage,
} from '../src/features/roles/api/roles-client.ts'
const role = {
  id: '4',
  name: 'Directory viewer',
  description: null,
  protected: false,
  archived: false,
  version: 1,
  assigned_users: 0,
  permissions: ['users.view'],
}
const page = {
  items: [role],
  page: 1,
  per_page: 20,
  total: 1,
  permission_groups: [
    {
      key: 'users',
      label_en: 'Users',
      label_id: 'Pengguna',
      permissions: [
        {
          key: 'users.view',
          label_en: 'View users',
          label_id: 'Lihat pengguna',
          requires: [],
          grantable: true,
        },
        {
          key: 'users.manage',
          label_en: 'Manage users',
          label_id: 'Kelola pengguna',
          requires: ['users.view'],
          grantable: false,
        },
      ],
    },
  ],
  can_manage: true,
  can_view_assignments: false,
}
test('role decoder uses exact generated permissions and never guesses grant authority', () => {
  assert.deepEqual(decodeRole(role), role)
  assert.deepEqual(decodeRolesPage(page), page)
  assert.throws(() => decodeRole({ ...role, version: 0 }))
  assert.throws(() =>
    decodeRole({ ...role, permissions: ['users.view', 'users.view'] }),
  )
  assert.throws(() =>
    decodeRolesPage({ ...page, can_view_assignments: undefined }),
  )
  assert.throws(() => decodeRolesPage({ ...page, items: [role, role] }))
})
test('permission catalog rejects unknown or duplicate dependencies', () => {
  const group = page.permission_groups[0]
  assert.throws(() =>
    decodeRolesPage({
      ...page,
      permission_groups: [
        {
          ...group,
          permissions: [
            { ...group.permissions[0], requires: ['missing'] },
            group.permissions[1],
          ],
        },
      ],
    }),
  )
  assert.throws(() =>
    decodeRolesPage({
      ...page,
      permission_groups: [
        { ...group, permissions: [group.permissions[0], group.permissions[0]] },
      ],
    }),
  )
})
