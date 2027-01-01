import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addonControlModel,
  addonSettingsAvailable,
  decodeAddonDescriptor,
  decodeAddonList,
  decodeAddonReview,
  decodeAddonReceipt,
  registeredAddonSettingsRoutes,
  isCurrentAddonIntent,
  type ModuleAddonDescriptor,
} from '../src/features/modules/addon-registry-contract.ts'

const snapshot: ModuleAddonDescriptor = {
  key: 'announcements',
  state: 'disabled',
  policy_version: 1,
  deployment_available: true,
  can_activate: true,
  can_view_settings: true,
  settings_route_key: 'settings-modules-announcements',
}
const caps = [
  'modules.view',
  'settings.announcements.view',
  'settings.announcements.activate',
]
const base = {
  descriptor: snapshot,
  capabilities: caps,
  registeredSettingsRoutes: ['settings-modules-announcements'],
  authorityReady: true,
  busy: false,
}
test('ordinary core modules and unregistered or malformed add-ons have no activation model', () => {
  assert.equal(addonControlModel({ ...base, descriptor: undefined }), null)
  assert.equal(decodeAddonDescriptor({ ...snapshot, key: 'dashboard' }), null)
  assert.equal(decodeAddonDescriptor({ ...snapshot, state: ['enabled'] }), null)
  assert.equal(decodeAddonDescriptor({ ...snapshot, policy_version: 0 }), null)
  assert.equal(
    decodeAddonDescriptor({
      ...snapshot,
      policy_version: Number.MAX_SAFE_INTEGER,
    }),
    null,
  )
  assert.equal(
    decodeAddonDescriptor({
      ...snapshot,
      settings_route_key: 'settings-modules-chat',
    }),
    null,
  )
  assert.equal(
    decodeAddonDescriptor({
      ...snapshot,
      settings_route_key: 'settings-modules-news',
    }),
    null,
  )
  assert.equal(
    decodeAddonDescriptor({ ...snapshot, can_view_settings: false }),
    null,
  )
})
test('modules manage does not grant add-on activation; exact authority and fresh snapshot are required', () => {
  assert.equal(
    addonControlModel({ ...base, capabilities: ['modules.manage'] }),
    null,
  )
  const broad = addonControlModel({
    ...base,
    capabilities: ['modules.view', 'modules.manage'],
  })!
  assert.equal(broad.showSwitch, false)
  assert.equal(broad.review(true), null)
  const viewer = addonControlModel({
    ...base,
    capabilities: ['modules.view', 'settings.announcements.view'],
  })!
  assert.equal(viewer.showSwitch, false)
  assert.equal(viewer.canOpenSettings, false)
  assert.equal(
    addonControlModel({
      ...base,
      descriptor: { ...snapshot, state: 'enabled' },
      capabilities: ['modules.view', 'settings.announcements.view'],
    })?.canOpenSettings,
    true,
  )
  const editable = addonControlModel(base)!
  assert.equal(editable.showSwitch, true)
  assert.deepEqual(editable.review(true), {
    key: 'announcements',
    enabled: true,
    expectedVersion: 1,
  })
  assert.equal(editable.review(false), null)
  assert.equal(editable.state, 'disabled') // No optimistic policy change.
  assert.equal(
    addonControlModel({ ...base, authorityReady: false })?.review(true),
    null,
  )
  assert.equal(addonControlModel({ ...base, busy: true })?.review(true), null)
})
test('unavailable deployment and unavailable policy are separate, with safe opt-out only', () => {
  const unable = addonControlModel({
    ...base,
    descriptor: {
      ...snapshot,
      deployment_available: false,
      can_activate: false,
    },
  })!
  assert.equal(unable.state, 'disabled')
  assert.equal(unable.showSwitch, false)
  const enabled = addonControlModel({
    ...base,
    descriptor: { ...snapshot, state: 'enabled', deployment_available: false },
  })!
  assert.equal(enabled.state, 'enabled')
  assert.equal(enabled.review(true), null)
  assert.deepEqual(enabled.review(false), {
    key: 'announcements',
    enabled: false,
    expectedVersion: 1,
  })
  const unknown = addonControlModel({
    ...base,
    descriptor: {
      ...snapshot,
      state: 'unavailable',
      policy_version: null,
      deployment_available: false,
      can_activate: false,
    },
  })!
  assert.equal(unknown.state, 'unavailable')
  assert.equal(unknown.review(true), null)
})
test('settings shortcut requires enabled, ready, exact view and real registered route', () => {
  const active = { ...base, descriptor: { ...snapshot, state: 'enabled' } }
  assert.equal(addonControlModel(base)?.settingsRoute, null)
  assert.equal(
    addonControlModel(active)?.settingsRoute,
    'settings-modules-announcements',
  )
  assert.equal(
    addonControlModel({ ...active, registeredSettingsRoutes: [] })
      ?.settingsRoute,
    null,
  )
  assert.equal(
    addonControlModel({
      ...active,
      capabilities: ['modules.view', 'settings.announcements.activate'],
    })?.settingsRoute,
    null,
  )
  assert.equal(
    addonControlModel({ ...active, authorityReady: false })?.canOpenSettings,
    false,
  )
  assert.equal(
    addonControlModel({
      ...active,
      descriptor: { ...active.descriptor, deployment_available: false },
    })?.settingsRoute,
    null,
  )
  assert.equal(
    addonControlModel({
      ...active,
      descriptor: {
        ...active.descriptor,
        settings_route_key: null,
        can_view_settings: false,
      },
    })?.settingsRoute,
    null,
  )
})

