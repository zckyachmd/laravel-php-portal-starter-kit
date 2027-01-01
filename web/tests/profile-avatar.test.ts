import test from 'node:test'
import assert from 'node:assert/strict'
import {
  avatarCrop,
  validAvatarSource,
  avatarSize,
  avatarMaxBase64,
} from '../src/features/account/components/profile-avatar-crop.ts'
import {
  avatarDraftDirty,
  avatarSource,
  decodeProfileAvatar,
} from '../src/features/account/components/avatar-state.ts'
import { decodeSession } from '../src/features/auth/api/session-state.ts'
const revision = '00000000-0000-4000-8000-000000000123'
test('avatar crop is bounded square; position and zoom never read outside source', () => {
  assert.deepEqual(avatarCrop(600, 300, 1, 50, 50), {
    sx: 150,
    sy: 0,
    sw: 300,
    sh: 300,
  })
  const cropped = avatarCrop(600, 300, 3, 100, 100)
  assert.ok(cropped.sx + cropped.sw <= 600 && cropped.sy + cropped.sh <= 300)
  assert.equal(cropped.sw, cropped.sh)
  assert.equal(avatarSize, 256)
  assert.equal(avatarMaxBase64, 699052)
  assert.equal(validAvatarSource(64, 64), true)
  assert.equal(validAvatarSource(63, 300), false)
  assert.equal(validAvatarSource(6000, 6000), false)
})
test('avatar metadata accepts only current opaque revision, separates capability and explicit draft removal', () => {
  const fallback = decodeProfileAvatar({
    custom: false,
    revision: null,
    upload_available: false,
  })
  assert.deepEqual(decodeProfileAvatar({ ...fallback, revision }), {
    ...fallback,
    revision,
  })
  assert.throws(() => decodeProfileAvatar({ ...fallback, custom: true }))
  assert.throws(() =>
    decodeProfileAvatar({
      ...fallback,
      revision: 'https://example.test/photo',
    }),
  )
  const saved = { custom: true, revision, upload_available: false }
  assert.equal(avatarDraftDirty(fallback, undefined), false)
  assert.equal(avatarDraftDirty(fallback, null), false)
  assert.equal(avatarDraftDirty(saved, null), true)
  assert.equal(
    avatarSource(revision),
    '/api/v1/account/profile/avatar?revision=' + revision,
  )
  assert.equal(avatarSource(revision, null), undefined)
  assert.equal(avatarSource('https://example.test/photo'), undefined)
})
test('restricted session cannot carry saved avatar revision; admitted actor may see own revision only', () => {
  const user = {
    id: '01957d3c-d955-7a2d-9a2e-9d782e123456',
    name: 'Fixture',
    username: 'fixture',
    email: 'fixture@example.test',
    email_verified: true,
    avatar_revision: revision,
    access_revision: 1,
  }
  assert.throws(() =>
    decodeSession({
      state: 'access_required',
      user,
      mfa_required: false,
      capabilities: [],
    }),
  )
  assert.throws(() =>
    decodeSession({
      state: 'authenticated',
      user: { ...user, avatar_revision: 'https://example.test/photo' },
      mfa_required: false,
      capabilities: ['admin.console.enter'],
    }),
  )
  assert.equal(
    decodeSession({
      state: 'authenticated',
      user,
      mfa_required: false,
      capabilities: ['admin.console.enter'],
    }).user?.avatar_revision,
    revision,
  )
})
