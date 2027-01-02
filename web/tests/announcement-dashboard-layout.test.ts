import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = (path: string) =>
  readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('console announcement placement follows the approved dashboard order', () => {
  const page = source('features/dashboard/pages/dashboard-page.tsx')
  assert.doesNotMatch(page, /<ConnectedAnnouncementDashboard\b/)
  const content = source(
    'features/dashboard/components/admin-dashboard-content.tsx',
  )
  assert.match(
    content,
    /<Attention actions=[\s\S]*?<Shortcuts\s+actions=[\s\S]*?<ConnectedAnnouncementDashboard\b[\s\S]*?<DashboardActivity\b/,
  )
  assert.match(
    content,
    /can\('announcements\.view'\)[\s\S]*?<ConnectedAnnouncementDashboard\b/,
  )
})

test('team announcements follow the current team identity, before team statistics and activity', () => {
  const content = source(
    'features/dashboard/components/team-dashboard-content.tsx',
  )
  assert.match(
    content,
    /<DashboardHeader\b[\s\S]*?Current team[\s\S]*?<\/Card>[\s\S]*?<ConnectedAnnouncementDashboard\b[\s\S]*?Team at a glance[\s\S]*?<DashboardActivity\b/,
  )
})

test('the dashboard card reserves no space when no authorized current announcement exists', () => {
  const card = source(
    'features/announcements/components/announcement-dashboard-card.tsx',
  )
  assert.match(
    card,
    /if \(view\.kind !== 'ready' \|\| items\.length === 0\) return null/,
  )
  assert.doesNotMatch(card, /No announcements yet/)
  assert.match(card, /Published global announcements/)
  assert.match(card, /Global and current team updates/)
})

test('attention includes only positive confirmed authorized counts and uses a neutral fallback', () => {
  const content = source(
    'features/dashboard/components/admin-dashboard-content.tsx',
  )
  assert.match(
    content,
    /canUsers &&[\s\S]*?can\('users\.invitations\.manage'\) &&[\s\S]*?data\?\.pending_invitations != null &&[\s\S]*?data\.pending_invitations > 0 &&[\s\S]*?hasRoute\('users'\)[\s\S]*?attention\.push/,
  )
  assert.doesNotMatch(content, /No pending invitations/)
  assert.match(content, /actions.length === 0 && [\s\S]*?state === 'clear'/)
  assert.match(
    content,
    /data\?\.can_review_requests[\s\S]*?can\('users\.requests\.manage'\)[\s\S]*?shortcuts\.push/,
  )
  assert.match(content, /<Attention actions={attention} state={attentionState}/)
  assert.match(content, /wide={!showAttention}/)
})

test('side-by-side workflow cards stretch to the shared desktop row naturally', () => {
  const content = source(
    'features/dashboard/components/admin-dashboard-content.tsx',
  )
  assert.match(
    content,
    /showAttention && shortcuts.length > 0[\s\S]*?lg:items-stretch lg:grid-cols-/,
  )
  assert.match(content, /grid min-w-0 items-start gap-4/)
})

test('non-actionable attention uses a centered shared empty state', () => {
  const content = source(
    'features/dashboard/components/admin-dashboard-content.tsx',
  )
  assert.match(
    content,
    /actions.length === 0 &&[\s\S]*?<Empty className="min-h-32/,
  )
  assert.match(content, /<EmptyTitle>[\s\S]*?All caught up/)
  assert.match(
    content,
    /<EmptyDescription[\s\S]*?No pending access invitations/,
  )
})

test('dashboard section cards share semantic icon headers without duplicating metric or team icons', () => {
  const admin = source(
    'features/dashboard/components/admin-dashboard-content.tsx',
  )
  const activity = source(
    'features/dashboard/components/dashboard-activity.tsx',
  )
  const announcement = source(
    'features/announcements/components/announcement-dashboard-card.tsx',
  )
  const team = source(
    'features/dashboard/components/team-dashboard-content.tsx',
  )
  const primitives = source(
    'features/dashboard/components/dashboard-primitives.tsx',
  )
  assert.match(admin, /<DashboardCardHeader\s+icon={ClipboardCheck}/)
  assert.match(admin, /<DashboardCardHeader\s+icon={Zap}/)
  assert.match(activity, /<DashboardCardHeader\s+icon={History}/)
  assert.match(announcement, /<DashboardCardHeader\s+icon={Megaphone}/)
  assert.doesNotMatch(announcement, /<Megaphone\b/)
  assert.match(team, /<TeamIcon\s+name={team.name}/)
  assert.match(primitives, /function DashboardCardHeader\([\s\S]*?<h2/)
  assert.match(primitives, /<Icon aria-hidden className="size-4"/)
})

test('dashboard loading headers and metric cards preserve their content geometry', () => {
  const admin = source(
    'features/dashboard/components/admin-dashboard-content.tsx',
  )
  const activity = source(
    'features/dashboard/components/dashboard-activity.tsx',
  )
  const primitives = source(
    'features/dashboard/components/dashboard-primitives.tsx',
  )
  assert.match(admin, /<DashboardCardHeaderSkeleton\s*\/>/)
  assert.match(admin, /min-h-32 w-full flex-col items-center justify-center/)
  assert.equal(
    primitives.match(/min-h-16 .*bg-card-section px-3 py-2\.5 sm:px-4/g)
      ?.length,
    2,
  )
  const loading = source('components/shared/dashboard-loading-anatomy.tsx')
  for (const content of [loading, primitives]) {
    assert.match(content, /min-h-28 content-between gap-2 p-3 sm:p-4/)
    assert.match(content, /max-sm:min-h-20 max-sm:grid-cols-/)
  }
  assert.match(primitives, /<MetricLoadingAnatomy/)
  assert.match(loading, /<Skeleton className="size-4 shrink-0 rounded-sm"/)
  assert.match(
    activity,
    /aria-label={t\('Loading activity'[\s\S]*?hidden bg-muted\/40 px-3 py-2 md:grid/,
  )
})

test('pinned announcement surfaces use subtle theme tokens and ordinary dividers without colored edges', () => {
  const dashboard = source(
    'features/announcements/components/announcement-dashboard-card.tsx',
  )
  const reader = source(
    'features/announcements/components/announcement-feed.tsx',
  )
  const badge = source(
    'features/announcements/components/announcement-pin-badge.tsx',
  )
  for (const value of [dashboard, reader]) {
    assert.match(value, /AnnouncementPinBadge/)
    assert.match(value, /item.pinned \? 'bg-muted\/20' : ''/)
    assert.match(value, /divide-y divide-border/)
    assert.doesNotMatch(
      value,
      /border-l-2 border-primary|border-primary bg-primary\/5/,
    )
    assert.match(value, /focus-visible:outline-2/)
  }
  assert.match(badge, /bg-muted text-muted-foreground/)
})
