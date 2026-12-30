import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = (path: string) =>
  readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('horizontal line tabs size their list around the controls, not the compact default height', () => {
  const tabs = source('components/ui/tabs.tsx')
  assert.match(tabs, /default: 'bg-muted group-data-horizontal\/tabs:h-8'/)
  assert.match(
    tabs,
    /line: '[^']*group-data-horizontal\/tabs:h-auto[^']*group-data-horizontal\/tabs:min-h-11[^']*group-data-horizontal\/tabs:items-stretch[^']*group-data-horizontal\/tabs:py-0/,
  )
  assert.match(
    tabs,
    /group-data-horizontal\/tabs:group-data-\[variant=line\]\/tabs-list:h-auto/,
  )
  assert.match(
    tabs,
    /group-data-horizontal\/tabs:group-data-\[variant=line\]\/tabs-list:self-stretch/,
  )
  assert.match(tabs, /group-data-vertical\/tabs:after:-right-1/)
})

test('line indicator ends at the trigger edge while keyboard focus remains inset', () => {
  const css = source('components/ui/tabs.css')
  assert.match(
    css,
    /\[data-slot='tabs-list'\]\[data-variant='line'\]\[data-orientation='horizontal'\]\s*> \[data-slot='tabs-trigger'\]::after\s*\{\s*bottom: -1px;/,
  )
  assert.match(css, /outline-offset: -3px/)
  assert.match(css, /data-pointer-focus='true'/)
})
