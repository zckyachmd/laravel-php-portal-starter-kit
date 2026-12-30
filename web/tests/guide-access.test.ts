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

test('every authorized bilingual article has a destination, substantive sections and scoped related topics', () => {
  const audience = {
    state: 'authenticated' as const,
    teamsEnabled: true,
    capabilities: [
      'admin.console.enter',
      'users.view',
      'users.invitations.manage',
      'teams.view',
      'teams.roles.manage',
      'roles.view',
      'modules.view',
      'activity.view',
      'audit.view',
      'analytics.view',
      'settings.application.view',
      'settings.authentication.view',
      'settings.access.view',
      'settings.operations.view',
    ],
  }
  const en = guideTopics((en) => en, audience)
  const id = guideTopics((_, id) => id, audience)
  assert.equal(en.length, 18)
  assert.deepEqual(
    en.map((topic) => topic.key),
    id.map((topic) => topic.key),
  )
  const keys = new Set(en.map((topic) => topic.key))
  const kinds = new Set<string>()
  for (const topic of [...en, ...id]) {
    assert.ok(topic.location.length > 10, topic.key)
    assert.ok(topic.sections.length >= 2, topic.key)
    assert.equal(
      new Set(topic.sections.map((section) => section.id)).size,
      topic.sections.length,
    )
    assert.ok(
      topic.related.every((key) => key !== topic.key && keys.has(key)),
      topic.key,
    )
    assert.ok(
      topic.sections.every(
        (section) =>
          section.entries.length > 0 &&
          section.entries.every(
            (entry) => entry.title.length > 2 && entry.description.length > 30,
          ),
      ),
    )
    for (const section of topic.sections) kinds.add(section.kind)
  }
  assert.deepEqual([...kinds].sort(), [
    'choices',
    'concepts',
    'impact',
    'steps',
  ])
})

test('article destinations and crosslinks respect team installation and exact topic visibility', () => {
  const caps = [
    'users.view',
    'roles.view',
    'activity.view',
    'settings.access.view',
  ]
  const topics = guideTopics((en) => en, {
    state: 'authenticated',
    capabilities: caps,
    teamsEnabled: false,
  })
  const roles = topics.find((topic) => topic.key === 'roles')!
  assert.equal(roles.location, 'Admin Console → Roles → Application')
  assert.equal(roles.related.includes('teams'), false)
  assert.equal(roles.related.includes('workspace'), false)
  assert.equal(
    topics.find((topic) => topic.key === 'users')?.location,
    'Admin Console → Users → Directory',
  )
  assert.equal(
    topics.find((topic) => topic.key === 'logs')?.location,
    'Admin Console → Logs → Activity',
  )
  const access = topics.find((topic) => topic.key === 'access-settings')!
  assert.ok(
    access.steps.some((step) =>
      step.description.includes('eligible ordinary application roles'),
    ),
  )
  const team = guideTopics((en) => en, {
    state: 'team_workspace',
    capabilities: caps,
    teamsEnabled: true,
  })
  assert.ok(team.some((item) => item.key === 'workspace'))
  assert.ok(!team.some((item) => item.key === 'roles' || item.key === 'users'))
  assert.ok(
    team.every((item) =>
      item.related.every((key) => team.some((other) => other.key === key)),
    ),
  )
  const scopedRoles = guideTopics((en) => en, {
    state: 'authenticated',
    capabilities: ['admin.console.enter', 'teams.view', 'teams.roles.manage'],
    teamsEnabled: true,
  }).find((topic) => topic.key === 'roles')!
  assert.equal(scopedRoles.location, 'Admin Console → Roles → Team roles')
  assert.ok(
    !scopedRoles.steps.some((entry) => entry.title === 'Application role'),
  )
})

test('notification guidance describes actual channels, consent and queued test without promising future features', () => {
  const topic = guideTopics((en) => en, {
    state: 'authenticated',
    capabilities: [],
    teamsEnabled: false,
  }).find((item) => item.key === 'notifications')!
  const copy = topic.steps.map((entry) => entry.description).join(' ')
  assert.match(copy, /In-app delivery is required/)
  assert.match(copy, /Export Push defaults on.*device Push is enabled/)
  assert.match(copy, /queued, not that delivery has been confirmed/)
  assert.match(
    copy,
    /Turning off browser alerts does not turn off these required emails/,
  )
  assert.doesNotMatch(copy, /News|Chat/)
})

test('guide search includes destinations and source-verified policy impacts', () => {
  const topics = guideTopics((en) => en, {
    state: 'authenticated',
    teamsEnabled: true,
    capabilities: [
      'modules.view',
      'settings.access.view',
      'settings.operations.view',
      'roles.view',
    ],
  })
  const modules = topics.find((item) => item.key === 'modules')!
  assert.ok(matchesGuideTopic(modules, 'navigation organizer'))
  assert.ok(
    modules.steps.some((entry) =>
      entry.description.includes(
        'does not change that scope or the permission catalogue',
      ),
    ),
  )
  const access = topics.find((item) => item.key === 'access-settings')!
  assert.ok(
    access.steps.some((entry) =>
      entry.description.includes(
        'permanently invalidates pending invitations and join codes',
      ),
    ),
  )
  const roles = topics.find((item) => item.key === 'roles')!
  assert.ok(
    roles.steps.some((entry) =>
      entry.description.includes(
        'does not automatically restore previous assignments',
      ),
    ),
  )
  const operations = topics.find((item) => item.key === 'operations-settings')!
  assert.ok(
    operations.steps.some((entry) =>
      entry.description.includes(
        'without deleting underlying records or audit evidence',
      ),
    ),
  )
})
