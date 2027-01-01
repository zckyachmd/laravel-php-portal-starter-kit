import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  filterChoice,
  filterPage,
  filterText,
  pageFilterSchema,
  routeFilterText,
} from '../src/lib/page-filter-schema.ts'
import { moduleDirectoryFilters } from '../src/features/access-management/directory-filter-state.ts'
import { operationsSettingsFilters } from '../src/features/settings/operations-route-state.ts'

const directory = pageFilterSchema({
  memberSearch: filterText(40),
  memberStatus: filterChoice('all', ['all', 'active', 'inactive']),
  memberPage: filterPage(),
})
test('default, invalid, array and unregistered query fields never become filter state', () => {
  assert.deepEqual(
    directory.read({
      memberStatus: ['active'],
      memberSearch: 'x'.repeat(41),
      memberPage: 10001,
      password: 'not a filter',
    }),
    { memberSearch: '', memberStatus: 'all', memberPage: 1 },
  )
  assert.deepEqual(directory.validate({ memberStatus: 'all', memberPage: 1 }), {
    memberSearch: undefined,
    memberStatus: undefined,
    memberPage: undefined,
  })
  assert.equal(
    directory.read({ memberSearch: 123, memberPage: '4' }).memberSearch,
    '123',
  )
})
test('filter text rejects all ASCII control characters without changing allowed Unicode', () => {
  for (const code of [...Array.from({ length: 32 }, (_, i) => i), 127]) {
    assert.equal(
      routeFilterText('a' + String.fromCharCode(code) + 'b', 40),
      undefined,
    )
  }
  assert.equal(routeFilterText('A😀 é', 40), 'A😀 é')
})
test('atomic patch, clear, history intent and namespace composition', () => {
  const tab = pageFilterSchema({
    tab: filterChoice('members', ['members', 'audit']),
  })
  const validateRoute = (input: Record<string, unknown>) => ({
    ...directory.validate(input),
    ...tab.validate(input),
  })
  const previous = validateRoute({
    memberSearch: 'Maya',
    memberPage: 3,
    tab: 'audit',
  })
  const changed = validateRoute({
    ...previous,
    ...directory.patch(previous, {
      memberStatus: 'active',
      memberPage: undefined,
    }),
  })
  assert.deepEqual(changed, {
    memberSearch: 'Maya',
    memberStatus: 'active',
    memberPage: undefined,
    tab: 'audit',
  })
  assert.equal(directory.replaceHistory({ memberSearch: 'new' }), true)
  assert.equal(directory.replaceHistory({ memberStatus: 'active' }), false)
  assert.equal(
    directory.replaceHistory({ memberSearch: '', memberStatus: 'all' }),
    false,
  )
})
test('real Module and Settings schemas round trip and omit defaults', () => {
  assert.deepEqual(
    moduleDirectoryFilters.read({
      search: 'Role',
      scope: 'global',
      sort: 'name-desc',
    }),
    {
      search: 'Role',
      scope: 'global',
      availability: 'all',
      sort: 'name-desc',
    },
  )
  assert.deepEqual(
    operationsSettingsFilters.validate({ tab: 'analytics', draft: 'private' }),
    { tab: undefined },
  )
  assert.equal(
    operationsSettingsFilters.read({ tab: 'exports' }).tab,
    'exports',
  )
})
