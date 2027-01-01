import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  validTeamId,
  validUserId,
  validateUsersSearch,
} from '../src/features/access-management/route-state.ts'
import {
  ownsAuthFlowPath,
  permitsSessionPath,
} from '../src/features/auth/api/session-state.ts'
import {
  decodeAuthorizedNavigation,
  projectAuthorizedNavigation,
  protectedNavigationFallback,
} from '../src/features/account/api/authorized-navigation.ts'

test('access routes are owned by the private session boundary and exact identifiers are validated', () => {
  const id = '01957d3c-d955-7a2d-9a2e-9d782e123456'
  assert.equal(validTeamId(id), true)
  assert.equal(validTeamId('../teams'), false)
  assert.equal(validUserId(id), true)
  assert.equal(validUserId(id.toUpperCase()), false)
  assert.equal(validUserId('9223372036854775807'), false)
  assert.equal(validUserId('9223372036854775808'), false)
  for (const path of [
    '/teams',
    '/teams/' + id,
    '/teams/invalid',
    '/roles',
    '/users',
  ]) {
    assert.equal(ownsAuthFlowPath(path), true)
    assert.equal(permitsSessionPath('authenticated', path), true)
    assert.equal(permitsSessionPath('guest', path), false)
    assert.equal(permitsSessionPath('access_required', path), false)
  }
  // Historic entry remains owned by the boundary, but resolves to the current
  // session's authoritative destination. Only no-access onboarding permits a request screen.
  assert.equal(ownsAuthFlowPath('/access-request'), true)
  for (const state of [
    'guest',
    'authenticated',
    'team_workspace',
    'access_required',
  ] as const) {
    assert.equal(permitsSessionPath(state, '/access-request'), false)
    assert.equal(
      permitsSessionPath(state, '/access-required'),
      state === 'access_required',
    )
  }
  assert.equal(ownsAuthFlowPath('/teams/' + id + '/unknown'), false)
  assert.deepEqual(validateUsersSearch({ user: id }), { user: id })
  assert.deepEqual(validateUsersSearch({ user: '9007199254740993' }), {})
  assert.deepEqual(validateUsersSearch({ user: 42 }), {})
  assert.deepEqual(validateUsersSearch({ user: 9007199254740992 }), {})
  assert.deepEqual(validateUsersSearch({ user: '01' }), {})
  assert.deepEqual(validateUsersSearch({ user: 'https://untrusted.test' }), {})
})

test('approved access route keys require actual server projection and explicit matching capability; no unverified Teams fallback', () => {
  const caps = ['admin.console.enter', 'teams.view', 'roles.view', 'users.view']
  const en = (english: string) => english
  const nodes = ['teams', 'roles', 'users'].map((key, position) => ({
    id: key,
    kind: 'link',
    parent_id: null,
    position,
    label_en: key,
    label_id: key,
    icon: key,
    route_key: key,
    locked: true,
  }))
  const on = decodeAuthorizedNavigation({ version: 2, navigation: nodes })
  const off = decodeAuthorizedNavigation({
    version: 2,
    navigation: nodes
      .filter((n) => n.id !== 'teams')
      .map((n, position) => ({ ...n, position })),
  })
  const paths = (input: typeof on, grants: readonly string[]) =>
    projectAuthorizedNavigation(input, grants, en).flatMap((g) =>
      g.items.map((i) => i.id),
    )
  assert.deepEqual(paths(on, caps), ['/teams', '/roles', '/users'])
  assert.deepEqual(paths(off, caps), ['/roles', '/users'])
  assert.deepEqual(paths(on, ['admin.console.enter', 'users.view']), ['/users'])
  assert.ok(
    !protectedNavigationFallback(caps, en)
      .flatMap((g) => g.items.map((i) => i.id))
      .includes('/teams'),
  )
})

test('role editor search accepts only canonical create, edit and duplicate with exact numeric role IDs', async () => {
  const { validateRolesSearch } =
    await import('../src/features/access-management/route-state.ts')
  assert.deepEqual(validateRolesSearch({ editor: 'create', role: '9' }), {
    editor: 'create',
  })
  assert.deepEqual(validateRolesSearch({ editor: 'edit', role: 7 }), {
    editor: 'edit',
    role: '7',
  })
  assert.deepEqual(
    validateRolesSearch({ editor: 'duplicate', role: '9223372036854775807' }),
    { editor: 'duplicate', role: '9223372036854775807' },
  )
  assert.deepEqual(
    validateRolesSearch({ editor: 'edit', role: '9223372036854775808' }),
    {},
  )
  assert.deepEqual(validateRolesSearch({ editor: 'view', role: '7' }), {})
  assert.deepEqual(validateRolesSearch({ editor: 'edit', role: '../7' }), {})
})