test('configuration-only settings require all three policy conditions', () => {
  for (const enabled of [false, true]) {
    for (const deploymentAvailable of [false, true]) {
      for (const canView of [false, true]) {
        assert.equal(
          addonSettingsAvailable({ enabled, deploymentAvailable, canView }),
          enabled && deploymentAvailable && canView,
        )
      }
    }
  }
  const settings = addonControlModel({
    ...base,
    surface: 'settings',
    descriptor: { ...snapshot, state: 'enabled' },
  })!
  assert.equal(settings.showSwitch, false)
  assert.equal(settings.canReview, false)
  assert.equal(settings.review(false), null)
  assert.equal(settings.canOpenSettings, true)
})

test('actual HTTP list fails closed on duplicate, malformed, or impossible descriptors', () => {
  assert.deepEqual(decodeAddonList({ addons: [] }), [])
  assert.deepEqual(decodeAddonList({ addons: [snapshot] }), [snapshot])
  assert.equal(decodeAddonList({ addons: [snapshot, snapshot] }), null)
  assert.equal(
    decodeAddonList({ addons: [{ ...snapshot, key: 'core' }] }),
    null,
  )
  assert.equal(
    decodeAddonList({ addons: [{ ...snapshot, unknown: true }] }),
    null,
  )
  assert.equal(
    decodeAddonList({ addons: [{ ...snapshot, deployment_available: false }] }),
    null,
  )
  assert.equal(
    decodeAddonList({
      addons: [
        {
          ...snapshot,
          state: 'unavailable',
          policy_version: null,
          can_activate: false,
        },
      ],
    }),
    null,
  )
  assert.equal(decodeAddonList({ addons: [], extra: true }), null)
})
test('review token and commit receipt must match exact intent, version and state', () => {
  const intent = {
    key: 'announcements',
    enabled: true,
    expectedVersion: 1,
  } as const
  const review = { token: 'A'.repeat(64), enabled: true, policy_version: 1 }
  assert.deepEqual(decodeAddonReview(review, intent), {
    ...intent,
    token: review.token,
  })
  assert.equal(decodeAddonReview({ ...review, enabled: false }, intent), null)
  assert.equal(
    decodeAddonReview({ ...review, policy_version: 2 }, intent),
    null,
  )
  assert.equal(
    decodeAddonReview({ ...review, token: 'x'.repeat(63) }, intent),
    null,
  )
  assert.equal(
    decodeAddonReview({ ...review, token: '/'.repeat(64) }, intent),
    null,
  )
  const receipt = {
    enabled: true,
    policy_version: 2,
    deployment_available: true,
  }
  assert.deepEqual(decodeAddonReceipt(receipt, intent), receipt)
  assert.equal(
    decodeAddonReceipt({ ...receipt, policy_version: 1 }, intent),
    null,
  )
  assert.equal(decodeAddonReceipt({ ...receipt, enabled: false }, intent), null)
  assert.equal(isCurrentAddonIntent(intent, [snapshot], caps), true)
  assert.equal(
    isCurrentAddonIntent(intent, [{ ...snapshot, policy_version: 2 }], caps),
    false,
  )
  assert.equal(
    isCurrentAddonIntent(intent, [snapshot], ['modules.view']),
    false,
  )
})
test('route shortcut is exact local route and settings authority does not imply modules permission', () => {
  assert.deepEqual(
    registeredAddonSettingsRoutes([
      '/settings/modules/announcements',
      '/settings/modules/chat/other',
    ]),
    ['settings-modules-announcements'],
  )
  assert.deepEqual(
    registeredAddonSettingsRoutes(['/settings/modules/news']),
    [],
  )
  assert.deepEqual(registeredAddonSettingsRoutes(['/settings/modules/chat']), [
    'settings-modules-chat',
  ])
  assert.equal(
    addonControlModel({ ...base, capabilities: caps.slice(1) }),
    null,
  )
  assert.equal(
    addonControlModel({
      ...base,
      capabilities: caps.slice(1),
      surface: 'settings',
    })?.canReview,
    false,
  )
})
