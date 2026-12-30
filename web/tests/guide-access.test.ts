import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  validateHelpSearch,
  validatePublicHelpSearch,
} from '../src/features/auth/api/session-state.ts'
import {
  visibleGuideTopics,
  commonGuideTopics,
  matchesGuideTopic,
} from '../src/features/auth/guide-access.ts'
import { guideTopics } from '../src/features/auth/guide-topics.ts'

test('public Help rejects Guide-only deep links and keeps the public search query', () => {
  for (const topic of [
    'profile',
    'preferences',
    'security',
    'users',
    'teams',
    'roles',
    'logs',
    'analytics',
    'application-settings',
    'workspace',
  ]) {
    assert.deepEqual(validatePublicHelpSearch({ topic, q: 'role' }), {
      topic: undefined,
      q: 'role',
    })
    assert.equal(validateHelpSearch({ topic }).topic, topic)
  }
  assert.equal(validatePublicHelpSearch({ topic: 'install' }).topic, 'install')
  assert.equal(validatePublicHelpSearch({ topic: 'email' }).topic, 'email')
})

test('Guide lists only authorized topics and hides team-only topics on Teams-OFF', () => {
  const caps = [
    'admin.console.enter',
    'teams.view',
    'teams.roles.manage',
    'users.view',
    'audit.view',
    'settings.access.view',
  ]
  const noTeams = visibleGuideTopics({
    state: 'authenticated',
    capabilities: caps,
    teamsEnabled: false,
  })
  assert.deepEqual(noTeams, [
    ...commonGuideTopics,
    'users',
    'logs',
    'access-settings',
  ])
  const teams = visibleGuideTopics({
    state: 'authenticated',
    capabilities: caps,
    teamsEnabled: true,
  })
  assert.deepEqual(teams, [
    ...commonGuideTopics,
    'workspace',
    'users',
    'teams',
    'roles',
    'logs',
    'access-settings',
  ])
  assert.equal(
    visibleGuideTopics({
      state: 'authenticated',
      capabilities: ['admin.console.enter', 'teams.roles.manage'],
      teamsEnabled: true,
    }).includes('roles'),
    false,
  )
  assert.equal(
    visibleGuideTopics({
      state: 'authenticated',
      capabilities: ['roles.view'],
      teamsEnabled: false,
    }).includes('roles'),
    true,
  )
})

test('workspace-member guidance is conditional; guest and restricted sessions get no Guide catalog', () => {
  for (const state of [
    'guest',
    'verification_required',
    'access_required',
  ] as const) {
    assert.deepEqual(
      visibleGuideTopics({
        state,
        capabilities: ['users.view', 'analytics.view'],
        teamsEnabled: true,
      }),
      [],
    )
  }
  assert.deepEqual(
    visibleGuideTopics({
      state: 'team_workspace',
      capabilities: ['users.view', 'analytics.view'],
      teamsEnabled: true,
    }),
    [...commonGuideTopics, 'workspace'],
  )
})

test('Guide supports bilingual search over both overview and practical steps', () => {
  const audience = {
    state: 'authenticated' as const,
    capabilities: ['analytics.view', 'settings.operations.view'],
    teamsEnabled: false,
  }
  const en = guideTopics((en) => en, audience)
  const id = guideTopics((_, id) => id, audience)
  assert.equal(
    id.find((item) => item.key === 'analytics')?.title,
    'Interpretasikan Analitik',
  )
  assert.ok(
    en
      .find((item) => item.key === 'analytics')
      ?.steps.some((step) =>
        step.description.includes('every minute while visible'),
      ),
  )
  assert.equal(
    matchesGuideTopic(
      en.find((item) => item.key === 'analytics')!,
      'collection minute',
    ),
    true,
  )
  assert.equal(
    matchesGuideTopic(
      id.find((item) => item.key === 'operations-settings')!,
      'retensi analitik',
    ),
    true,
  )
  assert.equal(
    matchesGuideTopic(
      en.find((item) => item.key === 'navigation')!,
      'not-a-guide-term',
    ),
    false,
  )
  assert.equal(
    en.some((item) => item.key === 'roles' || item.key === 'workspace'),
    false,
  )
  assert.equal(
    en
      .find((item) => item.key === 'access')
      ?.steps.some((step) => step.title === 'Join a workspace'),
    false,
  )
})
