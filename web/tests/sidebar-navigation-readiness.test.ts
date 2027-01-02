import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = (path: string) =>
  readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')

test('console waits only for unsettled navigation projection, membership and required add-on admissions', () => {
  const shell = source(
    'features/account/components/authenticated-portal-shell.tsx',
  )
  const pending = shell
    .split('const navigationPending =')[1]
    .split('const canAnnouncementSettings =')[0]
  for (const dependency of [
    'navigation.isPending',
    'workspaceList.isPending',
    'announcementManagementPending',
    'announcementSettingsRequired && announcementSettings.isPending',
    'chatSettingsRequired && chatSettings.isPending',
  ])
    assert.ok(pending.includes(dependency), dependency)
  assert.doesNotMatch(pending, /isFetching|setTimeout|isError|isSuccess/)
  assert.match(shell, /enabled: announcementSettingsRequired/)
  assert.match(shell, /enabled: chatSettingsRequired/)
  assert.match(shell, /groups=\{navigationPending \? \[\] : groups\}/)
  assert.match(shell, /!navigationPending && workspaceOptions !== undefined/)
  // A settled denial remains fail-closed; ordinary refetch does not hide verified data.
  assert.match(
    shell,
    /announcementSettings\.isSuccess &&\s*!announcementSettings\.isError/,
  )
  assert.match(shell, /chatSettings\.isSuccess &&\s*!chatSettings\.isError/)
  assert.match(shell, /navigation\.data && !navigation\.isError/)
})

test('team admission and account-personal workspace membership govern one scoped reveal', () => {
  const shell = source('features/team-workspace/team-context-shell.tsx')
  const admission = source(
    'features/announcements/hooks/use-announcement-management-access.ts',
  )
  assert.match(
    admission,
    /allowed: enabled && query\.isSuccess && !query\.isError/,
  )
  assert.match(admission, /pending: enabled && query\.isPending/)
  assert.match(shell, /workspaceListPending \|\| announcementManagementPending/)
  assert.match(shell, /workspaceListPending=\{list\.isPending\}/)
  assert.match(shell, /groups=\{navigationPending \? \[\] : groups\}/)
  assert.match(shell, /!navigationPending && options\.length/)
})

test('desktop and mobile share an anonymous noninteractive navigation skeleton and keep page content mounted', () => {
  const shell = source('components/shared/portal-shell.tsx')
  const skeleton = source('components/shared/sidebar-navigation-loading.tsx')
  const sessionPending = source('components/shared/portal-session-pending.tsx')
  assert.match(shell, /aria-busy=\{navigationPending \|\| undefined\}/)
  assert.match(shell, /navigationPending \? \(\s*<SidebarNavigationLoading/)
  assert.equal((shell.match(/<Sidebar\s+\{\.\.\.props\}/g) ?? []).length, 2)
  assert.match(shell, /\{props.children\}/)
  assert.match(sessionPending, /<SidebarNavigationLoading/)
  assert.match(skeleton, /aria-hidden="true"/)
  assert.doesNotMatch(skeleton, /<Button|<button|<Link|onClick=|setTimeout/)
})
