import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (path: string) =>
  readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const source = read('components/shared/sticky-action-dock.tsx')
const css = read('components/shared/sticky-action-dock.css')

test('sticky dock uses independent in-flow slots in keyboard/document order', () => {
  assert.match(source, /role="group"\s+aria-label=\{label\}/)
  assert.match(
    source,
    /data-dock-slot="leading"[\s\S]*data-dock-slot="center"[\s\S]*data-dock-slot="trailing"/,
  )
  assert.match(source, /leading == null && center == null && trailing == null/)
  assert.match(source, /\{children\}[\s\S]*<StickyActionDock/)
  assert.doesNotMatch(source, /createPortal|position: fixed|tabIndex|onKeyDown/)
})

test('sticky dock adapts to its container, preserves safe area and short-height reflow', () => {
  assert.match(css, /position: sticky;\s+inset-block-end: 0;/)
  assert.match(css, /env\(safe-area-inset-bottom/)
  assert.match(css, /@container portal-sticky-dock \(max-width: 560px\)/)
  assert.match(css, /min-block-size: 44px;/)
  assert.match(css, /min-inline-size: 44px;/)
  assert.match(css, /@media \(max-height: 600px\)/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
  assert.doesNotMatch(css, /position: fixed/)
})

test('development shell specimen is opt-in and existing floating dock remains independent', () => {
  const preview = read('features/preview/pages/preview-page.tsx')
  assert.match(preview, /show\('shell'\)[\s\S]*<StickyActionDockSpecimen/)
  assert.doesNotMatch(
    read('components/shared/page-action-dock.tsx'),
    /StickyActionDock/,
  )
})

test('simple production settings opt into sticky slots while specialized editors retain floating actions', () => {
  for (const consumer of [
    'features/account/pages/preferences-page.tsx',
    'features/settings/pages/application-settings-page.tsx',
    'features/settings/pages/authentication-settings-page.tsx',
    'features/settings/pages/access-registration-settings-page.tsx',
    'features/settings/pages/operations-settings-page.tsx',
  ]) {
    const page = read(consumer)
    assert.match(page, /<StickyActionLayout[\s\S]*reserveAccessorySpace/)
    assert.match(page, /leading=\{[\s\S]*<PageActionStatus/)
    assert.match(page, /trailing=\{/)
    assert.doesNotMatch(page, /<PageActionLayout/)
  }
  for (const consumer of [
    'features/account/pages/profile-page.tsx',
    'features/roles/components/role-editor-page.tsx',
    'features/modules/components/navigation-organizer.tsx',
    'features/announcements/components/announcement-editor.tsx',
  ])
    assert.match(read(consumer), /<PageActionLayout/)
  assert.match(
    read('components/shared/page-loading-skeleton.tsx'),
    /<StickyActionLoadingLayout label=\{label\} enabled=\{canManage\}>/,
  )
  assert.match(source, /aria-hidden=\{loading \|\| undefined\}/)
  assert.match(source, /viewport.height <= 600 \|\| viewport.scale > 1/)
  assert.match(
    read('components/shared/portal-shell.tsx'),
    /stickyDockCount === 0/,
  )
})
