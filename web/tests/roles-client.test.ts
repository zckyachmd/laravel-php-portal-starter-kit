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

test('exact team role decoder rejects mismatched role or team and invalid permission metadata', async () => {
  const { decodeTeamRoleDetail } =
    await import('../src/features/teams/api/teams-client.ts')
  const team = '01957d3c-d955-7a2d-9a2e-9d782e123456'
  const id = '01957d3c-d955-7a2d-9a2e-9d782e123457'
  const role = {
    id,
    name: 'Viewer',
    description: null,
    active: true,
    permissions: ['team.members.view'],
    members: 0,
    created_at: null,
    updated_at: null,
    can_assign: true,
    can_invite: false,
    can_approve: false,
    version: 1,
  }
  const entry = {
    key: 'team.members.view',
    label_en: 'View team members',
    label_id: 'Lihat anggota',
    requires: [],
    grantable: true,
  }
  const response = {
    team_id: team,
    team_version: 2,
    role,
    permission_catalog: [entry],
  }
  assert.deepEqual(decodeTeamRoleDetail(response, team, id), response)
  assert.throws(() =>
    decodeTeamRoleDetail({ ...response, team_id: id }, team, id),
  )
  assert.throws(() =>
    decodeTeamRoleDetail(
      { ...response, role: { ...role, id: team } },
      team,
      id,
    ),
  )
  assert.throws(() =>
    decodeTeamRoleDetail({ ...response, team_version: 0 }, team, id),
  )
  assert.throws(() =>
    decodeTeamRoleDetail(
      {
        ...response,
        permission_catalog: [{ ...entry, requires: ['missing'] }],
      },
      team,
      id,
    ),
  )
  assert.throws(() =>
    decodeTeamRoleDetail(
      { ...response, permission_catalog: [entry, entry] },
      team,
      id,
    ),
  )
})
