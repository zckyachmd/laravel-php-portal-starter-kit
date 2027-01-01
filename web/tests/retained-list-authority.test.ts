import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sameRetainedListAuthority } from '../src/features/access-management/api/retained-list-authority.ts'

test('readonly placeholder is retained only across filters in exact same identity, scope and authorization revision', () => {
  const key = [
    'access-invitations',
    '1',
    'team-a',
    'list',
    { search: 'old' },
    'authenticated:1:4:view,manage',
  ]
  const next = [
    'access-invitations',
    '1',
    'team-a',
    'list',
    { search: 'new' },
    'authenticated:1:4:view,manage',
  ]
  assert.equal(sameRetainedListAuthority(key, next, 4), true)
  for (const change of [
    [
      'access-invitations',
      '1',
      'team-b',
      'list',
      {},
      'authenticated:1:4:view,manage',
    ],
    [
      'workspace-invitations',
      '1',
      'team-a',
      'list',
      {},
      'authenticated:1:4:view,manage',
    ],
    [
      'access-invitations',
      '2',
      'team-a',
      'list',
      {},
      'authenticated:2:4:view,manage',
    ],
    [
      'access-invitations',
      '1',
      'team-a',
      'list',
      {},
      'authenticated:1:5:view,manage',
    ],
    ['access-invitations', '1', 'team-a', 'list', {}, 'authenticated:1:4:view'],
    [
      'access-invitations',
      '1',
      null,
      'list',
      {},
      'authenticated:1:4:view,manage',
    ],
  ])
    assert.equal(sameRetainedListAuthority(key, change, 4), false)
  assert.equal(sameRetainedListAuthority(undefined, next, 4), false)
  assert.equal(sameRetainedListAuthority(key, next, -1), false)
  assert.equal(sameRetainedListAuthority(key, next.slice(0, -1), 4), false)
  assert.equal(
    sameRetainedListAuthority(key, [...next.slice(0, -1), ''], 4),
    false,
  )
  const app = [
    'user-admin',
    '1',
    'directory',
    { q: 'old' },
    'authenticated:1:4:view,manage',
  ]
  assert.equal(
    sameRetainedListAuthority(
      app,
      [
        'user-admin',
        '1',
        'directory',
        { q: 'new' },
        'authenticated:1:4:view,manage',
      ],
      3,
    ),
    true,
  )
})
