import { test } from 'node:test'
import {
  iconChoice,
  canonicalNavigationIconKey,
} from '../src/components/shared/navigation-icon-catalog.ts'
import assert from 'node:assert/strict'
import {
  authorizedNavigationKey,
  canNavigateRegisteredPath,
  decodeAuthorizedNavigation,
  projectAuthorizedNavigation,
  projectedNavigationLabel,
  protectedNavigationFallback,
  registeredNavigationLabel,
  type ProjectedNavigationNode,
} from '../src/features/account/api/authorized-navigation.ts'
import {
  isPrivateQueryKey,
  ownsAuthFlowPath,
  permitsSessionPath,
} from '../src/features/auth/api/session-state.ts'

const en = (english: string) => english
const id = (_: string, indonesian: string) => indonesian
const node = (
  id: string,
  kind: ProjectedNavigationNode['kind'],
  parent_id: string | null,
  position: number,
  route_key: string | null = null,
  label = id,
): ProjectedNavigationNode => ({
  id,
  kind,
  parent_id,
  position,
  route_key,
  label_en: label,
  label_id: 'ID ' + label,
  icon: kind === 'folder' ? 'folder' : null,
  locked: false,
})
const dashboard = node('dashboard', 'link', null, 0, 'dashboard', 'Dashboard')
const group = node('admin', 'group', null, 1, null, 'Administration')
const folder = node('settings', 'folder', 'admin', 0, null, 'Settings')
const application = node(
  'application',
  'link',
  'settings',
  0,
  'settings-application',
  'Application',
)
const auth = node(
  'authentication',
  'link',
  'settings',
  1,
  'settings-authentication',
  'Authentication',
)
const module = node('modules', 'link', null, 2, 'modules', 'Modules')
const planned = node('future', 'link', 'admin', 1, 'future-module', 'Future')
const caps = [
  'admin.console.enter',
  'settings.application.view',
  'modules.view',
]
const decode = (navigation: ProjectedNavigationNode[]) =>
  decodeAuthorizedNavigation({ version: 4, navigation })

test('flat projection orders root/group/folder children, localizes labels and filters by current capability and registered route', () => {
  const response = decode([
    auth,
    planned,
    module,
    folder,
    application,
    group,
    dashboard,
  ])
  const groups = projectAuthorizedNavigation(response, caps, en)
  assert.deepEqual(
    groups.map((g) => ({
      id: g.id,
      label: g.label,
      items: g.items.map((i) => i.id),
    })),
    [
      { id: 'navigation-root:dashboard', label: '', items: ['/dashboard'] },
      {
        id: 'navigation-group:admin',
        label: 'Administration',
        items: ['navigation-folder:settings'],
      },
      { id: 'navigation-root:modules', label: '', items: ['/modules'] },
    ],
  )
  assert.deepEqual(
    groups[1]?.items[0]?.children?.map((i) => i.id),
    ['/settings/application'],
  )
  assert.equal(
    projectedNavigationLabel(groups, '/settings/application'),
    'Settings / Application',
  )
  assert.equal(projectedNavigationLabel(groups, '/modules'), 'Modules')
  assert.equal(
    projectedNavigationLabel(groups, '/settings/authentication'),
    undefined,
  )
  assert.equal(projectedNavigationLabel(groups, '/future-module'), undefined)
  assert.equal(
    projectAuthorizedNavigation(response, caps, id)[1]?.label,
    'ID Administration',
  )
  assert.deepEqual(
    projectAuthorizedNavigation(response, ['admin.console.enter'], en).flatMap(
      (g) => g.items.map((i) => i.id),
    ),
    ['/dashboard'],
  )
})

test('does not navigate arbitrary external or planned routes, even if a response supplies an unknown route key', () => {
  const response = decode([
    dashboard,
    node('external', 'link', null, 1, 'https://untrusted.test/'),
    node('prototype', 'link', null, 2, 'constructor'),
    { ...module, position: 3 },
  ])
  const groups = projectAuthorizedNavigation(
    response,
    ['admin.console.enter'],
    en,
  )
  assert.deepEqual(
    groups.flatMap((g) => g.items.map((i) => i.id)),
    ['/dashboard'],
  )
  assert.equal(
    canNavigateRegisteredPath('/modules', ['admin.console.enter']),
    false,
  )
  assert.equal(canNavigateRegisteredPath('/modules', caps), true)
  assert.equal(
    canNavigateRegisteredPath('https://untrusted.test/', caps),
    false,
  )
  assert.equal(canNavigateRegisteredPath('/teams', caps), false)
  assert.equal(
    registeredNavigationLabel('/settings/application', en),
    'Settings / Application',
  )
})

