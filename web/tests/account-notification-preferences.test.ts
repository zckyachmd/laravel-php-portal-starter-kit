import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decodeNotificationPreferences } from '../src/features/account/api/account-notification-preferences.ts'
import {
  announcementDeliveryState,
  optionalDeliveryState,
} from '../src/features/account/notification-delivery-state.ts'

const inbox = {
  key: 'in_app',
  enabled: true,
  configurable: false,
  available: true,
}
const security = {
  key: 'account_security',
  channels: [
    inbox,
    {
      key: 'browser_push',
      enabled: true,
      configurable: false,
      available: true,
    },
  ],
}
const exports = {
  key: 'export_jobs',
  channels: [
    inbox,
    {
      key: 'browser_push',
      enabled: true,
      configurable: false,
      available: true,
    },
  ],
}
const result = {
  account_id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
  version: 1,
  categories: [security, exports],
}

test('preferences decode only the current category registry and strip extraneous payload', () => {
  assert.throws(() =>
    decodeNotificationPreferences({ ...result, account_id: '1' }),
  )
  assert.deepEqual(
    decodeNotificationPreferences({
      ...result,
      private_key: 'never retain',
      categories: [security, { ...exports, private: 'never retain' }],
    }),
    result,
  )
  assert.deepEqual(
    decodeNotificationPreferences({ ...result, categories: [security] }),
    { ...result, categories: [security] },
  )
  assert.throws(() =>
    decodeNotificationPreferences({ ...result, categories: [exports] }),
  )
  assert.throws(() =>
    decodeNotificationPreferences({
      ...result,
      categories: [security, exports, exports],
    }),
  )
  assert.throws(() =>
    decodeNotificationPreferences({
      ...result,
      categories: [security, { ...exports, key: 'news' }],
    }),
  )
})

test('mandatory inbox, security and export push never become optional channel switches', () => {
  assert.throws(() =>
    decodeNotificationPreferences({
      ...result,
      categories: [{ ...security, channels: [{ ...inbox, enabled: false }] }],
    }),
  )
  assert.throws(() =>
    decodeNotificationPreferences({
      ...result,
      categories: [
        {
          ...security,
          channels: [
            inbox,
            {
              key: 'browser_push',
              enabled: false,
              configurable: true,
              available: true,
            },
          ],
        },
      ],
    }),
  )
  assert.throws(() =>
    decodeNotificationPreferences({
      ...result,
      categories: [
        security,
        {
          ...exports,
          channels: [
            inbox,
            {
              key: 'browser_push',
              enabled: true,
              configurable: true,
              available: false,
            },
          ],
        },
      ],
    }),
  )
})

test('unavailable device push remains required and non-configurable', () => {
  const unavailable = {
    ...exports,
    channels: [
      inbox,
      {
        key: 'browser_push',
        enabled: true,
        configurable: false,
        available: false,
      },
    ],
  }
  assert.deepEqual(
    decodeNotificationPreferences({
      ...result,
      categories: [security, unavailable],
    }),
    { ...result, categories: [security, unavailable] },
  )
  assert.throws(() => decodeNotificationPreferences({ ...result, version: 0 }))
})

test('Announcements mandatory inbox survives absent optional delivery; only an available active device exposes the toggle', () => {
  const withAnnouncements = (available: boolean, enabled: boolean) =>
    decodeNotificationPreferences({
      ...result,
      categories: [
        ...result.categories,
        {
          key: 'announcements',
          channels: [
            inbox,
            { key: 'browser_push', configurable: true, available, enabled },
          ],
        },
      ],
    })
  for (const optedIn of [false, true]) {
    const unavailable = withAnnouncements(false, optedIn)
    assert.deepEqual(announcementDeliveryState(unavailable, true), {
      requiredInbox: true,
      optionalBrowser: null,
    })
    const available = withAnnouncements(true, optedIn)
    assert.deepEqual(announcementDeliveryState(available, false), {
      requiredInbox: true,
      optionalBrowser: null,
    })
    assert.deepEqual(announcementDeliveryState(available, true), {
      requiredInbox: true,
      optionalBrowser: {
        key: 'browser_push',
        enabled: optedIn,
        configurable: true,
        available: true,
      },
    })
  }
  assert.deepEqual(
    announcementDeliveryState(decodeNotificationPreferences(result), true),
    { requiredInbox: false, optionalBrowser: null },
  )
  assert.deepEqual(announcementDeliveryState(undefined, true), {
    requiredInbox: false,
    optionalBrowser: null,
  })
})

