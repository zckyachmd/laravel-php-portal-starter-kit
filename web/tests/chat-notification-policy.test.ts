import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  chatSettingsInput,
  chatSpacesPoliciesMatch,
  decodeChatSettings,
  decodeChatSettingsReview,
} from '../src/features/chat/api/chat-settings-client.ts'
import { readFileSync } from 'node:fs'
const descriptor = {
  key: 'chat',
  state: 'enabled',
  policy_version: 1,
  deployment_available: true,
  can_activate: true,
  can_view_settings: true,
  settings_route_key: 'settings-modules-chat',
}
const policy = {
  message_max_characters: 2000,
  account_messages_per_minute: 60,
  conversation_messages_per_minute: 20,
  edit_window_minutes: 15,
  retention_days: 30,
  author_delete_enabled: true,
  markdown_enabled: true,
  links_enabled: true,
}
test('Chat settings require the real push policy boolean and do not fabricate default support', () => {
  assert.throws(() =>
    decodeChatSettings({
      descriptor,
      policy,
      spaces_policy: null,
      can_manage: true,
    }),
  )
  assert.throws(() =>
    decodeChatSettings({
      descriptor,
      policy: { ...policy, push_allowed: 'true' },
      spaces_policy: null,
      can_manage: true,
    }),
  )
  for (const allowed of [false, true]) {
    assert.equal(
      decodeChatSettings({
        descriptor,
        policy: { ...policy, push_allowed: allowed },
        spaces_policy: null,
        can_manage: true,
      }).policy.push_allowed,
      allowed,
    )
  }
})

const directPolicy = { ...policy, push_allowed: true }
const spacesPolicy = {
  channel_max_participants: 100,
  team_max_channels: 50,
  max_private_groups: 10,
  invitation_expiry_days: 7,
  team_channels_enabled: true,
  private_groups_enabled: false,
  space_message_notifications: false,
}

test('Chat space settings accept only the exact available seven-field policy and explicit null', () => {
  const response = { descriptor, policy: directPolicy, can_manage: true }
  assert.equal(
    decodeChatSettings({ ...response, spaces_policy: null }).spacesPolicy,
    null,
  )
  assert.deepEqual(
    decodeChatSettings({ ...response, spaces_policy: spacesPolicy })
      .spacesPolicy,
    spacesPolicy,
  )
  assert.throws(() => decodeChatSettings(response))
  for (const invalid of [
    { ...spacesPolicy, team_channels_enabled: 1 },
    { ...spacesPolicy, private_groups_enabled: 'false' },
    { ...spacesPolicy, team_max_channels: 101 },
    { ...spacesPolicy, channel_max_participants: 1 },
    { ...spacesPolicy, max_private_groups: 51 },
    { ...spacesPolicy, invitation_expiry_days: 0 },
    { ...spacesPolicy, invitation_expiry_days: 7.5 },
    { ...spacesPolicy, space_message_notifications: null },
    { ...spacesPolicy, external_joins_enabled: true },
    { ...spacesPolicy, max_private_groups: undefined },
  ]) {
    assert.throws(() =>
      decodeChatSettings({ ...response, spaces_policy: invalid }),
    )
  }
})

test('review echoes exact direct and full spaces policy; absent Teams policy omitted from the request', () => {
  const token = 'x'.repeat(64)
  assert.deepEqual(chatSettingsInput(5, directPolicy, null), {
    version: 5,
    policy: directPolicy,
  })
  assert.deepEqual(chatSettingsInput(5, directPolicy, spacesPolicy), {
    version: 5,
    policy: directPolicy,
    spaces_policy: spacesPolicy,
  })
  const review = {
    token,
    version: 5,
    policy: directPolicy,
    spaces_policy: spacesPolicy,
  }
  assert.equal(
    decodeChatSettingsReview(review, 5, directPolicy, spacesPolicy),
    token,
  )
  for (const altered of [
    { ...review, version: 6 },
    { ...review, token: 'short' },
    { ...review, policy: { ...directPolicy, push_allowed: false } },
    { ...review, spaces_policy: null },
    {
      ...review,
      spaces_policy: { ...spacesPolicy, private_groups_enabled: true },
    },
    { ...review, spaces_policy: undefined },
  ]) {
    assert.throws(() =>
      decodeChatSettingsReview(altered, 5, directPolicy, spacesPolicy),
    )
  }
  assert.equal(
    decodeChatSettingsReview(
      { ...review, spaces_policy: null },
      5,
      directPolicy,
      null,
    ),
    token,
  )
  assert.throws(() => decodeChatSettingsReview(review, 5, directPolicy, null))
  assert.equal(chatSpacesPoliciesMatch(null, null), true)
  assert.equal(chatSpacesPoliciesMatch(null, spacesPolicy), false)
  assert.equal(
    chatSpacesPoliciesMatch(spacesPolicy, {
      ...spacesPolicy,
      private_groups_enabled: true,
    }),
    false,
  )
})

test('Settings page only exposes real available team policy and reviews both sets of changes', () => {
  const source = readFileSync(
    new URL(
      '../src/features/chat/pages/chat-settings-page.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(source, /current\?\.spacesPolicy/)
  assert.match(source, /\{spacesPolicy && \(/)
  assert.match(source, /reviewChatSettings\([\s\S]*?spacesPolicy[\s\S]*?\)/)
  assert.match(source, /reviewReady\.spacesPolicy/)
  assert.match(source, /reviewChanges\.map/)
  assert.match(source, /if \(!guard\(\)\) throw/)
  assert.doesNotMatch(source, /Planned · Off/)
})
