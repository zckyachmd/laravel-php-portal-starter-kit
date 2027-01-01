import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  moduleDirectoryRows,
  filterModuleRows,
  moduleStatus,
  moduleAddonActions,
} from '../src/features/modules/module-directory.ts'
import type { ModuleAddonDescriptor } from '../src/features/modules/addon-registry-contract.ts'
import type { ModuleRecord } from '../src/features/modules/api/modules-client.ts'
import { validateModuleDirectorySearch } from '../src/features/access-management/directory-filter-state.ts'

const core: ModuleRecord = {
  key: 'dashboard',
  label_en: 'Dashboard',
  label_id: 'Dasbor',
  description_en: 'Dashboard',
  description_id: 'Dasbor',
  scope: 'global',
  availability: 'available',
  route_key: 'dashboard',
  permission: 'admin.console.enter',
  icon: 'dashboard',
  protected: true,
  shown: true,
}
const addon: ModuleAddonDescriptor = {
  key: 'announcements',
  state: 'disabled',
  policy_version: 1,
  deployment_available: true,
  can_activate: true,
  can_view_settings: true,
  settings_route_key: 'settings-modules-announcements',
}
const chat: ModuleAddonDescriptor = {
  ...addon,
  key: 'chat',
  state: 'enabled',
  policy_version: 3,
  settings_route_key: 'settings-modules-chat',
}
const filters = {
  search: '',
  availability: 'all',
  scope: 'all',
  sort: 'name-asc',
} as const
const caps = [
  'modules.view',
  'settings.announcements.view',
  'settings.announcements.activate',
]

test('core and disabled registered add-ons share one sorted filtered catalog; absent descriptors never invent rows', () => {
  const rows = moduleDirectoryRows([core], [addon, chat])
  assert.deepEqual(
    filterModuleRows(rows, filters, 'en').map((row) => row.key),
    ['addon:announcements', 'addon:chat', 'dashboard'],
  )
  assert.deepEqual(
    filterModuleRows(rows, { ...filters, availability: 'inactive' }, 'en').map(
      (row) => row.key,
    ),
    ['addon:announcements'],
  )
  assert.deepEqual(
    filterModuleRows(rows, { ...filters, search: 'chat' }, 'en').map(
      (row) => row.key,
    ),
    ['addon:chat'],
  )
  assert.deepEqual(
    filterModuleRows(rows, { ...filters, scope: 'team_shared' }, 'en'),
    [],
  )
  assert.deepEqual(
    moduleDirectoryRows([core], []).map((row) => row.key),
    ['dashboard'],
  )
  assert.equal(core.protected, true)
  assert.equal(
    moduleStatus(
      moduleDirectoryRows([], [{ ...chat, deployment_available: false }])[0]!,
    ),
    'unavailable',
  )
  assert.equal(
    validateModuleDirectorySearch({ availability: 'inactive' }).availability,
    'inactive',
  )
})

test('row activation is exact and Settings is only shown for active, ready, authorized add-ons', () => {
  const routes = ['settings-modules-announcements']
  const inactive = moduleAddonActions(addon, caps, routes, true, false)
  assert.deepEqual(inactive.intent, {
    key: 'announcements',
    enabled: true,
    expectedVersion: 1,
  })
  assert.equal(inactive.settings, null)
  assert.equal(
    moduleAddonActions(addon, ['modules.view'], routes, true, false).intent,
    null,
  )
  assert.equal(
    moduleAddonActions(addon, caps, routes, false, false).intent,
    null,
  )
  assert.equal(moduleAddonActions(addon, caps, routes, true, true).intent, null)
  const active = { ...addon, state: 'enabled' } as const
  assert.equal(
    moduleAddonActions(active, caps, routes, true, false).settings,
    'settings-modules-announcements',
  )
  assert.equal(moduleAddonActions(active, caps, [], true, false).settings, null)
  const unavailable = moduleAddonActions(
    { ...active, deployment_available: false },
    caps,
    routes,
    true,
    false,
  )
  assert.equal(unavailable.settings, null)
  assert.equal(unavailable.intent?.enabled, false)
  assert.equal(
    moduleAddonActions(
      { ...addon, deployment_available: false, can_activate: false },
      caps,
      routes,
      true,
      false,
    ).intent,
    null,
  )
})

test('known unregistered adapter is a truthful unavailable row without activation or settings', () => {
  const unavailable: ModuleAddonDescriptor = {
    ...addon,
    state: 'unavailable',
    policy_version: null,
    deployment_available: false,
    can_activate: false,
    can_view_settings: false,
    settings_route_key: null,
  }
  const row = moduleDirectoryRows([], [unavailable])[0]!
  assert.equal(moduleStatus(row), 'unavailable')
  assert.equal(
    filterModuleRows([row], { ...filters, availability: 'unavailable' }, 'en')
      .length,
    1,
  )
  const actions = moduleAddonActions(
    unavailable,
    caps,
    ['settings-modules-announcements'],
    true,
    false,
  )
  assert.equal(actions.intent, null)
  assert.equal(actions.settings, null)
})
