import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = (path: string) =>
  readFileSync(
    new URL('../src/features/settings/' + path, import.meta.url),
    'utf8',
  )
test('appearance has one screen preview, independent Workspace and Sign-in choices, and retained artwork controls', () => {
  const colors = source('appearance/palette-card.tsx')
  const media = source('components/branding-media.tsx')
  assert.equal((colors.match(/<AuthPanelPreview\b/g) ?? []).length, 1)
  assert.equal((media.match(/<AuthPanelPreview\b/g) ?? []).length, 0)
  assert.match(colors, /aria-pressed=\{view === 'workspace'\}/)
  assert.match(colors, /aria-pressed=\{view === 'signin'\}/)
  assert.match(colors, /aria-pressed=\{mode === value\}/)
  assert.match(colors, /brandMark|BrandMark/)
  assert.match(media, /Change image/)
  assert.match(media, /Remove/)
})

test('R5 uses one stretched desktop branding row with a flexible preview and natural mobile flow', () => {
  const colors = source('appearance/palette-card.tsx')
  const page = source('pages/application-settings-page.tsx')
  const media = source('components/branding-media.tsx')
  assert.match(
    colors,
    /data-slot="application-branding-row"[\s\S]*?items-stretch gap-4 xl:grid-cols-2/,
  )
  assert.match(
    colors,
    /data-slot="application-branding-controls"[\s\S]*?\{brandingControls\}/,
  )
  assert.match(
    colors,
    /data-slot="application-appearance-preview"[\s\S]*?data-slot="application-preview-frame"[\s\S]*?flex-1 flex-col/,
  )
  assert.match(media, /stretch \? ' flex-1' : ''/)
  assert.equal((page.match(/<PaletteCard\b/g) ?? []).length, 1)
  assert.match(
    page,
    /<PaletteCard[\s\S]*?brandingControls=\{[\s\S]*?kind="logo"[\s\S]*?kind="artwork"/,
  )
  assert.match(page, /data-slot="application-defaults-rows"/)
  assert.ok(page.indexOf('<PaletteCard') < page.indexOf('Defaults & locks'))
  assert.ok(
    page.indexOf('Defaults & locks') < page.indexOf("t('Support contact'"),
  )
})
