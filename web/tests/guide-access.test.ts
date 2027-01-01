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
    'announcements',
    'chat',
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
  assert.equal(en.length, 19)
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

test('notification guidance describes actual channels, consent and unconfirmed display without promising future features', () => {
  const topic = guideTopics((en) => en, {
    state: 'authenticated',
    capabilities: [],
    teamsEnabled: false,
  }).find((item) => item.key === 'notifications')!
  const copy = topic.steps.map((entry) => entry.description).join(' ')
  assert.match(copy, /In-app delivery is required/)
  assert.match(
    copy,
    /export browser Push follows the device opt-in; required export-ready notifications cannot be turned off/,
  )
  assert.match(copy, /Provider acceptance is not proof of display/)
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

const addonAudience = {
  announcementsRead: true,
  announcementsManage: true,
  announcementsTeamAdmin: false,
  announcementsSettings: true,
  chatRead: true,
  chatSettings: true,
}

test('add-on Guide topics require current availability, never grant access, and keep management scoped', () => {
  const base = {
    state: 'authenticated' as const,
    capabilities: ['announcements.view', 'settings.chat.view'],
    teamsEnabled: false,
  }
  const noAvailability = guideTopics((en) => en, base)
  assert.ok(
    !noAvailability.some(
      (topic) => topic.key === 'announcements' || topic.key === 'chat',
    ),
  )
  const en = guideTopics((en) => en, { ...base, addons: addonAudience })
  const id = guideTopics((_, id) => id, { ...base, addons: addonAudience })
  for (const key of ['announcements', 'chat'] as const) {
    const a = en.find((item) => item.key === key)!
    const b = id.find((item) => item.key === key)!
    assert.ok(a.location.length > 10)
    assert.deepEqual(
      a.sections.map((section) => section.id),
      b.sections.map((section) => section.id),
    )
    assert.equal(a.steps.length, b.steps.length)
    assert.ok(a.sections.length >= 3)
  }
  const news = en.find((item) => item.key === 'announcements')!
  const announcementCopy = news.steps
    .map((entry) => entry.description)
    .join(' ')
  assert.match(announcementCopy, /Notify recipients starts On/)
  assert.match(
    announcementCopy,
    /not notification delivery or proof of comprehension/,
  )
  assert.match(announcementCopy, /automated archive purge is not wired yet/)
  assert.match(
    announcementCopy,
    /browser delivery policy defaults On when the transport is available/,
  )
  assert.match(announcementCopy, /Existing saved Off values stay Off/)
  assert.match(announcementCopy, /never enrolls a recipient device/)
  assert.doesNotMatch(announcementCopy, /selected eligible teams/)
  const chat = en.find((item) => item.key === 'chat')!
  const chatCopy = chat.steps.map((entry) => entry.description).join(' ')
  assert.match(chatCopy, /not end-to-end encrypted/)
  assert.match(chatCopy, /not available in this version/)
  assert.match(chatCopy, /up to three rooms/)
  const reader = guideTopics((en) => en, {
    state: 'team_workspace',
    capabilities: ['settings.chat.view', 'settings.announcements.view'],
    teamsEnabled: true,
    addons: {
      ...addonAudience,
      announcementsManage: false,
      announcementsTeamAdmin: false,
    },
  })
  assert.deepEqual(
    reader
      .find((item) => item.key === 'announcements')
      ?.sections.map((section) => section.id),
    ['announcement-reader'],
  )
  assert.ok(
    !reader
      .find((item) => item.key === 'chat')
      ?.sections.some((section) => section.id === 'chat-policy'),
  )
  assert.ok(!reader.some((item) => item.key === 'modules'))
})
test('Chat settings Guide exposes team space policy only for Teams-enabled managers', () => {
  const base = {
    state: 'authenticated' as const,
    capabilities: ['settings.chat.view'],
    addons: addonAudience,
  }
  const topic = (teamsEnabled: boolean) =>
    guideTopics((en) => en, { ...base, teamsEnabled }).find(
      (item) => item.key === 'chat',
    )!
  const policy = (teamsEnabled: boolean) =>
    topic(teamsEnabled).sections.find(
      (section) => section.id === 'chat-policy',
    )!
  assert.doesNotMatch(
    JSON.stringify(policy(false)),
    /Team channels and private groups/,
  )
  const teamPolicy = JSON.stringify(policy(true))
  assert.match(teamPolicy, /system-managed General channel/)
  assert.match(teamPolicy, /No cross-team joins/)
  assert.match(teamPolicy, /explicit invitation acceptance/)
  assert.match(teamPolicy, /saved OFF values are preserved/)
})
test('guide covers safe one-tab updates and real export formats', () => {
  const topics = guideTopics((en) => en, {
    state: 'authenticated',
    capabilities: ['activity.view'],
    teamsEnabled: false,
  })
  const install = topics.find((item) => item.key === 'install')!
  assert.ok(matchesGuideTopic(install, 'close all other portal tabs'))
  const logs = topics.find((item) => item.key === 'logs')!
  assert.ok(matchesGuideTopic(logs, 'xlsx expiry'))
})

test('current Guide explains available team Chat, foreground routing, URL history and invitation reissue without promising device display', () => {
  const audience = {
    state: 'authenticated' as const,
    capabilities: ['mail-delivery.view'],
    teamsEnabled: true,
    mailDeliveryAvailable: true,
    addons: addonAudience,
  }
  const english = guideTopics((en) => en, audience)
  const indonesian = guideTopics((_, id) => id, audience)
  const copy = (topics: typeof english, key: string) =>
    topics
      .find((topic) => topic.key === key)!
      .steps.map((entry) => entry.description)
      .join(' ')
  const chat = copy(english, 'chat')
  assert.match(chat, /General is a shared team channel/)
  assert.match(
    chat,
    /private group or accept an invitation only within the same team/,
  )
  assert.doesNotMatch(chat, /Group.channel conversations are not available/)
  assert.match(chat, /Enter to send and Shift\+Enter/)
  assert.match(chat, /open dialog or picker closes first/)
  assert.match(
    chat,
    /Only one alert route wins for the same notice and browser session/,
  )
  assert.match(copy(indonesian, 'chat'), /General adalah kanal bersama tim/)
  assert.match(copy(indonesian, 'chat'), /Hanya satu jalur peringatan/)
  assert.match(
    copy(english, 'notifications'),
    /Display depends on the browser and operating system/,
  )
  assert.match(
    copy(english, 'notifications'),
    /one winning route in a browser session/,
  )
  assert.match(
    copy(indonesian, 'notifications'),
    /Tampilan notifikasi bergantung pada browser dan sistem operasi/,
  )
  assert.match(
    copy(english, 'navigation'),
    /Back and Forward restore deliberate view changes/,
  )
  assert.match(
    copy(indonesian, 'navigation'),
    /Kembali dan Maju memulihkan perubahan tampilan/,
  )
  const mail = copy(english, 'email-delivery')
  assert.match(
    mail,
    /Retry is offered for a still-valid invitation that failed before transport started/,
  )
  assert.match(
    mail,
    /Resend is offered for an eligible invitation already accepted by SMTP/,
  )
  assert.match(mail, /new delivery record opens as queued, not delivered/)
  assert.match(
    copy(indonesian, 'email-delivery'),
    /Catatan baru terbuka dalam antrean, bukan sudah terkirim/,
  )
  const single = guideTopics((en) => en, { ...audience, teamsEnabled: false })
  assert.match(
    copy(single, 'chat'),
    /Group and channel conversations are not available/,
  )
  assert.doesNotMatch(copy(single, 'chat'), /General is a shared team channel/)
})