test('Users directory tabs accept known IDs and account deep-links remain in Directory', () => {
  assert.deepEqual(validateUsersSearch({ tab: 'invitations' }), {
    tab: 'invitations',
  })
  assert.deepEqual(validateUsersSearch({ tab: 'requests' }), {
    tab: 'requests',
  })
  assert.deepEqual(validateUsersSearch({ tab: 'invalid' }), {})
  assert.deepEqual(
    validateUsersSearch({
      tab: 'invitations',
      user: '01957d3c-d955-7a2d-9a2e-9d782e123456',
    }),
    {
      user: '01957d3c-d955-7a2d-9a2e-9d782e123456',
    },
  )
})

test('centralized Team role deep links use exact team and role UUIDs and an independent role kind', async () => {
  const { validateRolesSearch, canViewTeamRoles } =
    await import('../src/features/access-management/route-state.ts')
  const team = '01957d3c-d955-7a2d-9a2e-9d782e123456'
  const role = '01957d3c-d955-7a2d-9a2e-9d782e123457'
  assert.deepEqual(
    validateRolesSearch({ tab: 'team', team, editor: 'edit', role }),
    { tab: 'team', team, editor: 'edit', role },
  )
  assert.deepEqual(
    validateRolesSearch({ tab: 'team', team, editor: 'edit', role: '7' }),
    { tab: 'team', team },
  )
  assert.deepEqual(
    validateRolesSearch({
      tab: 'team',
      team: '../team',
      editor: 'duplicate',
      role,
    }),
    { tab: 'team' },
  )
  assert.deepEqual(validateRolesSearch({ tab: 'team', editor: 'create' }), {
    tab: 'team',
    editor: 'create',
  })
  assert.deepEqual(
    validateRolesSearch({
      tab: 'application',
      team,
      editor: 'edit',
      role: '7',
    }),
    { tab: 'application', editor: 'edit', role: '7' },
  )
  assert.equal(
    canViewTeamRoles([
      'admin.console.enter',
      'teams.view',
      'teams.roles.manage',
    ]),
    true,
  )
  assert.equal(
    canViewTeamRoles(['admin.console.enter', 'teams.roles.manage']),
    false,
  )
  assert.equal(canViewTeamRoles(['teams.view', 'teams.roles.manage']), false)
  assert.equal(canViewTeamRoles(['admin.console.enter', 'teams.view']), false)
  const navigation = decodeAuthorizedNavigation({
    version: 1,
    navigation: [
      {
        id: 'roles',
        kind: 'link',
        parent_id: null,
        position: 0,
        label_en: 'Roles',
        label_id: 'Peran',
        route_key: 'roles',
        icon: 'roles',
        locked: true,
      },
    ],
  })
  const paths = (capabilities: string[]) =>
    projectAuthorizedNavigation(navigation, capabilities, (x) => x).flatMap(
      (g) => g.items.map((item) => item.id),
    )
  assert.deepEqual(
    paths(['admin.console.enter', 'teams.view', 'teams.roles.manage']),
    ['/roles'],
  )
  assert.deepEqual(paths(['admin.console.enter', 'teams.view']), [])
  assert.deepEqual(paths(['admin.console.enter', 'team.roles.manage']), [])
})

test('Roles search, status, sort, page survive validated URLs without applying App-only sort to Team scope', async () => {
  const { validateRolesSearch } =
    await import('../src/features/access-management/route-state.ts')
  const team = '01957d3c-d955-7a2d-9a2e-9d782e123456'
  assert.deepEqual(
    validateRolesSearch({
      tab: 'team',
      team,
      search: 'Operations',
      status: 'archived',
      sort: 'name',
      direction: 'desc',
      page: '2',
    }),
    {
      tab: 'team',
      team,
      search: 'Operations',
      status: 'archived',
      sort: 'name',
      direction: 'desc',
      page: 2,
    },
  )
  assert.deepEqual(
    validateRolesSearch({
      tab: 'team',
      team,
      sort: 'assigned_users',
      direction: 'invalid',
      page: '-1',
      search: 'a'.repeat(121),
    }),
    { tab: 'team', team },
  )
  assert.deepEqual(
    validateRolesSearch({ tab: 'application', sort: 'assigned_users' }),
    { tab: 'application', sort: 'assigned_users' },
  )
})
