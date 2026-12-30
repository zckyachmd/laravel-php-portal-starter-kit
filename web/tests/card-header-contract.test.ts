import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import test from 'node:test'

const root = fileURLToPath(new URL('../src/', import.meta.url))
const source = (path: string) => readFileSync(join(root, path), 'utf8')

function components(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory()
      ? components(path)
      : path.endsWith('.tsx')
        ? [path]
        : []
  })
}

test('attached section headers use one semantic surface and a flush first child', () => {
  const card = source('components/ui/card.tsx')
  assert.match(
    card,
    /cardSectionSurface = 'min-w-0 border-b border-border bg-card-section'/,
  )
  assert.match(
    card,
    /has-\[>\[data-slot=card-header\]\[data-variant=section\]:first-child\]:pt-0/,
  )
  assert.match(card, /variant = 'plain'/)
  assert.match(card, /variant === 'section'[\s\S]*?py-\(--card-spacing\)/)
  assert.match(card, /CardSectionHeader[\s\S]*?data-slot="card-section-header"/)
  assert.match(
    source('styles/index.css'),
    /--color-card-section: color-mix\(in srgb, var\(--card\) 76%, var\(--muted\)\)/,
  )
  assert.doesNotMatch(
    source('styles/shell.css'),
    /\.settings-panel|card-header[^\n]*::before/,
  )
})

test('product card headers no longer apply panel-specific seams or muted strips', () => {
  let sectionCount = 0
  for (const path of components(root)) {
    const contents = readFileSync(path, 'utf8')
    assert.doesNotMatch(contents, /\bsettings-panel\b/, path)
    for (const [markup] of contents.matchAll(/<CardHeader\b[^>]*>/g)) {
      assert.doesNotMatch(markup, /border-b|bg-muted\//, path + ': ' + markup)
      if (markup.includes('variant="section"')) sectionCount++
    }
  }
  // Includes all formerly tinted settings, push, account access,
  // team workspace and settings-loading sections; plain charts are separate.
  assert.ok(sectionCount >= 15)
})

test('section badges share the title row and keep descriptions full-width', () => {
  const card = source('components/ui/card.tsx')
  assert.match(card, /grid-cols-\[minmax\(0,1fr\)_auto\]/)
  assert.match(
    card,
    /group-data-\[variant=section\]\/card-header:col-span-full/,
  )
  assert.match(card, /group-data-\[variant=section\]\/card-header:row-span-1/)
  for (const path of [
    'features/settings/components/registration-default-access-card.tsx',
    'features/settings/pages/access-registration-settings-page.tsx',
    'features/team-workspace/workspace-pages.tsx',
  ]) {
    const contents = source(path)
    assert.match(
      contents,
      /<CardHeader variant="section">[\s\S]*?<CardAction>/,
      path,
    )
  }
})

test('semantic role panel and loading anatomy share the same heading; disclosures remain specialized', () => {
  for (const path of [
    'features/roles/components/role-editor-page.tsx',
    'components/shared/role-editor-loading-anatomy.tsx',
    'features/modules/components/navigation-organizer.tsx',
  ]) {
    const contents = source(path)
    assert.equal(
      (contents.match(/<CardSectionHeader\b/g) ?? []).length,
      2,
      path,
    )
    assert.doesNotMatch(contents, /<header[^>]*bg-muted\/40/, path)
  }
  assert.match(
    source('features/roles/components/role-permission-editor.tsx'),
    /headerClassName="bg-card-section/,
  )
  assert.match(
    source('components/shared/collapsible-card.tsx'),
    /focus-visible:outline-2/,
  )
})
