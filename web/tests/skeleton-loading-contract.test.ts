import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { announcementReaderQueryView } from '../src/features/announcements/reader-query-view.ts'
import { ApiHttpError } from '../src/services/api/client.ts'

const source = (path: string) =>
  readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('new announcement search never presents the previous result as its real rows', () => {
  const old = [{ title: 'Previous filter' }]
  const query = { data: old, isPending: false, isError: false, error: null }
  assert.deepEqual(
    announcementReaderQueryView({ ...query, isPlaceholderData: true }, true),
    { kind: 'loading' },
  )
  assert.deepEqual(announcementReaderQueryView(query, true), {
    kind: 'ready',
    data: old,
  })
  assert.deepEqual(
    announcementReaderQueryView(
      { ...query, data: undefined, isPending: true },
      true,
    ),
    { kind: 'loading' },
  )
  assert.deepEqual(announcementReaderQueryView(query, false), {
    kind: 'unavailable',
  })
  for (const status of [401, 403, 404]) {
    assert.deepEqual(
      announcementReaderQueryView(
        {
          ...query,
          isError: true,
          error: new ApiHttpError(status, [], undefined),
        },
        true,
      ),
      { kind: 'unavailable' },
    )
  }
  assert.deepEqual(
    announcementReaderQueryView(
      { ...query, isError: true, error: new ApiHttpError(500, [], undefined) },
      true,
    ),
    { kind: 'error' },
  )
})

test('announcement pending retains the same live toolbar and noninteractive row footprint', () => {
  const feed = source('features/announcements/components/announcement-feed.tsx')
  assert.doesNotMatch(feed, /if \(view\.kind === 'loading'\)\s+return/)
  assert.match(
    feed,
    /{feedToolbar}[\s\S]*?{loading \?[\s\S]*?<AnnouncementListLoadingRows/,
  )
  assert.match(
    feed,
    /view\.kind === 'ready'[\s\S]*?authorizedAnnouncementDetail/,
  )
  const rows = source('components/shared/announcement-loading-anatomy.tsx')
  assert.doesNotMatch(rows, /<Button|<Input|<Textarea|onClick=/)
})

test('dashboard only reserves announcement footprint while known-permitted data pending', () => {
  const connected = source(
    'features/announcements/components/announcement-dashboard-connected.tsx',
  )
  const card = source(
    'features/announcements/components/announcement-dashboard-card.tsx',
  )
  assert.match(connected, /if \(!permitted \|\| query\.isError\) return null/)
  assert.match(connected, /kind: 'loading'/)
  assert.match(
    card,
    /if \(view\.kind === 'loading'\)[\s\S]*?<DashboardCardHeaderSkeleton/,
  )
  assert.match(
    card,
    /if \(view\.kind !== 'ready' \|\| items\.length === 0\) return null/,
  )
})

test('pending and ready chat share pane dimensions; skeleton has no actionable elements', () => {
  const workspace = source('features/chat/components/chat-workspace.tsx')
  const skeleton = source('components/shared/chat-loading-anatomy.tsx')
  const geometry = source('components/shared/chat-loading-geometry.ts')
  assert.match(workspace, /from '@\/components\/shared\/chat-loading-geometry'/)
  assert.match(skeleton, /from '.\/chat-loading-geometry'/)
  assert.match(workspace, /className={chatPaneClass\(props\)}/)
  assert.match(workspace, /<ChatWorkspaceLoadingAnatomy/)
  assert.match(
    skeleton,
    /className={chatPaneClass\({ compact, compactFull, quickRoom }\)}/,
  )
  assert.match(geometry, /@min-\[700px\]\/chat:grid-cols-/)
  assert.doesNotMatch(skeleton, /<Button|<Input|onClick=/)
})

test('new addon, guide and monitor lazy routes use known geometry only after initial authority shell', () => {
  const src = source('app/cold-route-pending.tsx')
  assert.match(
    src,
    /if \(hasCommitted\)[\s\S]*?RouteContentPending[\s\S]*?return\s*\(\s*<PortalSessionPending/,
  )
  for (const key of [
    '/chat',
    '/announcements',
    '/email-delivery',
    '/guide',
    '/settings/modules/chat',
    '/settings/modules/announcements',
  ])
    assert.ok(src.includes("pathname === '" + key + "'"))
  assert.match(src, /<AnnouncementEditorLoadingAnatomy/)
  assert.match(src, /variant="mail-delivery"/)
})

test('actual delayed announcement editor and add-on policies share lazy neutral anatomy', () => {
  const editor = source(
    'features/announcements/pages/announcement-management-page.tsx',
  )
  assert.match(
    editor,
    /editorPending \? \([\s\S]*?<AnnouncementEditorLoadingAnatomy/,
  )
  assert.match(editor, /!editorUnavailable && !opts.isError && !detail.isError/)
  const anatomy = source('components/shared/addon-settings-loading-anatomy.tsx')
  assert.doesNotMatch(anatomy, /<Button|<Input|<Textarea|<Switch|onClick=/)
  for (const path of [
    'app/cold-route-pending.tsx',
    'features/chat/pages/chat-settings-page.tsx',
    'features/announcements/components/announcement-policy.tsx',
  ]) {
    assert.match(source(path), /<AddonSettingsLoadingAnatomy/)
  }
})

test('email pending details and private preview reserve neutral anatomy without iframe or actions', () => {
  const dialog = source('features/mail-delivery/mail-delivery-dialog.tsx')
  assert.match(
    dialog,
    /available && status === 'pending'[\s\S]*?aria-busy="true"[\s\S]*?<Skeleton/,
  )
  assert.match(dialog, /Loading email details[\s\S]*?<Skeleton/)
  assert.match(
    dialog,
    /if \(preview && available\) return <PreviewPane preview=\{preview\} \/>/,
  )
})

test('workspace announcement management waits for membership before mounting scoped pages', () => {
  const wrapper = source(
    'features/announcements/pages/announcement-management-page.tsx',
  ).split('function WorkspaceManagement(')[1]
  assert.match(
    wrapper,
    /if \(list.isPending\)[\s\S]*?<PortalSessionPending[\s\S]*?<TeamContextShell[\s\S]*?<Management/,
  )
  assert.match(wrapper, /!list.isError && list.data/)
  assert.match(wrapper, /eligible=\{!!membership\}/)
})
