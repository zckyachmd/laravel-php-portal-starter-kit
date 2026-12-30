import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeNotificationPreferences } from '../src/features/account/api/account-notification-preferences.ts'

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
      enabled: false,
      configurable: true,
      available: true,
    },
  ],
}
const result = { account_id: '1', version: 1, categories: [security, exports] }

test('preferences decode only the current category registry and strip extraneous payload', () => {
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

test('mandatory inbox and security push never become optional channel switches', () => {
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
              enabled: false,
              configurable: true,
              available: false,
            },
          ],
        },
      ],
    }),
  )
})

test('an unavailable retained opt-in can be revoked but cannot be newly enabled', () => {
  const unavailable = {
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
