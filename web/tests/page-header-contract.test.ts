import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = (path: string) =>
  readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('page header has one title/description baseline and aligned responsive actions', () => {
  const header = source('components/shared/page-header.tsx')
  assert.match(
    header,
    /data-page-header-title[\s\S]*?text-2xl leading-8[\s\S]*?sm:text-3xl sm:leading-9/,
  )
  assert.match(
    header,
    /data-page-header-description[\s\S]*?mt-1.5[\s\S]*?text-sm leading-5/,
  )
  assert.match(
    header,
    /flex-col gap-3 sm:flex-row sm:items-start sm:justify-between/,
  )
  assert.match(
    header,
    /data-page-header-actions[\s\S]*?min-h-11[\s\S]*?sm:justify-end/,
  )
  assert.match(header, /data-page-header-summary/)
  assert.match(header, /data-page-header-back/)
})

test('actual portal index, editor and settings surfaces delegate shared page anatomy', () => {
  for (const path of [
    'features/access-management/components/access-presentation.tsx',
    'features/access/components/access-request-panel.tsx',
    'features/account/components/account-layout.tsx',
    'features/auth/pages/guide-page.tsx',
    'features/dashboard/components/dashboard-header.tsx',
    'features/health/components/health-page.tsx',
    'features/modules/components/navigation-organizer.tsx',
    'features/modules/pages/modules-page.tsx',
    'features/roles/components/role-editor-page.tsx',
    'features/settings/pages/application-settings-page.tsx',
    'features/settings/pages/operations-settings-page.tsx',
    'features/settings/pages/unified-authentication-settings-page.tsx',
    'features/team-workspace/workspace-pages.tsx',
  ]) {
    assert.match(source(path), /<PageHeader\b/, path)
    assert.doesNotMatch(source(path), /<h1[^>]*text-2xl/, path)
  }
  for (const path of [
    'features/users/pages/users-page.tsx',
    'features/teams/pages/teams-page.tsx',
    'features/teams/pages/team-detail-page.tsx',
    'features/roles/components/roles-directory-header.tsx',
    'features/operations/pages/logs-page.tsx',
    'features/operations/pages/analytics-page.tsx',
  ])
    assert.match(source(path), /<AccessPageHeader\b/, path)
  assert.doesNotMatch(
    source('features/auth/pages/guide-page.tsx'),
    /data-guide-page[^>]*px-4/,
  )
  assert.match(
    source('features/dashboard/pages/dashboard-page.tsx'),
    /<DashboardHeader\b/,
  )
  assert.match(
    source('features/dashboard/components/team-dashboard-content.tsx'),
    /<DashboardHeader\b/,
  )
  assert.match(
    source('features/dashboard/components/dashboard-header.tsx'),
    /actionLayout="inline"/,
  )
  assert.doesNotMatch(source('styles/shell.css'), /\.portal-dashboard-header/)
  assert.match(
    source('styles/shell.css'),
    /\.portal-dashboard-clock\s*\{[^}]*min-width: 0;[^}]*max-width: 100%;[^}]*overflow-wrap: anywhere;/,
  )
})

test('cold route and team/analytics loading use the same header anatomy', () => {
  const cold = source('app/cold-route-pending.tsx')
  assert.match(cold, /<PageHeaderLoading/)
  assert.match(
    cold,
    /summary=\{pathname === '\/teams' \|\| pathname === '\/users'\}/,
  )
  assert.doesNotMatch(cold, /function PageHeaderPending/)
  const loading = source('components/shared/page-loading-skeleton.tsx')
  assert.match(loading, /<PageHeaderLoading actions back=\{hasBack\} meta/)
  assert.match(
    loading,
    /<PageHeaderLoading actions back=\{module\} actionLayout="compact"/,
  )
  const editor = source('features/roles/components/role-editor-page.tsx')
  assert.equal((editor.match(/<PageHeader\b/g) ?? []).length, 2)
  assert.match(
    source('features/modules/components/navigation-organizer.tsx'),
    /<PageHeader[\s\S]*?focusableTitle/,
  )
  assert.match(
    source('features/modules/pages/modules-page.tsx'),
    /\[data-module-navigation-workspace\] \[data-page-header-title\]/,
  )
})

test('team header identity scales both icon and initials with matching skeleton', () => {
  const icon = source('components/shared/team-icon.tsx')
  assert.match(icon, /header && 'size-14 sm:size-16 rounded-xl'/)
  assert.match(icon, /header \? 'size-6 sm:size-7 shrink-0'/)
  assert.match(icon, /header \? 'text-lg sm:text-xl'/)
  assert.match(
    source('components/shared/page-header.tsx'),
    /leading && <Skeleton className="size-14 sm:size-16 rounded-xl"/,
  )
  for (const path of [
    'features/teams/pages/team-detail-page.tsx',
    'features/team-workspace/workspace-pages.tsx',
  ])
    assert.match(source(path), /<TeamIcon[^>]*variant="header"/)
})
