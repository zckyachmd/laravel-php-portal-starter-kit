import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { authorizedManagementDetail } from '../src/features/announcements/announcement-management-detail-state.ts'
import type { AnnouncementManagementDetail } from '../src/features/announcements/api/announcement-client.ts'
import type { AnnouncementContext } from '../src/features/announcements/announcement-state.ts'
const detail: AnnouncementManagementDetail = {
  id: 'test-id',
  title: 'Synthetic announcement',
  status: 'draft',
  scope_kind: 'global',
  audienceLabel: 'Global',
  updated_at: '2026-12-30T12:00:00Z',
  published_at: null,
  archived_at: null,
  revision: 1,
  publish_generation: 0,
  expiry_days: 30,
  expires_at: null,
  updatedAfterPublish: false,
  capabilities: {
    canDetail: true,
    canEdit: true,
    canPublish: true,
    canArchive: true,
    canViewDelivery: false,
  },
  draft: {
    scope_kind: 'global',
    team_ids: [],
    title: 'Synthetic announcement',
    body_markdown: 'Synthetic content',
    pinned: false,
    expiry_days: 30,
  },
}
const consoleOnly: AnnouncementContext = {
  kind: 'console',
  teamsEnabled: false,
}
const team: AnnouncementContext = {
  kind: 'team',
  teamId: 'team-a',
  teamName: 'A',
}
const own: AnnouncementManagementDetail = {
  ...detail,
  scope_kind: 'teams',
  draft: { ...detail.draft, scope_kind: 'teams', team_ids: ['team-a'] },
}
test('management detail requires current list row, exact id, and detail capability', () => {
  assert.equal(authorizedManagementDetail(detail, detail, consoleOnly), detail)
  assert.equal(
    authorizedManagementDetail(undefined, detail, consoleOnly),
    undefined,
  )
  assert.equal(
    authorizedManagementDetail(detail, undefined, consoleOnly),
    undefined,
  )
  assert.equal(
    authorizedManagementDetail(detail, { ...detail, id: 'wrong' }, consoleOnly),
    undefined,
  )
  const revoked = {
    ...detail,
    capabilities: { ...detail.capabilities, canDetail: false },
  }
  assert.equal(
    authorizedManagementDetail(revoked, detail, consoleOnly),
    undefined,
  )
  assert.equal(
    authorizedManagementDetail(detail, revoked, consoleOnly),
    undefined,
  )
})
test('management dialog rejects mismatched or cross-team details', () => {
  assert.equal(authorizedManagementDetail(own, own, team), own)
  assert.equal(authorizedManagementDetail(own, own, consoleOnly), undefined)
  assert.equal(authorizedManagementDetail(own, detail, team), undefined)
  for (const team_ids of [['team-b'], ['team-a', 'team-b'], []]) {
    assert.equal(
      authorizedManagementDetail(
        own,
        { ...own, draft: { ...own.draft, scope_kind: 'teams', team_ids } },
        team,
      ),
      undefined,
    )
  }
  assert.equal(authorizedManagementDetail(detail, detail, team), undefined)
  assert.equal(
    authorizedManagementDetail(own, { ...own, draft: detail.draft }, team),
    undefined,
  )
})
test('management row opens a responsive read-only dialog without routing or extra footer', () => {
  const page = readFileSync(
    new URL(
      '../src/features/announcements/pages/announcement-management-page.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const dialog = readFileSync(
    new URL(
      '../src/features/announcements/components/announcement-management-detail-dialog.tsx',
      import.meta.url,
    ),
    'utf8',
  )
  const router = readFileSync(
    new URL('../src/app/router.tsx', import.meta.url),
    'utf8',
  )
  assert.ok(page.includes('onDetail={openDetail}'))
  assert.ok(page.includes("'view-dialog', selectedId"))
  assert.ok(
    page.includes('getAnnouncementManagementDetail(team, selectedId!, signal)'),
  )
  assert.ok(page.includes('authorizedManagementDetail('))
  assert.ok(page.includes('onCloseAutoFocus={returnFromDetail}'))
  assert.ok(dialog.includes("size={mobile ? 'full' : 'wide'}"))
  assert.ok(dialog.includes('showCloseButton={false}'))
  assert.equal(dialog.includes('DialogFooter'), false)
  assert.ok(
    dialog.includes('<AnnouncementMarkdown value={detail.draft.body_markdown}'),
  )
  assert.equal(
    router.includes("path: '/announcements/manage/$announcementId',"),
    false,
  )
  assert.equal(
    router.includes(
      "path: '/workspace/$teamId/announcements/manage/$announcementId',",
    ),
    false,
  )
  assert.ok(
    router.includes("path: '/announcements/manage/$announcementId/edit'"),
  )
  assert.ok(
    router.includes(
      "path: '/workspace/$teamId/announcements/manage/$announcementId/edit'",
    ),
  )
})