test('Chat required inbox and saved or default browser preference follow exact server/device eligibility', () => {
  const withChat = (available: boolean, enabled: boolean) =>
    decodeNotificationPreferences({
      ...result,
      categories: [
        ...result.categories,
        {
          key: 'chat',
          channels: [
            inbox,
            { key: 'browser_push', configurable: true, available, enabled },
          ],
        },
      ],
    })
  for (const optedIn of [false, true]) {
    const unavailable = withChat(false, optedIn)
    assert.deepEqual(optionalDeliveryState(unavailable, 'chat', true), {
      requiredInbox: true,
      optionalBrowser: null,
    })
    const available = withChat(true, optedIn)
    assert.deepEqual(optionalDeliveryState(available, 'chat', false), {
      requiredInbox: true,
      optionalBrowser: null,
    })
    assert.deepEqual(optionalDeliveryState(available, 'chat', true), {
      requiredInbox: true,
      optionalBrowser: {
        key: 'browser_push',
        enabled: optedIn,
        configurable: true,
        available: true,
      },
    })
  }
  assert.deepEqual(
    optionalDeliveryState(decodeNotificationPreferences(result), 'chat', true),
    { requiredInbox: false, optionalBrowser: null },
  )
  assert.throws(() =>
    decodeNotificationPreferences({
      ...result,
      categories: [
        ...result.categories,
        {
          key: 'chat',
          channels: [
            { ...inbox, configurable: true },
            {
              key: 'browser_push',
              configurable: true,
              available: true,
              enabled: false,
            },
          ],
        },
      ],
    }),
  )
})

test('approved notification groups preserve server choices and allow only independent Announcement email', () => {
  const categories = [
    ...result.categories,
    {
      key: 'chat',
      channels: [
        inbox,
        {
          key: 'browser_push',
          configurable: true,
          available: true,
          enabled: false,
        },
      ],
    },
    {
      key: 'announcements',
      channels: [
        inbox,
        {
          key: 'browser_push',
          configurable: true,
          available: true,
          enabled: true,
        },
      ],
    },
  ]
  const decoded = decodeNotificationPreferences({ ...result, categories })
  assert.equal(
    optionalDeliveryState(decoded, 'chat', true).optionalBrowser?.enabled,
    false,
  )
  assert.equal(
    optionalDeliveryState(decoded, 'announcements', true).optionalBrowser
      ?.enabled,
    true,
  )
  for (const key of ['chat', 'announcements'] as const) {
    assert.equal(
      optionalDeliveryState(decoded, key, false).optionalBrowser,
      null,
    )
    assert.equal(optionalDeliveryState(decoded, key, false).requiredInbox, true)
  }
  const email = {
    key: 'email',
    enabled: false,
    available: true,
    configurable: true,
  }
  const withEmail = categories.map((category) =>
    category.key === 'announcements'
      ? { ...category, channels: [...category.channels, email] }
      : category,
  )
  const optional = decodeNotificationPreferences({
    ...result,
    categories: withEmail,
  })
  assert.equal(
    optional.categories
      .find((category) => category.key === 'announcements')
      ?.channels.find((channel) => channel.key === 'email')?.enabled,
    false,
  )
  assert.equal(
    optionalDeliveryState(optional, 'announcements', true).optionalBrowser
      ?.enabled,
    true,
  )
  assert.throws(() =>
    decodeNotificationPreferences({
      ...result,
      categories: categories.map((category) =>
        category.key === 'chat'
          ? { ...category, channels: [...category.channels, email] }
          : category,
      ),
    }),
  )
})

test('test notification has one stable shared action only for an enabled device', () => {
  const source = readFileSync(
    new URL(
      '../src/features/account/components/portal-push-preferences.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const ui = source.slice(
    source.indexOf('export function PortalPushPreferences()'),
  )
  assert.match(
    ui,
    /\{deviceActive && \(\s*<Button[\s\S]*?aria-busy=\{push.testing\}[\s\S]*?Send test notification/,
  )
  assert.match(ui, /w-full md:min-h-0 md:w-auto/)
  assert.match(ui, /\{!push.blocked && \(/)
  assert.equal((source.match(/variant: 'loading'/g) ?? []).length, 1)
  assert.doesNotMatch(source, /Waiting for the push service/)
  assert.match(source, /provider_accepted/)
  assert.match(source, /Display on this device is not confirmed/)
  const groups = readFileSync(
    new URL(
      '../src/features/account/components/notification-delivery-preferences.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(groups, /Required alerts/)
  assert.match(groups, /Optional browser alerts/)
  assert.match(groups, /category.optionalBrowser !== null/)
  assert.doesNotMatch(groups, /Optional email alerts/)
})