test('decoder rejects invalid hierarchy, duplicates, positions, labels and unexpected link structure', () => {
  for (const value of [
    null,
    { version: 0, navigation: [] },
    { version: 1, navigation: {} },
    { version: 1, navigation: [dashboard, dashboard] },
    { version: 1, navigation: [dashboard, { ...module, position: 0 }] },
    {
      version: 1,
      navigation: [dashboard, { ...module, route_key: 'dashboard' }],
    },
    { version: 1, navigation: [{ ...application, parent_id: 'missing' }] },
    { version: 1, navigation: [group, { ...folder, parent_id: 'settings' }] },
    {
      version: 1,
      navigation: [
        group,
        folder,
        { ...group, id: 'nested', parent_id: 'settings' },
      ],
    },
    { version: 1, navigation: [{ ...dashboard, label_en: '\n' }] },
    { version: 1, navigation: [{ ...dashboard, route_key: null }] },
    {
      version: 1,
      navigation: [{ ...folder, parent_id: null, route_key: 'dashboard' }],
    },
    { version: 1, navigation: [{ ...dashboard, position: -1 }] },
  ])
    assert.throws(
      () => decodeAuthorizedNavigation(value),
      /Invalid authorized navigation/,
    )
})

test('fallback contains only actual allowed protected routes and navigation cache is private and identity-scoped', () => {
  const groups = protectedNavigationFallback(caps, en)
  assert.deepEqual(
    groups.map((g) => g.id),
    [
      'navigation-group:workspace',
      'navigation-group:administration',
      'navigation-group:operations',
    ],
  )
  assert.equal(projectedNavigationLabel(groups, '/modules'), 'Modules')
  assert.equal(
    projectedNavigationLabel(groups, '/settings/application'),
    'Settings / Application',
  )
  assert.deepEqual(
    protectedNavigationFallback(['admin.console.enter'], en).flatMap((g) =>
      g.items.map((i) => i.id),
    ),
    ['/dashboard'],
  )
  assert.deepEqual(protectedNavigationFallback([], en), [])
  assert.notDeepEqual(
    authorizedNavigationKey('one'),
    authorizedNavigationKey('two'),
  )
  assert.equal(isPrivateQueryKey(authorizedNavigationKey('one')), true)
  assert.equal(ownsAuthFlowPath('/modules'), true)
  assert.equal(permitsSessionPath('authenticated', '/modules'), true)
  assert.equal(permitsSessionPath('guest', '/modules'), false)
  assert.equal(permitsSessionPath('access_required', '/modules'), false)
})

test('sidebar and command projection use exactly the same curated glyphs as the organizer picker', () => {
  const groups = projectAuthorizedNavigation(
    decode([
      { ...dashboard, icon: 'dashboard' },
      { ...module, icon: 'modules' },
    ]),
    caps,
    en,
  )
  const entries = groups.flatMap((group) => group.items)
  assert.equal(entries[0]?.icon, iconChoice('dashboard')?.Icon)
  assert.equal(entries[1]?.icon, iconChoice('modules')?.Icon)
  assert.equal(iconChoice('constructor'), null)
})

test('canonical namespaced glyph is projected, aliases and malformed names never become imports', () => {
  const groups = projectAuthorizedNavigation(
    decode([
      { ...dashboard, icon: 'lucide:alarm-clock' },
      { ...module, position: 1, icon: 'lucide:accessibility' },
    ]),
    caps,
    en,
  )
  const entries = groups.flatMap((group) => group.items)
  assert.equal(entries[0]?.iconKey, 'lucide:alarm-clock')
  assert.equal(entries[1]?.iconKey, undefined)
  assert.equal(entries[0]?.icon, iconChoice('dashboard')?.Icon)
  assert.equal(entries[1]?.icon, iconChoice('modules')?.Icon)
  for (const name of [
    'lucide:constructor',
    'lucide:../danger',
    'lucide:accessibility',
    'lucide:UNKNOWN',
    'book',
    null,
  ]) {
    assert.equal(canonicalNavigationIconKey(name), false)
  }
  assert.equal(canonicalNavigationIconKey('lucide:alarm-clock'), true)
})

test('retired Catalog route remains inert even with stale capability and projection', () => {
  const caps = ['settings.catalog.view', 'settings.catalog.manage']
  assert(!canNavigateRegisteredPath('/settings/catalog', caps))
  const projected = decode([
    group,
    folder,
    node('catalog', 'link', 'settings', 0, 'settings-catalog', 'Catalog'),
  ])
  assert.equal(
    projectedNavigationLabel(
      projectAuthorizedNavigation(projected, caps, en),
      '/settings/catalog',
    ),
    undefined,
  )
  assert.equal(
    projectedNavigationLabel(
      protectedNavigationFallback(caps, en),
      '/settings/catalog',
    ),
    undefined,
  )
  assert(!ownsAuthFlowPath('/settings/catalog'))
  assert(!permitsSessionPath('team_workspace', '/settings/catalog'))
})
